"""Score public PoB2 shares in disposable engine processes. Never touch personal saves."""
import datetime
import hashlib
import html
import json
import math
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlencode

from analyze import check_version, decode_build, get_pob_path
from live_profile import load_groups, spirit_flags

categories='UniqueWeapons UniqueArmours UniqueAccessories UniqueJewels UniqueCharms UniqueFlasks LineageSupportGems Runes Idols SoulCores Abyss'.split()
db_index='https://poe2db.tw/us/Unique_item'
script_dir=Path(__file__).resolve().parent

class no_redirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def download(url,limit,token=None):
    headers={'User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'}
    if token:
        headers['OAI-Sites-Authorization']='Bearer '+token
    with urllib.request.build_opener(no_redirect).open(urllib.request.Request(url,headers=headers),timeout=30) as response:
        raw=response.read(limit+1)
        if len(raw)>limit:raise ValueError('size')
        return raw.decode('utf-8')

def get_code(url):
    ninja=re.fullmatch(r'https://poe\.ninja/poe2/pob/([\w-]{2,40})',url,re.ASCII)
    if ninja:
        code=download('https://poe.ninja/poe2/pob/raw/'+ninja[1],160000).strip()
    elif re.fullmatch(r'https://pobb\.in/[\w-]{4,50}',url,re.ASCII):
        page=download(url,2000000)
        code=next(iter(re.findall(r'eN[A-Za-z0-9_=-]{100,160000}',page)),'')
    else:raise ValueError('share')
    if not re.fullmatch(r'[A-Za-z0-9_=-]{100,160000}',code):raise ValueError('code')
    return code

def parse_unique_index(page):
    records={}
    pattern=r'href="/us/([\w-]{1,120})"><span class="uniqueName">([^<]+)</span>\s*<span class="uniqueTypeLine">([^<]+)</span>'
    for match in re.finditer(pattern,page,re.ASCII):
        slug,name,base=map(html.unescape,match.groups())
        snippet=page[match.end():match.end()+1200].split('class="explicitMod"')[0].split('class="uniqueName"')[0]
        level=re.search(r'class="requirements">Requires:\s*<span[^>]*>Level (\d+)',snippet)
        records[(name,base)]={'db':slug,'required':int(level[1]) if level else None}
    return records

def database(cache):
    path=cache/'unique-index.html'
    try:
        if not path.exists() or time.time()-path.stat().st_mtime>86400:
            page=download(db_index,4000000)
            if len(parse_unique_index(page))>100:path.write_text(page,encoding='utf8')
    except Exception:pass
    if not path.exists() or time.time()-path.stat().st_mtime>3*86400:return {},None
    return parse_unique_index(path.read_text(encoding='utf8')),int(path.stat().st_mtime*1000)

def active_node(node,tag,field):
    ident=node.get(field,'1')
    return next((child for child in node.findall(tag) if child.get('id')==ident),node)

def inventory(root):
    items=root.find('Items')
    item_set=active_node(items,'ItemSet','activeItemSet')
    tree=root.find('Tree')
    spec=tree.findall('Spec')[int(tree.get('activeSpec','1'))-1]
    slots={slot.get('itemId'):slot.get('name') for slot in item_set.findall('Slot') if slot.get('itemId') not in ('0',None)}
    slots.update({socket.get('itemId'):'Jewel' for socket in spec.findall('Sockets/Socket') if socket.get('itemId') not in ('0',None)})
    parts=Counter()
    other=[]
    for item in items.findall('Item'):
        slot=slots.pop(item.get('id'),None)
        if not slot:continue
        lines=[line.strip() for line in (item.text or '').strip().splitlines()]
        if lines[0].upper()=='RARITY: UNIQUE':
            parts[('unique',lines[1],lines[2])]+=1
        else:other.append(slot)
        for line in lines:
            if line.startswith('Rune: ') and line[6:] not in ('None',''):
                parts[('socket',line[6:],'')]+=1
    if slots or len(item_set.findall('Slot'))<5 or len(other)+sum(c for (kind,_,_),c in parts.items() if kind=='unique')<6:
        raise ValueError('gear')
    for group in load_groups(root):
        if group.get('enabled')=='false':continue
        for gem in group.findall('Gem')[1:]:
            name=gem.get('nameSpec','')
            if gem.get('enabled')!='false' and ('Support' in gem.get('gemId','') or 'Support' in gem.get('skillId','')) and ("'" in name or name in ('Prototype Seventeen','Her Declaration')):
                parts[('lineage',name,'')]+=1
    return parts,other,spec.get('treeVersion')

def market_index(books,league,now):
    index=defaultdict(list)
    for category,book in books.items():
        try:
            stamp=datetime.datetime.fromisoformat(book['fetchedAt'].replace('Z','+00:00')).timestamp()
            data=book['data']
            core=data['core']
            if not -90<=now-stamp<3600 or any(obj.get('league',league)!=league for obj in [book,data,core]):continue
            rate=1 if core['primary']=='divine' else core['rates']['divine']
            names={item['id']:item['name'] for item in data.get('items',[])}
            for row in data['lines']:
                value=row.get('primaryValue')
                if not value or value<=0 or not math.isfinite(value*rate) or rate<=0:continue
                kind='unique' if category.startswith('Unique') else 'lineage' if category=='LineageSupportGems' else 'socket'
                name=row.get('name') or names.get(row['id'])
                if not name:continue
                base=row.get('baseType','')
                thin=(row.get('listingCount') or 0)<10 if kind=='unique' else (row.get('volumePrimaryValue') or 0)*rate<max(1,value*rate*5)
                index[(kind,name,base)].append(dict(unit=round(value*rate,7),thin=thin,at=int(stamp*1000)))
        except (KeyError,ValueError,TypeError):continue
    return index

