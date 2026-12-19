"""Supplementary item definitions, tied to the source version and item."""
import hashlib
import html
import re
import time
from pathlib import Path
from effect_sources import read_cache,save_cache,clean_name,plain_text,day,max_age
from season_trials import download

popup_pattern=re.compile(r'data-hover="(https://cdn\.poe2db\.tw/cache2/cn/Poe_Data_KeywordPopups_hover/[a-f0-9]{64})">([^<>]+)<')

def popup_links(source):
    for part in source.split('class="flex-grow-1 ms-2">')[1:]:
        card=part.split('</div></div></div>',1)[0]
        slug=re.search(r'<a [^>]*href="(?:/cn/)?([\w%()-]{1,140})"',card,re.ASCII)
        if slug:
            for url,label in popup_pattern.findall(card):
                yield slug[1],url,html.unescape(label).strip()

def refresh_popups(folder,source,known,stop,now,fetch=download):
    path=folder/'popup-sources.json'
    cache=read_cache(path)
    wanted=sorted({url for _,url,label in popup_links(source) if label not in known})
    cache={url:cache[url] for url in wanted if url in cache}
    pending=[url for url in wanted if not 0<=now-cache.get(url,{}).get('at',0)<7*day]
    for url in pending[:80]:
        if stop.wait(1.5):raise InterruptedError()
        try:
            page=fetch(url,250000)
            ids=set(re.findall(r'<h5 [^>]*>\s*<a href="(?:/cn/)?([\w%()-]{1,140})"',page,re.ASCII))
            if 'keywordPopups' not in page:break
            cache[url]=dict(at=now,slug=next(iter(ids)) if len(ids)==1 else '')
        except (OSError,ValueError) as error:
            if getattr(error,'code',0)==404:cache[url]=dict(at=now,slug='')
            else:break
    save_cache(path,cache)
    return sum(url not in cache for url in wanted)

def link_popups(folder,rows,source):
    cache=read_cache(folder/'popup-sources.json')
    slugs={r['slug'] for r in rows if r['kind']=='keyword'}
    items={r['slug']:r for r in rows if r['kind']=='unique'}
    links={}
    for slug,url,label in popup_links(source):
        target=cache.get(url,{}).get('slug')
        if target in slugs:links.setdefault((slug,label),set()).add(target)
    for (slug,label),targets in links.items():
        if slug in items and len(targets)==1:
            items[slug].setdefault('popup_ids',{})[label]=next(iter(targets))

def paragraphs(page,mods):
    body=page.get('body','')
    if not body or re.search(r'\{\{\s*(?:update|disputed|outdated|unverified|verification needed|verify|needs testing)\b',body,re.I):return []
    body=re.sub(r'(?is)\{\|.*?\|\}|\{\{(?:Drop enabled|Passive skill table|#ev:).*?\}\}','',body)
    body=re.sub(r'(?i)\{\{(?:psl|sl|il|stl)\|(?:[^{}|]*\|)?([^{}|]+)\}\}',r'\1',body)
    body=re.sub(r'\{\{ml\|([A-Za-z0-9_]+)\}\}',lambda m:' / '.join(mods.get(m[1],[])),body)
    body=re.sub(r'\{\{ml\|([A-Za-z0-9_]+)\|display=stat_text\}\}',lambda m:' / '.join(mods.get(m[1],[])),body)
    body=plain_text(body.replace('{{C|mod|','{{c|mod|'))
    body=re.sub(r'[^.\n]*\.\s*\{\{confirm[^}]*\}\}','',body)
    body=re.sub(r'(?m)^id=[A-Za-z0-9_]+:\s*','',body)
    lines=[]
    for raw in body.splitlines():
        line=raw.strip(' *\t')
        if re.search(r'(?:\(legacy\)|^legacy\b|\bprevious versions?\b|^formerly\b|removed in patch)',line,re.I):break
        if re.match(r'^\d+\.\d+\.\d+',line) or re.search(r"\blegacy (?:Vaal|ignited|version|modifier)",line):continue
        if re.search(r'\b(?:id|page)=[a-zA-Z]',line):continue
        if not line or line.startswith(('=','|','!','id=','page=','thumb','File:','Image:','AND ','#REDIRECT')):continue
        line=re.sub(r'[^.]*\{\{confirm[^}]*\}\}\.?','',line) if '{{confirm' in line and '. ' not in line else line
        if '{{confirm' in line:continue
        line=re.sub(r'<(?:br|/?(?:em|i|b|small|sup))\s*/?>',' ',line,flags=re.I)
        line=re.sub(r'<(Random Curse|Azmeri Spirit|2 random radius jewel modifiers)>',r'\1',line)
        line=' '.join(line.split())
        if '2 random radius jewel modifiers' in line:line='This unique randomly generates with two of the following modifiers.'
        if re.search(r'[<>{}\[\]|]|https?:|(?:TBA|TBD|TODO|see below|citation needed|unconfirmed|unknown|needs testing|not verified)\b',line,re.I):continue
        if line.endswith(':') and (line.startswith('Only affects Passives') or line.startswith('+4 to Level')):line=line[:-1]+'.'
        if len(line)<20 or line.endswith(':') or not re.search(r'[a-zA-Z] [a-zA-Z]{2,} ',line):continue
        if len(line)>580:
            line=line[:580].rsplit('. ',1)[0]+'.' if '. ' in line[:580] else ''
        if line and line not in lines:lines.append(line)
        if len(lines)>=5 or sum(map(len,lines))>750:break
    return lines

