"""Read-only local quote index. No image, clipboard or game content is transmitted."""
import concurrent.futures
import functools
import datetime
import json
import re
import time
import urllib.parse
import urllib.request
import unicodedata
from runner import workspace_path, runner_path, site_origin, protect_data, NoRedirect
from filter_audio import voice_names

cache_path=workspace_path/'.local-pob'/'overlay-quotes.json'
categories='Currency Fragments Abyss UncutGems LineageSupportGems Essences SoulCores Idols Runes Ritual Expedition Delirium Breach Verisium Forgemarks UniqueWeapons UniqueArmours UniqueAccessories UniqueFlasks UniqueJewels UniqueCharms UniqueSanctumRelics UniqueTablets PrecursorTablets'.split()
aliases={**voice_names,'Orb of Alchemy':'炼金石','Gemcutter\'s Prism':'宝石匠的棱镜'}

def clean(text):
    return re.sub(r"[^a-z0-9\u3400-\u9fff]",'',text.casefold())

def retain_categories(cache,previous,now):
    if previous.get('version')!=cache['version'] or previous.get('league')!=cache['league']:return
    missing=set(cache.get('market_categories',categories))-set(cache['fetched'])
    valid={kind for kind in missing if 0<=now-previous.get('fetched',{}).get(kind,0)<7200}
    if not valid:return
    for bucket in ('rows','corrupted'):
        for key,entries in previous.get(bucket,{}).items():
            retained=[row for row in entries if row[5] in valid]
            if retained:cache.setdefault(bucket,{}).setdefault(key,[]).extend(retained)
    for kind in valid:cache['fetched'][kind]=previous['fetched'][kind]
    cache['retained']=sorted(valid)

level_pattern=re.compile(r'(?im)^[ \t]*(?:item[ \t]*level|ilvl|物品等[级級]|物等)[ \t]*[:：]?[ \t]*(\d{1,3})[ \t]*$')
base_aliases={'Greatsword':('宏伟巨剑','宏偉巨劍')}

def index_bases(packet,league,now):
    if packet.get('league')!=league:return {}
    index={}
    for row in packet.get('rows',[]):
        try:
            stamp=datetime.datetime.fromisoformat(row['at'].replace('Z','+00:00')).timestamp()
            if not -300<=now-stamp<=86400 or not 0<row['price']<=row['median']<=1e9 or row['listings']<10:continue
            if (row['level'],row['upper']) not in [(1,74),(75,79),(80,80),(81,81),(82,82),(83,None)]:continue
            name=row['name']
            index.setdefault(name,[]).append(dict(row,stamp=stamp))
        except (KeyError,TypeError,ValueError,OverflowError):continue
    return index

def base_rows(cache,name):
    if '_base_names' not in cache:
        labels={}
        for title,rows in cache.get('bases',{}).items():
            for label in (title,rows[0].get('zh'),*base_aliases.get(title,())):
                if label:labels.setdefault(clean(label),set()).add(title)
        cache['_base_names']={key:next(iter(value)) for key,value in labels.items() if len(value)==1}
    name=re.sub(r'(?i)^(?:Superior\s+|精良的|優質的|优质的)','',name.strip())
    key=clean(name)
    if key in cache.get('_base_choices',{}):return []
    title=cache['_base_names'].get(key) or cache['_base_names'].get(cache.get('_base_aliases',{}).get(key))
    return cache.get('bases',{}).get(title,[])

def nearby_base(rows,level,cache):
    now=time.time()
    candidates=[]
    for row in rows:
        if not -300<=now-row['stamp']<=7200:continue
        lo,hi=row['level'],row['upper'] or 100
        delta=max(lo-level,level-hi,0)
        if delta==0:return ''
        if delta<=2:candidates.append((delta,lo,row))
    if not candidates:return ''
    _,lo,row=min(candidates,key=lambda entry:entry[:2])
    band=str(lo)+'+' if not row['upper'] else str(lo) if row['upper']==lo else f"{lo}–{row['upper']}"
    value=row['price']
    rate=cache.get('divine',0)
    price=f'{value/rate:.3g} div' if rate and value>=rate else f'{value:.4g} ex'
    return f'仅参考 iLv {band} 普通底材 {price}'

