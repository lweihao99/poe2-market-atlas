"""Small, offline, versioned subset of the site's item database for the stash overlay."""
import json
import re
import time
import unicodedata
from pathlib import Path

book_path=Path(__file__).resolve().parents[2]/'.local-pob/codex-db/overlay-effects.json'
book_schema=4

def identity(name,base):
    def key(value):
        return ''.join(unicodedata.normalize('NFKC',value).casefold().replace('’',"'").split())
    return key(name)+'\n'+key(base)

def display_lines(row):
    # Hidden engine flags, flavour and optional mutations aren't stock effects.
    lines=[]
    for raw in row.get('cn') or row.get('lines',[]):
        line=' '.join(raw.split())
        if not line or re.search(r'\[[+-]?\d+\]$|\(Hidden\)$|^local |^visual |<[^>]+>',line,re.I):continue
        if line not in lines:lines.append(line)
    return lines

def descriptions(row,keywords):
    sections=[]
    def add(source,value):
        if not value:return
        text=value.strip().replace(' · · ','\n').replace(' · ',' ').replace('： •','：\n•').replace(' • ','\n• ')
        if text and all(text!=entry[1] for entry in sections):sections.append([source,text])

    for note in row.get('mechanics',[]):
        label=note.get('zh','')
        prefix=label+'　' if label and len(label)<=9 else ''
        add('Wiki 整理' if note.get('translated') else 'Wiki 原文',prefix+note['body'])
    lines=[line for line in display_lines(row) if line not in ('被腐化','Corrupted','对试炼使用时摧毁该物品')] or display_lines(row)
    notes=row.get('wiki_details',[])
    secondary=re.compile(r'^(?:腐化|闪耀|镜像|使用神圣石|使用瓦尔|Foil )|遗物钥匙|外观|视觉效果')
    for note in notes:
        if note['source']=='reviewed' and not secondary.search(note['zh']):add('Wiki 整理',note['zh'])

    # Only use a glossary definition for an explicit, distinctive marked term.
    for term,slug in row.get('popup_ids',{}).items():
        if slug not in keywords or not any(term in line for line in lines):continue
        if not (term in lines or slug in {
            'Leviathan_Scales','Sinister_Jewel_Sockets','Spectral_Fire','Redblade_Ferocity','Bloodwell','Fortified',
            'Runefathers_Challenge','Runefathers_Boast','Druidic_Prowess','Blood-Soaked',
            'Inevitable_Critical_Hits','Overencumbered','Wayfarer','Wind_Blades','Mages_Legacy'
        }):continue
        definition=keywords[slug]
        if definition and not any(term in value for _,value in sections):
            add('词典',term+'　'+'\n'.join(definition))

    for note in notes:
        if note['source']=='machine' and not secondary.search(note['zh']) and re.match(r'^[^，。；：]{2,16}：',note['zh']):
            add('Wiki 机翻',note['zh'])
    # Prefer mechanically distinctive lines over generic attribute rolls.
    def weight(line):
        if re.fullmatch(r'获得技能: (招架|架盾)|Grants Skill: (Parry|Raise Shield)',line):return 0
        if re.search(r'格挡时|配置|掉落|扩散|必定|施加|招架|赋予|抗性上限|以此|造成流血|无法|不能|不再|不会|改为|而非|取代|失去|额外承受|视作|没有|代替|免疫|每当|击败|击杀|触发|instead|cannot|never|trigger',line,re.I):return 3
        if re.search(r'每|持续|使你|献祭|翻滚|消耗|获得技能|击中|上限为|图腾|召唤|每秒|grants skill|when | per ',line,re.I):return 2
        if len(line)>23 or not re.search(r'\d',line):return 1
        return 0
    important=[line for line in lines if weight(line)>=2]
    selected=sorted(range(len(lines)),key=lambda i:(weight(lines[i]),i),reverse=True)[:min(3,max(2,len(important)))]
    selected=[lines[i] for i in sorted(selected)]
    if important or not notes:add('装备词缀','\n'.join(selected))
    for note in notes:
        add({'machine':'Wiki 机翻','reviewed':'Wiki 整理'}.get(note['source'],'Wiki 原文'),note.get('zh') or note.get('en'))
    if not important and notes:add('装备词缀','\n'.join(selected))
    return sections

def make_book(rows,groups,version,release,tw=None,mods=None):
    from unique_rolls import templates
    keywords={row['slug']:display_lines(row) for row in rows if row['kind']=='keyword'}
    entries={}
    aliases={}
    for row in rows:
        if row.get('kind')!='unique' or not row.get('base'):continue
        sections=descriptions(row,keywords)
        if not sections:continue
        slug=row['slug']
        tw_lines=(tw or {}).get((slug,''),{}).get('lines',[])
        entries[slug]=dict(name=row['name'],base=row['base'],sections=sections,rolls=templates(row,tw_lines,mods))
        for name,base in [(row['name'],row['base']),(row.get('zh'),row.get('zh_base'))]:
            if name and base:aliases.setdefault(identity(name,base),set()).add(slug)
    for locale in ('cn','tw'):
        for name,base,alias,translated_base in groups.get('Unique_item-'+locale,[]):
            if name and base and alias and translated_base:
                targets=aliases.get(identity(name,base))
                if targets:aliases.setdefault(identity(alias,translated_base),set()).update(targets)
    return dict(schema=book_schema,version=version,release=release,created=int(time.time()),entries=entries,
                aliases={key:next(iter(slugs)) for key,slugs in aliases.items() if len(slugs)==1})