def price_parts(parts,index,db):
    rows=[]
    for key,count in parts.items():
        kind,name,base=key
        entry=dict(kind=kind,name=name,base=base,count=count)
        if len(index.get(key,[]))==1:entry.update(index[key][0])
        if kind=='unique':entry.update(db.get((name,base.removeprefix('Runemastered ')),{}))
        rows.append(entry)
    return sorted(rows,key=lambda row:row.get('unit',0)*row['count'],reverse=True)

def simulate(xml,level,pob_path):
    with tempfile.TemporaryDirectory() as work:
        source=Path(work)/'input.json'
        result=Path(work)/'summary.json'
        source.write_text(json.dumps(dict(xml=xml,enemy_level=min(82,level),quest_flags=spirit_flags if level>=75 else None)),encoding='utf8')
        process=subprocess.run([sys.executable,str(script_dir/'engine.py'),str(pob_path),str(source),str(result),work,'season'],
                               capture_output=True,timeout=80,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        if process.returncode or not result.exists() or b'missing node' in process.stdout:raise ValueError('engine')
        return json.loads(result.read_text(encoding='utf8'))

def run_trial(code,guide,patch,pob_path,version,engine_id,cache):
    xml,root=decode_build(code)
    build=root.find('Build')
    level=int(build.get('level','0'))
    groups=load_groups(root)
    main=int(build.get('mainSocketGroup','0'))
    if not 1<=level<=100 or not 1<=main<=len(groups) or len(groups)>120:raise ValueError('skill')
    group=groups[main-1]
    if group.get('enabled')=='false' or group.find('Gem') is None:raise ValueError('skill')
    if build.get('className','').lower()!=guide['class_name'].lower():raise ValueError('class')
    parts,other,tree=inventory(root)
    if tree!=patch.replace('.','_') or not re.fullmatch(r'\d+_\d+',tree):raise ValueError('tree')
    custom=any(''.join(block.itertext()).strip() for block in root.iter('CustomModifierBlock') if block.get('enabled')!='false')
    if any('custom' in x.get('name','').lower() and x.get('string','').strip() for x in root.iter('Input')):raise ValueError('custom')
    digest=hashlib.sha256(xml.encode()).hexdigest()
    path=cache/(engine_id+'-'+digest+'.json')
    if path.exists():stats=json.loads(path.read_text(encoding='utf8'))
    else:
        stats=simulate(xml,level,pob_path)
        stats['simulated']=int(time.time()*1000)
        path.write_text(json.dumps(stats),encoding='utf8')
    if not stats['selected'] or stats['level']!=level:raise ValueError('skill')
    weapon=stats.get('weapon',1)
    stats['custom']=custom
    stats['swap']=group.get('set'+str(weapon))=='false'
    stats['ascendancy']=build.get('ascendClassName','')
    stats['hash']=digest
    stats['engine']=version
    stats['other']=other
    return stats,parts

def refresh_trials(origin,token,send,cache,engine_id,busy=lambda:False):
    cache.mkdir(parents=True,exist_ok=True)
    def read_api(path):
        return json.loads(download(origin+path,6000000,token))
    data=read_api('/api/build-guides')
    league=data['league']
    guides={row['share']:row for row in data['rows'] if row.get('share')}
    if not guides:return 0
    pob_path=get_pob_path()
    version=check_version(pob_path)
    db,db_at=database(cache)
    def get_category(category):
        try:return read_api('/api/market?'+urlencode({'league':league,'type':category}))
        except Exception:return {}
    with ThreadPoolExecutor(max_workers=3) as pool:
        books=dict(zip(categories,pool.map(get_category,categories)))
    index=market_index(books,league,time.time())
    trials=[]
    for share,guide in list(guides.items())[:24]:
        if busy():return None
        try:
            code=get_code(share)
            result,parts=run_trial(code,guide,data['patch'],pob_path,version,engine_id,cache)
            result['parts']=price_parts(parts,index,db)
            result['db_at']=db_at
            result['missing_books']=[cat for cat in categories if not books.get(cat)]
        except Exception as error:
            reason=str(error)
            result={'error':reason if reason in ('gear','class','tree','custom','skill','engine','code') else 'source'}
        trials.append(dict(share=share,**result))
    done=0
    for start in range(0,len(trials),6):
        answer=send({'league':league,'patch':data['patch'],'checked':data['checked'],'trials':trials[start:start+6]})
        done+=answer['saved']
    for path in cache.glob('*.json'):
        if time.time()-path.stat().st_mtime>15*86400 and re.fullmatch(r'[a-f0-9]{12}-[a-f0-9]{64}\.json',path.name):path.unlink()
    return done