def base_price(rows,level,cache):
    now=time.time()
    matches=[row for row in rows if row['level']<=level<=(row['upper'] or 100) and -300<=now-row['stamp']<=86400]
    if len(matches)!=1:return None
    row=matches[0]
    price=row['price']
    warning=' · 缓存' if now-row['stamp']>7200 else ''
    def display_value(value):
        rate=cache.get('divine',0)
        return f'{value/rate:.4g} div' if rate and value>=rate else f'{value:.4g} EX'
    label=f"{display_value(price)} · 中位 {display_value(row['median'])} · {row['listings']} 条{warning}"
    return label,price>=cache.get('divine',float('inf')),f"{row['name']} · 白底参考 iLv {level}"

reference_lifetime=7*86400

def valid_reference(row,now):
    try:
        return (0<=now-row['stamp']<=reference_lifetime and 0<row['price']<=1e9
                and type(row['count']) is int and row['count']>=10)
    except (TypeError,KeyError):return False

def market_references(league,read_public,now):
    # Only public category requests. Never send site credentials or lookup text.
    context=read_public('/currency')
    league_id=context.get('league_id')
    if context.get('league_name')!=league or type(league_id) is not int or league_id<=0:return {}
    results={}
    for category in ('Wombgift','Maps'):
        try:
            rows=read_public(f'/bases?market=true&league_id={league_id}&root_category={category}')
        except (OSError,ValueError):continue
        if not isinstance(rows,list):continue
        for item in rows:
            try:
                name=item['base_name']
                if item['root_category']!=category:continue
                if category=='Wombgift':
                    if not re.fullmatch(r"[A-Za-z '-]{1,60} Wombgift",name):continue
                elif name!='Inscribed Ultimatum' and not name.endswith(' Barya'):continue
                market=item['market']
                stamp=datetime.datetime.fromisoformat(market['snapshot_time'])
                if stamp.tzinfo is None:stamp=stamp.replace(tzinfo=datetime.timezone.utc)
                row=dict(name=name,stamp=stamp.timestamp(),price=float(market['median_estimated_exalted']),
                         count=market['total_listings'],trial=category=='Maps')
                if valid_reference(row,now):results[clean(name)]=row
            except (TypeError,ValueError,KeyError,AttributeError,OverflowError,OSError):continue
    return results

def fetch_references(league):
    def public_json(path):
        req=urllib.request.Request('https://api.meetthemarket.gg'+path,headers={'User-Agent':'AtlasPrice/1.0'})
        with urllib.request.build_opener(NoRedirect).open(req,timeout=4) as response:
            return json.loads(response.read(500000))
    return market_references(league,public_json,time.time())

def reference_price(name,cache):
    row=cache.get('references',{}).get(clean(name))
    if not row or not valid_reference(row,time.time()):return
    date=datetime.datetime.fromtimestamp(row['stamp']).strftime('%m-%d %H:%M')
    scope=' · 混合等级' if row['trial'] else ''
    return f"历史中位 {row['price']:.4g} ex/件{scope} · {row['count']} 条 · MTM {date}",False,row['name']

def diamond_reference(cache):
    # Named, identified jewels are comparisons only, never a quote for an unknown jewel.
    if not -300<=time.time()-cache.get('fetched',{}).get('UniqueJewels',0)<=7200:return
    prices=[row[2] for rows in cache.get('corrupted',{}).values() for row in rows
            if row[1]=='Diamond' and row[5]=='UniqueJewels']
    if len(prices)>=2:
        return f'已鉴定腐化款 {min(prices):.4g}–{max(prices):.4g} ex · 未鉴定价未知'

