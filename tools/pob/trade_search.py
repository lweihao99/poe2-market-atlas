"""Conservative trade filters built from the official stat catalogue."""
import json
import re
import urllib.parse
import urllib.request

league_slugs={'runesofaldur':'Runes of Aldur','forbiddenrites':'Forbidden Rites','hcrunesofaldur':'HC Runes of Aldur','hcforbiddenrites':'HC Forbidden Rites','standard':'Standard','hardcore':'Hardcore'}

def reference_league(source_url):
    parsed_url=urllib.parse.urlparse(source_url or '')
    if parsed_url.hostname!='poe.ninja':return None
    path_parts=parsed_url.path.strip('/').split('/')
    return league_slugs.get(path_parts[2]) if len(path_parts)>2 and path_parts[:2]==['poe2','builds'] else None

def fetch_trade_stats():
    request_data=urllib.request.Request('https://www.pathofexile.com/api/trade2/data/stats',headers={'User-Agent':'PoE2Atlas/1.0','Accept':'application/json'})
    with urllib.request.urlopen(request_data,timeout=20) as response_data:
        return json.load(response_data)

def make_trade_search(item_data,stats_data,league,budget):
    raw_lines=item_data['raw'].strip().splitlines()
    marker_index=next((line_index for line_index,line_text in enumerate(raw_lines) if line_text.startswith('Implicits: ')),None)
    if marker_index is None:return {'complete':False,'unmapped':['缺少 PoB 词缀分段'],'league':league}
    implicit_count=int(raw_lines[marker_index].split(': ')[1])
    stat_entries=[stat_entry for stat_group in stats_data.get('result',[]) for stat_entry in stat_group['entries']]
    filters=[]
    unmapped=[]
    conditions=[]
    for line_index,raw_line in enumerate(raw_lines[marker_index+1:]):
        if not raw_line.strip() or raw_line.strip() in ['Corrupted','Mirrored']:continue
        stat_type='implicit' if line_index<implicit_count else 'explicit'
        if '{rune}' in raw_line:stat_type='rune'
        elif '{enchant}' in raw_line:stat_type='enchant'
        clean_line=re.sub(r'\{[^}]*\}','',raw_line).strip()
        matches=[]
        for stat_entry in stat_entries:
            if not stat_entry['id'].startswith(stat_type+'.') or 'option' in stat_entry:continue
            stat_text=stat_entry['text']
            if stat_text.count('#')>1:continue
            pattern=re.escape(stat_text).replace(r'\#',r'([+-]?\d+(?:\.\d+)?)')
            stat_match=re.fullmatch(pattern,clean_line)
            if stat_match:matches.append((stat_entry,stat_match))
        if len(matches)!=1:
            unmapped.append(clean_line)
            continue
        stat_entry,stat_match=matches[0]
        filter_data={'id':stat_entry['id'],'disabled':False}
        if stat_match.groups():
            stat_value=float(stat_match.group(1))
            filter_data['value']={'min':stat_value,'max':stat_value}
        filters.append(filter_data)
        conditions.append(clean_line)
    query_data={'query':{'status':{'option':'securable'},'type':item_data.get('base'),'stats':[{'type':'and','filters':filters}],'filters':{'type_filters':{'filters':{'rarity':{'option':item_data.get('rarity','RARE').lower()}}},'trade_filters':{'filters':{'price':{'max':budget,'option':'divine'}}}}},'sort':{'price':'asc'}}
    if item_data.get('rarity')=='UNIQUE':query_data['query']['name']=item_data['name'].split(', ')[0]
    return {'league':league,'complete':bool(filters) and not unmapped,'query':query_data,'conditions':conditions,'unmapped':unmapped,'mode':'exact_values'}
