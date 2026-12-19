"""Refresh reviewed PoE 2 item pools. Public GET only; never execute downloaded scripts."""
import argparse
from collections import Counter
import datetime
import hashlib
import json
from pathlib import Path
import re
import time
import urllib.request

pages = {'Rings':'1','Amulets':'2','Belts':'3','Gloves_dex':'34','Boots_dex':'40',
         'Bows':'20','Crossbows':'228','Two_Hand_Swords':'22'}
coe_url = 'https://www.craftofexile.com/json/poe2/main/poec_data.json'


def read_public(url, filename, cache):
    if cache:
        return (cache/filename).read_bytes()
    time.sleep(1)
    request = urllib.request.Request(url,headers={'User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'})
    with urllib.request.urlopen(request,timeout=25) as response:
        return response.read(9000000)


def extract_side(rows, coe, code, side):
    # Compare every competitor, not just target weights. A missing competitor biases odds.
    expected = Counter((tuple(row['ModFamilyList']),int(row['Level']),int(row['DropChance']))
                       for row in rows if row['ModGenerationTypeID']==('1' if side=='prefix' else '2'))
    observed = Counter()
    groups = []
    for mod in coe['modifiers']['seq']:
        if mod['id_mgroup']!='1' or mod['affix']!=side:
            continue
        tiers = coe['tiers'].get(mod['id_modifier'],{}).get(code,[])
        if not tiers:
            continue
        families = json.loads(mod['modgroups'])
        compact = []
        for tier in tiers:
            level, weight = int(tier['ilvl']),int(tier['weighting'])
            observed[tuple(families),level,weight] += 1
            compact.append([level,weight,json.loads(tier['nvalues'])])
        groups.append({'id':mod['id_modifier'],'groups':families,'name':mod['name_modifier'],'tiers':sorted(compact)})
    if expected!=observed:
        return {'blocked':'两源的词缀或权重不一致'}
    if not observed or min(key[2] for key in observed)<=1 or len({key[2] for key in observed})<2:
        return {'blocked':'缺少有效的差异化权重'}
    return {'groups':groups,'count':sum(observed.values())}


def make_catalog(coe):
    base_groups = json.loads((Path(__file__).parent/'src/lib/craft_bases.json').read_text(encoding='utf8'))
    known = {name for names in base_groups.values() for name in names}
    items = {}
    mods = {}
    families = {}
    for entry in coe['bitems']['seq']:
        name = entry['name_bitem']
        if name.lower() in known and entry['is_legacy']=='0' and not entry.get('exmods'):
            items[name] = [entry['id_base'],json.loads(entry.get('implicits') or '[]')]
    for code in sorted({value[0] for value in items.values()}):
        families[code] = []
        for mod in coe['modifiers']['seq']:
            if mod['id_mgroup']!='1' or mod['affix'] not in ('prefix','suffix'):
                continue
            tiers = coe['tiers'].get(mod['id_modifier'],{}).get(code,[])
            if not tiers:
                continue
            lines = sorted([[int(t['ilvl']),json.loads(t['nvalues'])] for t in tiers if int(t['weighting'])>0])
            if not lines:
                continue
            row = [mod['name_modifier'],mod['affix'],json.loads(mod['modgroups']),lines]
            key = mod['id_modifier']
            if key in mods and mods[key]!=row:
                key += '_' + hashlib.sha256(json.dumps(row).encode()).hexdigest()[:8]
            mods[key] = row
            families[code].append(key)
    if len(items)<500 or 'Tyrant Blade' not in items or not all(families.values()):
        raise ValueError('Incomplete gear catalog')
    return dict(items=items,mods=mods,families=families)


def export(cache,write=True):
    if not cache:
        version_page = read_public('https://repoe-fork.github.io/poe2/','patch.html',None)
        patch = re.search(rb'<title>RePoE - PoE2 version (1\.0\.[0-9.]+)',version_page)
        if not patch:
            raise ValueError('Patch changed')
    raw = read_public(coe_url,'coe.json',cache)
    coe = json.loads(raw.decode('utf-8-sig').strip().removeprefix('poecd=').rstrip(';'))
    result = {'date':datetime.date.today().isoformat(),'version':'1.0','coe_sha256':hashlib.sha256(raw).hexdigest(),
              'pools':{},'bases':{}}
    result['catalog'] = make_catalog(coe)
    for page,code in pages.items():
        html = read_public('https://poe2db.tw/us/'+page, page+'.html' if code!='22' else 'swords.html',cache)
        text = html.decode('utf8')
        marker = '"normal":[{"Name"'
        if text.count(marker)!=1:
            raise ValueError('Check source format: '+page)
        rows = json.JSONDecoder().raw_decode('[{"Name"'+text.split(marker,1)[1])[0]
        pool = {side:extract_side(rows,coe,code,side) for side in ('prefix','suffix')}
        pool['source'] = page
        result['pools'][code] = pool
        for base in coe['bitems']['seq']:
            if base['id_base']==code and base['is_legacy']=='0' and not base.get('exmods'):
                result['bases'][base['name_bitem'].lower()] = code
        print(page,pool['prefix'].get('count'),pool['suffix'].get('count'))
    if result['pools']['1']['prefix'].get('count')!=100 or result['bases'].get('prismatic ring')!='1':
        raise ValueError('Review the ring recipe for a changed patch before publishing')
    target = Path(__file__).parent/'src/lib/craft_weights.json'
    if not cache:
        result['patch'] = patch[1].decode()
        for code,side in [('1','prefix'),('2','prefix'),('3','suffix'),('34','prefix'),('40','suffix'),('20','prefix'),('228','prefix')]:
            if not result['pools'][code][side].get('groups'):
                raise ValueError('Incomplete cross-check')
    if not write:
        return result
    target.write_text(json.dumps(result,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n',encoding='utf8')


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache',type=Path)
    export(parser.parse_args().cache)