def refresh_quotes():
    cfg=json.loads(protect_data((runner_path/'credentials.dpapi').read_bytes(),True))
    def read(path):
        req=urllib.request.Request(site_origin+path,headers={'OAI-Sites-Authorization':'Bearer '+cfg['site_token'],'User-Agent':'Mozilla/5.0'})
        with urllib.request.build_opener(NoRedirect).open(req,timeout=12) as res:
            return json.load(res)
    season_packet=read('/api/leagues')
    leagues=season_packet['data']
    available=season_packet.get('market_categories')
    types=categories
    if isinstance(available,list) and 'Currency' in available and len(available)<=64 and all(isinstance(kind,str) and re.fullmatch('[A-Za-z0-9]{1,48}',kind) for kind in available):
        types=list(dict.fromkeys(['Currency',*available]))
    filter_state=runner_path/'filter-last-success.json'
    selected=json.loads(filter_state.read_bytes()).get('league') if filter_state.exists() else None
    league=selected if selected in [row['id'] for row in leagues] else next(row['id'] for row in leagues if not re.match(r'^(HC |Hardcore|Standard|Early Access|SSF )',row['id']))
    def book(kind):
        try:
            packet=read('/api/market?'+urllib.parse.urlencode({'league':league,'type':kind}))
            fetched=datetime.datetime.fromisoformat(packet['fetchedAt'].replace('Z','+00:00')).timestamp()
            if time.time()-fetched>7200:return {}
            return dict(packet['data'],fetched=fetched)
        except Exception:
            return {}
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        supplemental=pool.submit(fetch_references,league)
        base_request=pool.submit(read,'/api/base-prices?'+urllib.parse.urlencode({'league':league}))
        books=list(pool.map(book,types))
        try:bases=index_bases(base_request.result(),league,time.time())
        except Exception:bases={}
    core=books[0]['core']
    exalt=core['rates']['exalted'] if core['primary']!='exalted' else 1
    divine=exalt if core['primary']=='divine' else exalt/core['rates']['divine']
    rates={'exalted':1,'divine':divine,'chaos':exalt/core['rates']['chaos'] if core['primary']!='chaos' else 1}
    rows={}
    corrupted={}
    fetched={}
    for kind,data in zip(types,books):
        unit=data.get('core',{}).get('primary')
        if unit not in rates:continue
        local_exalt=data['core'].get('rates',{}).get('exalted',0)
        if unit=='divine' and local_exalt<=0:continue
        meta={i['id']:i['name'] for i in data['core'].get('items',[])+data.get('items',[]) if i.get('name')}
        for line in data.get('lines',[]):
            name=line.get('name') or meta.get(line['id'])
            if not name or not (line.get('primaryValue') or 0)>0:continue
            base=line.get('baseType') or ''
            if line.get('corrupted') and not (base and kind.startswith('Unique')):continue
            low=(line.get('listingCount') or 0)<5 if base else (line.get('volumePrimaryValue') or 0)<10
            unit_rate=local_exalt if unit=='divine' else rates[unit]
            item=[name,base,line['primaryValue']*unit_rate,low,local_exalt if unit=='divine' else divine,kind,line.get('variant') or '']
            if kind=='Currency' and line['id']=='exalted':item[2]=1.0
            if kind=='Currency' and line['id']=='divine':item[2]=item[4]
            fetched[kind]=data['fetched']
            if line.get('corrupted'):
                corrupted.setdefault(clean(name),[]).append(item)
                continue
            for label in {name,aliases.get(name,''),voice_names.get(name,''),(name+' '+base).strip()}:
                if label:rows.setdefault(clean(label),[]).append(item)
    if 'Currency' not in fetched or divine<=0:raise ValueError('missing prices')
    cache=dict(version=3,fetched=fetched,time=time.time(),league=league,divine=divine,rows=rows,corrupted=corrupted,coverage=len(fetched))
    cache['market_categories']=types
    cache['expected']=len(types)
    cache['bases']=bases
    try:previous=json.loads(cache_path.read_bytes())
    except (OSError,ValueError):previous={}
    references={}
    if previous.get('league')==league:
        references={k:v for k,v in previous.get('references',{}).items() if valid_reference(v,time.time())}
    try:
        for key,row in supplemental.result().items():
            if key not in references or row['stamp']>=references[key]['stamp']:references[key]=row
    except Exception:pass  # A supplemental outage must not invalidate primary prices.
    cache['references']=references
    if not bases or len(fetched)<len(types):
        retain_categories(cache,previous,time.time())
        if not bases and previous.get('league')==league:
            cache['bases']={name:rows for name,rows in previous.get('bases',{}).items() if rows and -300<=time.time()-rows[0]['stamp']<=86400}
    cache['base_count']=sum(map(len,cache['bases'].values()))
    import os
    temp=cache_path.with_suffix('.%s.tmp'%os.getpid())
    temp.write_text(json.dumps(cache,ensure_ascii=False),encoding='utf8')
    temp.replace(cache_path)
    return cache