def refresh_book(folder):
    from effect_sources import read_cache,save_cache
    from item_database import package_index
    import base64,gzip
    path=folder/book_path.name
    manifest=read_cache(folder/'published.json')
    if not manifest.get('version'):return
    if path.exists() and path.stat().st_mtime>=max((folder/name).stat().st_mtime for name in ('published.json','overlay-labels.json') if (folder/name).exists()):
        old=read_cache(path)
        if old.get('schema')==book_schema and old.get('version')==manifest['version'] and old.get('entries'):return
    meta,parts=package_index(folder)
    if meta['version']!=manifest['version']:return
    rows=json.loads(gzip.decompress(base64.b64decode(''.join(parts))))
    labels=read_cache(folder/'overlay-labels.json')
    from item_database import parse_cards
    tw_path=folder/'tw-Unique_item'
    tw=parse_cards(tw_path.read_text(encoding='utf8').replace('/tw/','/cn/'),'unique') if tw_path.exists() else {}
    mods=read_cache(folder/'effect-sources.json').get('mods',{})
    book=make_book(rows,labels.get('groups',{}),meta['version'],meta['release'],tw,mods)
    if len(book['entries'])<300:raise ValueError('incomplete overlay effects')
    save_cache(path,book)

class effect_reader:
    def __init__(self,path=book_path):
        from unique_market import market_reader
        self.market=market_reader(path.parent)
        self.path=path
        self.stamp=None
        self.book={}
        self.last_key=None
        self.until=0
        self.page=0

    def lookup(self,details):
        if details.get('rarity')!='unique' or not details.get('name') or not details.get('base'):return
        try:
            file_info=self.path.stat()
            stamp=(file_info.st_mtime_ns,file_info.st_size)
            if stamp!=self.stamp:
                data=json.loads(self.path.read_bytes())
                if data.get('schema')!=book_schema:return
                self.book=data
                self.stamp=stamp
            slug=self.book['aliases'].get(identity(details['name'],details['base']))
            entry=self.book['entries'].get(slug)
            if entry and entry.get('sections'):return entry
        except (OSError,ValueError,TypeError,KeyError,AttributeError):return

    def for_copy(self,details,item_text,found,mode,more,now,seconds,quotes=None):
        if mode=='off' or details.get('rarity')!='unique' or re.search(r'(?im)^\s*(?:Unidentified\b|未鉴定|未鑑定)',item_text):
            self.last_key=None
            return None
        entry=self.lookup(details)
        if not entry or (found and entry['name']!=found[2]):
            self.last_key=None
            return None
        key=(details['name'],details['base'],details.get('corrupt'),hash(item_text))
        try:
            from unique_rolls import analyze
            report=analyze(entry,item_text,details.get('corrupt'),self.market.lookup(entry,quotes))
        except (ValueError,TypeError,KeyError,AttributeError,IndexError,OverflowError,OSError):
            report=None
        if report:
            summary,sections=report
            if not more:
                source,value=entry['sections'][0]
                brief=next(chunks(value,145 if mode=='full' else 112))
                self.page=-1
                self.last_key=key
                self.until=now+seconds
                title='原版效果 · 已腐化' if details.get('corrupt') else '传奇效果'
                return title+' · '+source+'　F6 档次与依据',brief+('…' if len(brief)<len(value) else ''),summary
            entry=dict(entry,sections=sections+entry['sections'])
        self.page=self.page+1 if more and key==self.last_key and now<self.until else 0
        expanded=more or mode=='full'
        panel=effect_panel(entry,details.get('corrupt'),mode,expanded,self.page)
        self.last_key=key if expanded or panel[1]==entry['sections'][0][1] else None
        self.until=now+seconds
        return panel

def chunks(text,budget):
    # Split long notes at sentence boundaries, preserving all conditions for F6.
    while len(text)>budget:
        end=max((i+1 for i,c in enumerate(text[:budget]) if c in '。\n；！？”'),default=0)
        if not end:end=budget
        yield text[:end].strip()
        text=text[end:].lstrip()
    if text:yield text

def effect_panel(entry,corrupt,mode,expanded,page=0):
    if not entry or mode=='off':return None
    heading='原版效果 · 已腐化，请核对实物' if corrupt else '传奇效果'
    if expanded or mode=='full':
        pages=[(source,part) for source,text in entry['sections'] for part in chunks(text,170)]
        index=page%len(pages)
        source,value=pages[index]
        hint=f'　{index+1}/{len(pages)} · F6 下一页' if len(pages)>1 else ''
    else:
        source,text=entry['sections'][0]
        value=next(chunks(text,112))
        if len(value)<len(text):value+='…'
        hint='　F6 详解' if len(value.rstrip('…'))<len(text) or len(entry['sections'])>1 else ''
    return heading+' · '+source+hint,value