def candidates(cache,rows,now):
    if not 0<=now-cache.get('pob_at',0)<max_age:return
    for row in rows:
        if row.get('kind')!='unique':continue
        key=clean_name(row['name'])
        page=cache.get('pages',{}).get(key,{})
        if not page.get('body') or not 0<=now-page['checked']<max_age:continue
        if clean_name(page['title'])!=key or clean_name(page['base'])!=clean_name(row.get('base','')):continue
        lines=paragraphs(page,cache.get('mods',{}))
        # A few wiki pages have copied mechanics for a different relic.
        if lines and lines[0].startswith('Using The ') and ' to complete a challenge run' in lines[0] and row['name'] not in lines[0]:continue
        if lines:yield row,page,lines

def glossary_for(rows):
    glossary={}
    for row in rows:
        if row['kind'] not in ('skill','keyword','unique','support') or not row.get('zh'):continue
        term=row['name']
        if len(term)>=4 and term.lower() not in ('more','less','level','light','base','attack speed modifier','time','always','life recovery from flasks'):
            glossary[term]=row['zh']
    glossary.update({'Bloodsoaked':'浸血','Blood-Soaked':'浸血','Blood Stance':'血之姿态','Life':'生命','Mana':'魔力','Skills':'技能','increased':'提高','reduced':'降低','more damage':'伤害总增','less damage':'伤害总降','Hits':'击中','Critical Hits':'暴击','Enemies':'敌人','Damage':'伤害','Charges':'充能','Modifiers':'词缀','Passive Skills':'天赋','Projectiles':'投射物','Dodge Roll':'闪避翻滚','Movement Speed':'移动速度','Attack Speed':'攻击速度','Armour Break':'护甲破损','Companion':'伙伴','Minions':'召唤生物','Heavy Stun':'重度晕眩','Energy Shield':'能量护盾','Item Rarity':'物品稀有度','Elemental Resistances':'元素抗性','Allies':'友军','Jewels':'珠宝'})
    return glossary

def translation_key(line):
    return hashlib.sha256(('zh-v1\n'+line).encode()).hexdigest()

def usable(line,zh):
    if not isinstance(zh,str) or not re.search('[一-鿿]',zh) or len(zh)>len(line)*2+35:return False
    if re.search(r'[<>{}\[\]|]|https?:|无法翻译|翻译如下|作为一个|术语表|译文：|�',zh):return False
    def numbers(value):
        return sorted(re.findall(r'[+-]?\d+(?:\.\d+)?%?',value.replace('％','%').replace('−','-').replace('–','-').replace('—','-')))
    if numbers(line)!=numbers(zh):return False
    if len(zh)<min(40,len(line)*.14) or re.search(r'(.{5,24})\1{3,}',zh):return False
    if re.search(r'\binstead of\b',line,re.I) and not re.search('代替|替代|改为|而非|而不|取代|而是|换成|转为|而不是',zh):return False
    if re.search(r"\b(?:not|never|cannot|no|without|doesn't|can't|won't)\b",line,re.I) and not re.search('不|无|没|未|免|禁|失|非|取消',zh):return False
    return True

def manual_notes():
    return read_cache(Path(__file__).with_name('wiki_reviewed.json'))

def selected_lines(row,lines):
    if row.get('mechanics') and all(note.get('translated') for note in row['mechanics']):
        # The existing summary has already covered the first paragraph.
        if len(lines)==1 or row['name'] in ("Cadiro's Gambit","Kalandra's Touch","Heroic Tragedy","Undying Hate"):return []
        labels={note['term'].casefold().replace('—','-') for note in row['mechanics']}
        result=[line for line in lines if line.partition(':')[0].casefold().replace('—','-') not in labels]
        lines=result if len(result)<len(lines) else lines[1:]
    return lines

def enrich_wiki(folder,rows,now=None):
    now=now or time.time()
    cache=read_cache(folder/'effect-sources.json')
    translations=read_cache(folder/'wiki-zh.json')
    manual=manual_notes()
    for row in rows:
        if not row.get('wiki_rev') or row.get('mechanics'):continue
        if not paragraphs(cache.get('pages',{}).get(clean_name(row['name']),{}),cache.get('mods',{})):
            row.pop('wiki_rev',None)
    for row,page,lines in candidates(cache,rows,now):
        explanations=[]
        for line in selected_lines(row,lines):
            key=translation_key(line)
            reviewed=manual.get(key,{}).get('zh')
            translated=translations.get(key)
            original=not reviewed and not usable(line,translated)
            explanations.append(dict(en=line,zh=reviewed or ('' if original else translated),
                                   source='reviewed' if reviewed else 'original' if original else 'machine'))
        if explanations:
            row['wiki_rev']=page['rev']
            row['wiki_details']=explanations
            if row.get('mechanics'):
                row['mechanics']=[note for note in row['mechanics'] if note.get('translated')]