label_file=workspace_path/'.local-pob/codex-db/overlay-labels.json'

@functools.lru_cache(maxsize=1)
def read_labels(stamp):
    groups=json.loads(label_file.read_bytes())['groups']
    return [entry for group in groups.values() for entry in group]

def localize(cache,pairs):
    # Join both name and base. Never mix normal, runeforged or corrupted rolls.
    names,bases,uncut,unique_pairs={},{},{},{}
    for name,base,alias,translated_base in pairs:
        key=clean(name)
        if base and translated_base and not base.startswith('[DNT'):
            bases.setdefault(clean(translated_base),set()).add(clean(base))
        if not alias or not key:continue
        names.setdefault(clean(alias),set()).add(key)
        if base:unique_pairs.setdefault(key,set()).add(clean(base))
        if name.startswith('Uncut ') and ' (Level ' in name:
            stem=re.sub(r'(?:等级|等級)\d+$','',clean(alias))
            if stem!=clean(alias):uncut.setdefault(stem,set()).add(name.split(' (Level ')[0])
    cache['_uncut_stems']={stem:next(iter(keys)) for stem,keys in uncut.items() if len(keys)==1}
    cache['_unique_pairs']=unique_pairs
    cache['_ambiguous_names']={alias:keys for alias,keys in names.items() if len(keys)>1}
    cache['_base_choices']={alias:keys for alias,keys in bases.items() if len(keys)>1}
    cache['_base_aliases']={alias:next(iter(keys)) for alias,keys in bases.items() if len(keys)==1}
    # Remove only aliases installed by us. A newly ambiguous translation
    # must stop matching without waiting for the hourly market refresh.
    for field,alias,key in cache.get('_installed_labels',[]):
        bucket=cache.get(field,{})
        if bucket.get(alias) is bucket.get(key):bucket.pop(alias,None)
    cache['_installed_labels']=[]
    cache.pop('_ocr',None)
    count=0
    for alias,keys in names.items():
        if len(keys)!=1 or not alias or not re.search(r'[\u3400-\u9fff]',alias):continue
        key=next(iter(keys))
        for field in ('rows','corrupted'):
            bucket=cache.get(field,{})
            if key in bucket and alias not in bucket:
                bucket[alias]=bucket[key]
                cache['_installed_labels'].append((field,alias,key))
                if field=='rows':count+=1
    cache['_label_count']=count

def canonical_base(cache,base):
    value=clean(base)
    return cache.get('_base_aliases',{}).get(value,value)

def possible_bases(cache,base):
    return cache.get('_base_choices',{}).get(clean(base),{canonical_base(cache,base)})

def exact_rows(cache,key,base='',corrupt=False):
    bucket=cache.get('corrupted' if corrupt else 'rows',{})
    alternatives=cache.get('_ambiguous_names',{}).get(key)
    choices=cache.get('_base_choices',{}).get(clean(base))
    if not alternatives and not choices:return bucket.get(key,[])
    if not base:return []
    # Resolve identical translations only with a unique matching name/base pair.
    candidates=alternatives or {key}
    kinds=possible_bases(cache,base)
    known_pairs={(candidate,kind) for candidate in candidates for kind in kinds
                 if kind in cache.get('_unique_pairs',{}).get(candidate,())}
    if len(known_pairs)>1:return []
    rows=[row for candidate in candidates for row in bucket.get(candidate,[])
          if row[1] and clean(row[1]) in kinds]
    if len({(row[0],row[1]) for row in rows})!=1:return []
    return rows

