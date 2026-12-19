"""Build local bilingual item labels from matching public PoE2DB card routes."""
import json
import re
import time
from effect_sources import read_cache,save_cache,day
from item_database import parse_cards,text,download

# The exchange classifies Abyss omens under Ritual. The currency directory
# alone omits both these omens and several socketable families.
base_catalogs={'Runeforging','Emerald'}
pages={'Currency_Exchange':400,'Runeforging':700,'Emerald':4,'Omen':30,'Abyss':15,'Rune':110,'Idol':20,'Unique_item':350,'Stackable_Currency':140,'Map_Fragments':5,'Tablet':4,'Soul_Core':40}

def cards(source,page):
    source=source.replace('/tw/','/cn/')
    if page=='Currency_Exchange' or page in base_catalogs:
        # Includes new exchange classes without a list of English item names.
        # Ignore icon-only anchors, localized order and unrelated link classes.
        anchors=re.findall(r'<a class="(?:whiteitem \w+|item_currency StackableCurrency)" [^>]*href="(?:/(?:cn|us)/)?([\w%()-]{1,140})"[^>]*>([^<]+)</a>',source)
        return {slug:(text(title),'') for slug,title in anchors if title.strip()}
    if page=='Unique_item':
        return {key:(row['name'],row.get('base','')) for key,row in parse_cards(source,'unique').items()}
    output={}
    for part in source.split('class="flex-grow-1 ms-2">')[1:]:
        match=re.match(r'(?:<div>)?<a class="(?:item_currency StackableCurrency|whiteitem (?:TowerAugmentation|MapFragment|SoulCore|Omen))" [^>]*href="(?:/(?:cn|us)/)?([\w%()-]{1,140})"[^>]*>(.*?)</a>',part,re.S)
        if match:output[match[1]]=(text(match[2]),'')
    return output

def refresh_gems(folder,stop,now,force=False):
    # The US and CN support directories are already refreshed by the database job.
    # Join by route, not array position or the optional Lineage tag.
    path=folder/'overlay-gems.json'
    previous=read_cache(path)
    sources=[folder/name for name in ('Support_Gems','cn-Support_Gems','tw-Support_Gems')]
    if (not force and 0<=now-previous.get('updated',0)<day and previous.get('items') and
            all(file.exists() and file.stat().st_mtime<=previous['updated'] for file in sources)):return
    if not all(file.exists() for file in sources[:2]):return
    tw_file=sources[2]
    if force or not tw_file.exists() or now-tw_file.stat().st_mtime>=day:
        if stop.wait(1):raise InterruptedError()
        source=download('https://poe2db.tw/tw/Support_Gems',6500000)
        if len(parse_cards(source.replace('/tw/','/cn/'),'support'))<400:return
        temp=tw_file.with_suffix('.labels-next')
        temp.write_text(source,encoding='utf8')
        temp.replace(tw_file)
    us,cn,tw=[parse_cards(file.read_text(encoding='utf8').replace('/tw/','/cn/'),'support') for file in sources]
    items=[]
    for key,row in us.items():
        name=row['name']
        if not name or name.startswith('['):continue
        items.append([name,cn.get(key,{}).get('name',''),tw.get(key,{}).get('name',''),
                      'Lineage' in row.get('tags','').split(', ')])
    if len(items)<400 or sum(bool(cn_name and tw_name) for _,cn_name,tw_name,_ in items)<len(items)*.9:return
    save_cache(path,dict(updated=now,items=items))

def refresh_labels(folder,stop,now=None):
    now=now or time.time()
    path=folder/'overlay-labels.json'
    previous=read_cache(path)
    groups=previous.get('groups',{})
    league=read_cache(folder.parent/'overlay-quotes.json').get('league') or previous.get('league','')
    release=read_cache(folder/'published.json').get('release') or previous.get('release','')
    changed=any(current and previous.get(field) and current!=previous[field]
                for field,current in (('league',league),('release',release)))
    try:refresh_gems(folder,stop,now,changed)
    except InterruptedError:raise
    except (OSError,ValueError,TypeError) as error:
        if stop.is_set() or getattr(error,'code',0) in (403,429):return
    index_file=folder/'effects-preview.json'
    index_stamp=index_file.stat().st_mtime_ns if index_file.exists() else 0
    fresh=not changed and previous.get('schema')==2 and 0<=now-previous.get('updated',0)<day
    if (fresh and previous.get('base_stamp')==index_stamp and previous.get('league')==league and
            previous.get('release')==release and not previous.get('retry') and
            all(page+'-'+lang in groups for page in pages for lang in ('cn','tw'))):return
    if index_stamp and previous.get('base_stamp')!=index_stamp:
        try:
            rows=json.loads(index_file.read_bytes())
            pairs=[['',row['name'],'',row['zh']] for row in rows if row.get('kind')=='base' and row.get('zh')]
            if len(pairs)>=300:groups['database-cn']=pairs
            else:index_stamp=0
        except (ValueError,TypeError,AttributeError,KeyError,OSError):index_stamp=0
    retry=[]
    def publish():
        if groups:save_cache(path,dict(schema=2,updated=now if not fresh else previous['updated'],groups=groups,
            league=league,release=release,base_stamp=index_stamp,retry=retry))
    for page,minimum in pages.items():
        if (fresh and page not in previous.get('retry',[]) and
                all(page+'-'+lang in groups for lang in ('cn','tw'))):continue
        localized={}
        for language in ('us','cn','tw'):
            filename=page if language=='us' and page=='Unique_item' else language+'-'+page
            file=folder/filename
            try:
                if file.exists() and ((not changed and page not in previous.get('retry',[]) and now-file.stat().st_mtime<day) or filename in ('Unique_item','cn-Unique_item')):
                    data=cards(file.read_text(encoding='utf8'),page)
                else:
                    if stop.wait(2):raise InterruptedError()
                    source=download('https://poe2db.tw/'+language+'/'+page,6500000)
                    data=cards(source,page)
                    if len(data)>=minimum:
                        temp=file.with_suffix('.labels-next')
                        temp.write_text(source,encoding='utf8')
                        temp.replace(file)
                if len(data)>=minimum:localized[language]=data
            except InterruptedError:raise
            except (OSError,ValueError,TypeError) as error:
                if getattr(error,'code',0) in (403,429):
                    retry.extend(list(pages)[list(pages).index(page):])
                    publish()
                    return
        for language in ('cn','tw'):
            pairs=[]
            for slug,(alias,local_base) in localized.get(language,{}).items():
                name,base=localized.get('us',{}).get(slug,('',''))
                if name and alias and (not base or local_base):
                    if not re.search(r'[\u3400-\u9fff]',alias):continue
                    pairs.append(['',name,'',alias] if page in base_catalogs else [name,base,alias,local_base])
            key=page+'-'+language
            if len(pairs)>=max(minimum,.85*len(groups.get(key,[]))):
                groups[key]=pairs
            elif page not in retry:retry.append(page)
    publish()