def uncut_title(cache,name,base=''):
    value=clean(name)
    match=re.fullmatch(r'(.+?)(?:等级|等級|level|lv)(\d{1,2})',value)
    stem=match[1] if match else value
    if stem.startswith('未切割') and not stem.startswith('未切割的'):stem=stem.replace('未切割','未切割的',1)
    title=cache.get('_uncut_stems',{}).get(stem)
    if not title:
        title=next((v for v in ('Uncut Skill Gem','Uncut Spirit Gem','Uncut Support Gem')
                    if clean(v)==stem),None)
    if not title:return None
    separate=re.fullmatch(r'(?:level|等级|等級|lv)(\d{1,2})',clean(base))
    if match and separate and match[2]!=separate[1]:return ''
    number=match[2] if match else separate[1] if separate else ''
    return f'{title} (Level {number})' if number else ''

gem_file=label_file.with_name('overlay-gems.json')
gem_rarities={'gem','support gem','宝石','寶石','辅助宝石','輔助寶石','血脉宝石','血脈寶石','血统辅助宝石','族裔輔助寶石'}

def gem_key(name):
    # Allow plain keyboard spelling for accented titles such as Oisín's Oath.
    return clean(unicodedata.normalize('NFKD',name))

@functools.lru_cache(maxsize=1)
def read_gems(stamp):
    return json.loads(gem_file.read_bytes())['items']

def index_gems(cache,items):
    market={row[0] for rows in cache['rows'].values() for row in rows
            if len(row)>5 and row[5]=='LineageSupportGems'}
    aliases_by_name={}
    localized={}
    tagged=set()
    for title in market:aliases_by_name.setdefault(gem_key(title),set()).add(title)
    for title,cn,tw,lineage in items:
        if lineage:tagged.add(title)
        for name in (title,cn,tw):
            key=gem_key(name)
            if key:aliases_by_name.setdefault(key,set()).add(title)
        localized[title]=(cn,tw)
    names={key:next(iter(titles)) for key,titles in aliases_by_name.items() if len(titles)==1}
    localized_titles={title for title in market if all(
        re.search(r'[\u3400-\u9fff]',value) and names.get(gem_key(value))==title
        for value in localized.get(title,('','')))}
    bilingual=len(localized_titles)
    ambiguous={key for key,titles in aliases_by_name.items() if len(titles)>1}
    cache['_gems']=dict(names=names,market=market,tagged=tagged,bilingual=bilingual,localized_titles=localized_titles,ambiguous=ambiguous)

def prepare_gems(cache):
    now=time.monotonic()
    if now<cache.get('_gem_check',0):return
    try:
        file_info=gem_file.stat()
        stamp=(file_info.st_mtime_ns,file_info.st_size)
        if stamp!=cache.get('_gem_stamp'):
            index_gems(cache,read_gems(stamp))
            cache['_gem_stamp']=stamp
    except (OSError,ValueError,TypeError,KeyError,AttributeError):pass
    if '_gems' not in cache:index_gems(cache,[])
    cache['_gem_check']=now+10

def gem_title(cache,name):
    return cache['_gems']['names'].get(gem_key(name))

def prepare_index(cache):
    prepare_gems(cache)
    now=time.monotonic()
    if now>=cache.get('_label_check',0) and ('_base_aliases' not in cache or '_label_stamp' in cache):
        cache['_label_check']=now+10
        try:
            info=label_file.stat()
            stamp=(info.st_mtime_ns,info.st_size)
            if stamp!=cache.get('_label_stamp'):
                localize(cache,read_labels(stamp))
                cache['_label_stamp']=stamp
        except (OSError,ValueError,TypeError,KeyError):pass
    if '_ocr' in cache:return
    tablets,edits,ocr,levels={},{},{},{}
    tablet_aliases={}
    for key,rows in cache['rows'].items():
        if len(rows[0])>5 and rows[0][5]=='Currency':
            for pattern in edit_keys(key):
                edits.setdefault(pattern,set()).add(key)
        if len(rows[0])>6 and rows[0][5]=='PrecursorTablets':
            tablets[rows[0][0]]=rows
            if len(key)>=4 and re.search(r'[\u3400-\u9fff]',key):tablet_aliases[key]=rows[0][0]
        if len(key)>=7:
            ocr.setdefault(ocr_key(key),set()).add(key)
        level=re.fullmatch(r'(.+)level\d+',key)
        if level:levels.setdefault(level[1],[]).extend(rows)
    cache.update(_tablets=tablets,_tablet_aliases=tablet_aliases,_edits=edits,_levels=levels,_ocr=ocr)

def edit_keys(key):
    yield key
    for i in range(len(key)):
        yield key[:i]+key[i+1:]

def ocr_key(key):
    return key.translate(str.maketrans('01li','oiii'))

def identify(text,cache,base='',*,exact=False,variant='',corrupt=False,gem_only=False):
    prepare_index(cache)
    text=text.strip(' |•[]')
    text=re.sub(r'\s*\((\d+)\)$',r' ×\1',text)
    text=re.sub(r'(?i)^(?:currency|stackable currency)\s*:\s*','',text)
    text=re.sub(r'(?i)\s+stack\s*size\s*:.*$','',text)
    text=re.sub(r'^(\d{1,9})\s+(?=[A-Za-z])',r'\1×',text) if not re.match(r'^\d+\s+[xX×]',text) else text
    match=re.fullmatch(r'(?:(\d{1,9})\s*[xX×]\s*)?(.+?)(?:\s*[xX×]\s*(\d{1,9}))?',text.strip())
    if not match:return
    qty=int(match[1] or match[3] or 1)
    if not qty:return
    key=clean(match[2])
    uncut=uncut_title(cache,match[2],base)
    if uncut:
        key=clean(uncut)
        qty=1
    elif uncut=='' and (exact or re.search(r'[\u3400-\u9fff]',key)):return
    if corrupt:
        if not exact or not base:return
        options=exact_rows(cache,key,base,True)
        if not options:return
    else:
        options=exact_rows(cache,key,base)
        if not options and (key in cache.get('_ambiguous_names',{}) or uncut):return
        if gem_only or (not options and not variant):
            title=gem_title(cache,match[2])
            if title:
                options=[row for row in cache['rows'].get(clean(title),[])
                         if len(row)>5 and row[5]=='LineageSupportGems' and row[0]==title]
            if gem_only and (not title or not options):return
    note=''
    if not options and not exact and not variant:
        reference=reference_price(match[2],cache)
        if reference:return reference
    if not options:
        level=re.fullmatch(r'(.+?)(?:lvl?|level)?(\d{1,2})',key)
        if level and level[1] in cache['_levels']:
            options=cache['rows'].get(level[1]+'level'+level[2],[])
        elif key in cache['_levels']:
            tier=re.fullmatch(r'(?:level|lvl?|tier)\s*:?\s*(\d{1,2})',base.strip(' ()'),re.I)
            if tier:options=cache['rows'].get(key+'level'+tier[1],[])
            else:
                options=cache['_levels'][key]
                note=' · 等级未知'
        elif not exact and not re.search(r'\d$',key):
            candidates=cache['_ocr'].get(ocr_key(key),set())
            if len(candidates)==1:
                options=cache['rows'][next(iter(candidates))]
                note=' · 请核名'
    if not exact and not options and len(key)>=6 and key.isalpha():
        candidates=[]
        for target in set().union(*(cache['_edits'].get(pattern,()) for pattern in edit_keys(key))):
            short,long=sorted([key,target],key=len)
            if (len(short)==len(long) and sum(a!=b for a,b in zip(short,long))==1) or (len(long)==len(short)+1 and any(long[:i]+long[i+1:]==short for i in range(len(long)))):
                candidates.append(target)
        if len(candidates)==1:
            options=cache['rows'][candidates[0]]
            note=' · 请核名'
    if not options:return
    if variant:
        options=[entry for entry in options if len(entry)>6 and entry[6].casefold()==variant.casefold()]
        if not options:return
    base_key=canonical_base(cache,base)
    if options and clean(base) in cache.get('_base_choices',{}) and options[0][1]:
        base_key=clean(options[0][1])
    narrowed=[entry for entry in options if entry[1] and clean(entry[1])==base_key]
    if narrowed:options=narrowed
    elif (exact or clean(base) in cache.get('_base_aliases',{})) and base and any(entry[1] for entry in options):return
    if len(options[0])>5 and time.time()-cache.get('fetched',{}).get(options[0][5],time.time())>7200:return
    div_rate=options[0][4] if len(options[0])>4 else cache['divine']
    # A nearby currency tooltip can supply a stack count during OCR. Gems are individual items.
    if len(options[0])>5 and options[0][5] in ('LineageSupportGems','UncutGems'):qty=1
    values=[row[2]*qty for row in options]
    def format_price(value):
        return f'{value/div_rate:.4g} div' if value>=div_rate else f'{value:.4g} ex'
    label=format_price(min(values))
    if max(values)!=min(values):label+=' – '+format_price(max(values))+' · 多版本'
    if any(entry[3] for entry in options):label+=' · 低流动'
    if qty>1:label=f'{format_price(min(values)/qty)} × {qty} ≈ '+label if len(set(values))==1 else f'×{qty}  '+label
    if len(options[0])>5 and options[0][5]=='PrecursorTablets':
        rarity={'normal':'普通','magic':'魔法','rare':'稀有'}.get(variant,'多稀有度')
        label+=' · '+rarity+'石板参考，不含词缀溢价'
    elif len(options[0])>5 and options[0][5]=='LineageSupportGems':label+=' · 血脉辅助'
    elif corrupt:label+=' · 已腐化参考'
    elif options[0][1]:label+=' · 未腐化参考'
    if len(options[0])>5 and options[0][5] in cache.get('retained',[]):label+=' · 上次报价'
    title=options[0][0]
    if note==' · 等级未知':title=title.split(' (Level')[0]
    return label+note,min(values)>=div_rate,title


@functools.lru_cache(maxsize=1)
def label_directory(stamp):
    groups=json.loads(label_file.read_bytes())
    directory={lang:({}, {}) for lang in ('cn','tw')}
    for group,entries in groups['groups'].items():
        lang=group.rsplit('-',1)[-1]
        if lang not in directory:continue
        names,bases=directory[lang]
        for name,base,alias,local in entries:
            if name and re.search(r'[\u3400-\u9fff]',alias):names.setdefault(name,set()).add(alias)
            if base and re.search(r'[\u3400-\u9fff]',local):bases.setdefault(base,set()).add(local)
    return directory,groups.get('updated',0),len(groups.get('retry',[]))


def label_coverage(cache):
    # Each priced variant counts once, regardless of how many search aliases it has.
    prepare_index(cache)
    if not cache.get('_label_stamp'):return {}
    directory,updated,retry=label_directory(cache['_label_stamp'])
    gaps=set()
    total=ready=0
    now=time.time()
    for field in ('rows','corrupted'):
        for key,options in cache.get(field,{}).items():
            for row in options:
                name,base,_,_,_,kind=row[:6]
                if key!=clean(name) or not -300<=now-cache['fetched'].get(kind,0)<7200:continue
                total+=1
                if kind=='LineageSupportGems':
                    if name in cache['_gems']['localized_titles']:ready+=1
                    else:gaps.add(kind)
                    continue
                def supported(names,bases):
                    for alias in names.get(name,()):
                        for label in bases.get(base,()) if kind.startswith('Unique') else ('',):
                            entries=exact_rows(cache,clean(alias),label,field=='corrupted')
                            if row in entries and (not label or clean(base) in possible_bases(cache,label)):return True
                    return False
                if all(supported(*sources) for sources in directory.values()):ready+=1
                else:gaps.add(kind)
    base_total=base_ready=0
    conflicts=set()
    for name,rows in cache.get('bases',{}).items():
        if not rows or not -300<=now-rows[0].get('stamp',0)<=86400:continue
        base_total+=1
        tw=rows[0].get('zh','')
        if all(any(base_rows(cache,title) is rows for title in
                   (bases.get(name,set())|({tw} if lang=='tw' and re.search(r'[\u3400-\u9fff]',tw) else set())))
               for lang,(_,bases) in directory.items()):base_ready+=1
        else:
            for _,bases in directory.values():
                conflicts.update(alias for alias in bases.get(name,()) if clean(alias) in cache.get('_base_choices',{}))
    return dict(label_retry=retry,base_conflicts='、'.join(sorted(conflicts))[:120],label_ready=ready,label_total=total,base_ready=base_ready,base_total=base_total,
                label_gaps=', '.join(sorted(gaps))[:120],labels_updated=updated)
