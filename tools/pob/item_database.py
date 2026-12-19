"""Public PoE2DB metadata. Only inert markup and JSON literals are read."""
import base64
import collections
import gzip
import hashlib
import html
import json
import re
import time
from pathlib import Path
from season_trials import download
from wiki_details import link_popups,refresh_popups,enrich_wiki
from effect_sources import enrich_effects,refresh_sources,read_cache

main_pages={'Unique_item':'unique','Skill_Gems':'skill','Support_Gems':'support','Keywords':'keyword'}
sources=('normal','essence','perfect_essence','corrupted','desecrated','bloodmark')
slug_pattern=r'[\w%()-]{1,140}'
schema=1
# These modifier-only pages have no #ModifiersCalc directory entry.
strategy_groups = (
    'Waystones_low_tier Waystones_mid_tier Waystones_top_tier '
    'Abyss_Tablet Breach_Tablet Delirium_Tablet Expedition_Tablet Irradiated_Tablet '
    'Overseer_Tablet Ritual_Tablet Temple_Tablet Amphora_Relic Coffer_Relic Incense_Relic '
    'Seal_Relic Tapestry_Relic Urn_Relic Vase_Relic'
).split()
index_revision = 5

def release_number(home):
    match=re.search(r'>Release\s+<small[^>]*>(\d+\.\d+)',home)
    return match[1] if match else ''

def text(fragment):
    fragment=re.sub(r'<br\s*/?>',' · ',fragment,flags=re.I)
    raw=html.unescape(re.sub(r'<[^>]*>','',fragment))
    return ' '.join(raw.split())[:1800]

def directories(page):
    return list(dict.fromkeys(re.findall(r'href="/us/([A-Za-z0-9_]{2,45})#ModifiersCalc"',page)))

def blocks(card,css):
    return [text(x) for x in re.findall(r'<div class="(?:'+css+r')">(.*?)</div>',card+'</div>',re.S) if text(x)]

def effect_refs(fragment):
    """Keep only displayed glossary terms and explicit local skill routes. Never store hover URLs."""
    words=[text(value) for value in re.findall(r'<span class="KeywordPopups"[^>]*>(.*?)</span>',fragment,re.S)]
    skills=re.findall(r'<a [^>]*class="(?:gemitem|gem_[a-z]+)"[^>]*href="(?:/(?:cn|us)/)?('+slug_pattern+r')"',fragment,re.ASCII)
    return list(dict.fromkeys(['@'+slug for slug in skills]+[word for word in words if 0<len(word)<120]))

def add_refs(entry,fragments):
    refs=[effect_refs(fragment) for fragment in fragments]
    if any(refs):entry['refs']=refs

def mutation_rows(page):
    rows={}
    for part in page.split('class="flex-grow-1 ms-2">')[1:]:
        anchor=re.match(r'<a [^>]*href="(?:/(?:cn|us)/)?('+slug_pattern+r')"[^>]*>.*?</a><div class="mutatedMods">',part,re.ASCII)
        if not anchor:continue
        effects=re.findall(r'<div class="poe2 mutatedMod"><div>(.*?)</div>',part,re.S)
        if effects:rows[anchor[1]]=effects
    return rows

def parse_cards(page,kind,family=''):
    entries={}
    for part in page.split('class="flex-grow-1 ms-2">')[1:]:
        card=part.split('</div></div></div>',1)[0]
        anchor=re.match(r'(?:<div>)?<a ([^>]+)>(.*?)</a>',card,re.S)
        if not anchor:continue
        attrs,label=anchor.groups()
        slug=re.search(r'href="(?:/(?:cn|us)/)?('+slug_pattern+')"',attrs,re.ASCII)
        if not slug:continue
        slug=slug[1]
        entry=dict(kind=kind,slug=slug,name=text(label))
        body=card[anchor.end():]
        effects=[]
        fragments=None
        if kind in ('skill','support'):
            if not re.search(r'class="(?:gemitem|gem_[a-z]+)"',attrs):continue
            tags=blocks(body,'default')
            entry['tags']=tags[0] if tags else ''
            body=re.sub(r'^</div>(?:<div class="default">.*?</div>)?','',body,flags=re.S)
            effects=[text(body.replace('</div>',' · ')).strip(' ·')]
        elif kind=='keyword':
            if 'fontinSmallCaps' not in attrs:continue
            effects=[text(body)]
        else:
            if kind=='unique':
                name=re.search(r'class="uniqueName">(.*?)</span>',label,re.S)
                base=re.search(r'class="uniqueTypeLine">(.*?)</span>',label,re.S)
                if not name or not base:continue
                entry.update(name=text(name[1]),base=text(base[1]))
                category=re.match(r'</div><div>([^<]+)</div>',body)
                if category:entry['category']=text(category[1])
            else:
                if 'class="whiteitem ' not in attrs:continue
                entry['group']=family
            requirements=blocks(body,'requirements')
            if requirements:entry['req']=requirements[0]
            fragments=[part for part in re.findall(r'<div class="(?:property|implicitMod|explicitMod|enchantMod|fracturedMod|corrupted)">(.*?)</div>',body+'</div>',re.S) if text(part)]
            effects=[text(part) for part in fragments]
        entry['lines']=[x for x in effects if x]
        if not entry['name'] or (not entry['lines'] and kind in ('skill','support','keyword')):continue
        add_refs(entry,fragments if fragments is not None else [card[anchor.end():]])
        key=(slug,family)
        if key not in entries or len(str(entries[key]['lines']))<len(str(entry['lines'])):entries[key]=entry
    return entries

def parse_mods(page):
    if 'new ModsView(' not in page:return {}
    return json.JSONDecoder().raw_decode(page.split('new ModsView(',1)[1].lstrip())[0]

def mod_signature(mod):
    # Numeric ranges and metadata, not language-dependent display order.
    return (tuple(mod.get('ModFamilyList') or []),str(mod.get('ModGenerationTypeID')),str(mod.get('Level')),mod.get('Code'),
            tuple(mod.get('fossil_no') or []),tuple(sorted(re.findall(r'\d+(?:\.\d+)?',text(mod.get('str',''))))))

def parse_pool(page,translated,family):
    data=parse_mods(page)
    local=parse_mods(translated)
    result=[]
    for source in sources:
        indexed=collections.defaultdict(list)
        for mod in local.get(source,[]):indexed[mod_signature(mod)].append(mod)
        for mod in data.get(source,[]):
            effect=text(mod.get('str',''))
            if not effect:continue
            name=text(mod.get('Name') or '')
            families=mod.get('ModFamilyList') or []
            side=data.get('gen',{}).get(str(mod.get('ModGenerationTypeID')),'')
            entry=dict(kind='mod',group=family,slug=family,pool=source,side=side,
                       name=name or ' / '.join(families) or effect,lines=[effect],tags=' '.join(families),ilvl=int(mod.get('Level') or 0))
            add_refs(entry,[mod.get('str','')])
            matched=indexed[mod_signature(mod)]
            if len(matched)==1:
                entry['zh']=text(matched[0].get('Name') or '')
                entry['cn']=[text(matched[0].get('str',''))]
                local_refs=effect_refs(matched[0].get('str',''))
                if local_refs:entry['cn_refs']=[local_refs]
            result.append(entry)
    return result

def directory_rows(page,translated,name):
    kind=main_pages.get(name,'base')
    group=name if kind=='base' else ''
    mutations=mutation_rows(page) if kind=='unique' else {}
    cn_mutations=mutation_rows(translated) if mutations else {}
    local=parse_cards(translated,kind,group)
    cards=parse_cards(page,kind,group)
    rows=[]
    for key,entry in cards.items():
        localized=local.get(key)
        if localized:
            entry.update(zh=localized['name'],cn=localized['lines'])
            # Translations can reorder entire modifiers. Use the actual localized markup.
            entry['cn_refs']=localized.get('refs',[])
            for field in ('base','tags','req'):
                if localized.get(field):entry['zh_'+field]=localized[field]
        extra=mutations.get(entry['slug'])
        if extra:
            variant={'lines':[text(part) for part in extra]}
            add_refs(variant,extra)
            localized_extra=cn_mutations.get(entry['slug'],[])
            if len(localized_extra)==len(extra):
                variant['cn']=[text(part) for part in localized_extra]
                variant['cn_refs']=[effect_refs(part) for part in localized_extra]
            entry['mutations']=variant
        if entry.get('req'):
            for stat,regex in [('level',r'Level (\d+)'),('str',r'(\d+) Str'),('dex',r'(\d+) Dex'),('int',r'(\d+) Int')]:
                value=re.search(regex,entry['req'])
                if value:entry[stat]=int(value[1])
        rows.append(entry)
    if kind=='base':rows.extend(parse_pool(page,translated,name))
    return rows

def linked_skills(rows):
    known={row['slug'] for row in rows if row['kind'] in ('skill','support')}
    return sorted({ref[1:] for row in rows for refs in row.get('refs',[]) for ref in refs
                   if ref.startswith('@') and ref[1:] not in known and re.fullmatch(r'[A-Za-z0-9_]{2,100}',ref[1:])})

def granted_skill(page):
    title=re.search(r'<div class="itemName">\s*<span class="lc">([^<]+)</span>',page)
    body=re.search(r'<div class="secDescrText">(.*?)</div>',page,re.S)
    if not title or not body or not text(body[1]):return None
    return text(title[1]),body[1]

def add_granted_skills(folder,rows):
    for slug in linked_skills(rows):
        source=folder/('extra-us-'+slug)
        if not source.exists():continue
        skill=granted_skill(source.read_text(encoding='utf8'))
        if not skill:continue
        entry=dict(kind='skill',slug=slug,name=skill[0],lines=[text(skill[1])])
        add_refs(entry,[skill[1]])
        source=folder/('extra-cn-'+slug)
        localized=granted_skill(source.read_text(encoding='utf8')) if source.exists() else None
        if localized:entry.update(zh=localized[0],cn=[text(localized[1])],cn_refs=[effect_refs(localized[1])])
        rows.append(entry)

def match_popup_names(page,translated):
    # The same public popup can have different visible titles in the two languages.
    # Shared IDs are opaque and are never stored or requested.
    pattern=r'<span class="KeywordPopups" data-hover="(\?s=[^"]+)">(.*?)</span>'
    english=collections.defaultdict(set)
    for token,value in re.findall(pattern,page,re.S):
        english[token].add(text(value))
    translations=collections.defaultdict(set)
    for token,value in re.findall(pattern,translated,re.S):
        translations[text(value)].update(english.get(token,()))
    return translations

def resolve_popups(rows,pairs):
    names={entry['name'].lower():entry['slug'] for entry in rows if entry['kind']=='keyword'}
    for entry in rows:
        for item in [entry,entry.get('mutations')]:
            if not item or not item.get('cn_refs'):continue
            local={}
            context={word.lower() for line in item.get('refs',[]) for word in line}
            for line in item['cn_refs']:
                for word in line:
                    ids={names[value.lower()] for value in pairs.get(word,()) if value.lower() in names and value.lower() in context}
                    if len(ids)==1:local[word]=next(iter(ids))
            if local:item['popup_ids']=local

def create_index(folder,stop=None,now=None,progress=None):
    def read(name):
        return (folder/name).read_text(encoding='utf8')
    pages=directories(read('Modifiers'))
    result=[]
    pairs=collections.defaultdict(set)
    missing=[]
    for name in [*main_pages,*pages]:
        try:
            page=read(name)
            localized=read('cn-'+name) if (folder/('cn-'+name)).is_file() else ''
            if name in main_pages:
                for word,values in match_popup_names(page,localized).items():pairs[word].update(values)
            try:entries=directory_rows(page,localized,name)
            except (ValueError,TypeError,KeyError):entries=directory_rows(page,'',name)
            if not entries:missing.append(name)
            result.extend(entries)
        except (OSError,ValueError,TypeError,KeyError):missing.append(name)
    for name in strategy_groups:
        if name in pages or not (folder/name).is_file():continue
        translated=read('cn-'+name) if (folder/('cn-'+name)).is_file() else ''
        for entry in parse_pool(read(name),translated,name):
            # Internal stat keys are not searchable tooltip text.
            for field in ('lines','cn'):
                if field in entry:
                    entry[field]=[' · '.join(part for part in entry[field][0].split(' · ')
                                           if not re.search(r'\[[+-]?\d+\]$',part))]
            if entry['lines'][0]:result.append(entry)
    add_granted_skills(folder,result)
    resolve_popups(result,pairs)
    if (folder/'cn-Unique_item').is_file():link_popups(folder,result,read('cn-Unique_item'))
    enrich_effects(folder,result,now)
    if stop is not None:
        from wiki_translate import update_translations
        try:
            remaining=update_translations(folder,result,stop,now)
            if progress is not None:progress["remaining"]=remaining
        except InterruptedError:raise
        except (OSError,ValueError,TypeError,KeyError):pass
    enrich_wiki(folder,result,now)
    return result,missing

def package_index(folder,stop=None,now=None):
    progress={}
    rows,missing=create_index(folder,stop,now,progress)
    counts=dict(collections.Counter(row['kind'] for row in rows))
    for kind,minimum in dict(unique=300,skill=100,support=150,base=350,keyword=450,mod=2000).items():
        if counts.get(kind,0)<minimum:raise ValueError('incomplete '+kind)
    release=release_number((folder/'home').read_text(encoding='utf8'))
    sources_cache=read_cache(folder/'effect-sources.json')
    effects=dict(articles=sum('wiki_rev' in row for row in rows),notes=sum(len(row.get('mechanics',[])) for row in rows),
                 pending=sources_cache.get('pending',1),checked=int(min([sources_cache.get('pob_at',0)]+
                     [page['checked'] for page in sources_cache.get('pages',{}).values()])*1000))
    effects['remaining']=progress.get('remaining',0)
    effects['inline']=sum(bool(row.get('mechanics') or row.get('wiki_details')) for row in rows)
    effects['paragraphs']=dict(collections.Counter(note['source'] for row in rows for note in row.get('wiki_details',[])))
    blob=gzip.compress(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=6,mtime=0)
    encoded=base64.b64encode(blob).decode()
    chunks=[encoded[start:start+120000] for start in range(0,len(encoded),120000)]
    files=[folder/page for page in [*main_pages,*strategy_groups,*directories((folder/'Modifiers').read_text(encoding='utf8'))] if (folder/page).exists()]
    meta=dict(schema=schema,revision=index_revision,version=hashlib.sha256(blob).hexdigest(),parts=len(chunks),counts=counts,missing=missing,
              release=release,effects=effects,translated=sum(bool(row.get('cn')) for row in rows),
              oldest=int(min(path.stat().st_mtime for path in files)*1000))
    return meta,chunks

def refresh_database(folder,send,stop,now=None):
    """Update compact public metadata daily. A bad page never replaces the last valid snapshot."""
    now=now or time.time()
    folder.mkdir(exist_ok=True,parents=True)
    state_path=folder/'published.json'
    last=json.loads(state_path.read_text()) if state_path.exists() else {}
    current=last.get('schema')==schema and last.get('revision')==index_revision and 0<=now-last.get('at',0)<86400
    new_season=False
    if current:
        source_times=[last.get('oldest'),last.get('effects',{}).get('checked')]
        current=all(stamp and 0<=now-stamp/1000<86400 for stamp in source_times)
    if current:
        try:
            homepage=download('https://poe2db.tw/us/',6500000)
            release=release_number(homepage)
            new_season=bool(release and release!=last.get('release') and 'PoE2DB' in homepage)
        except (ValueError,OSError):pass
        if not new_season and not last.get('effects',{}).get('pending') and not last.get('effects',{}).get('remaining'):return 'cached'
    errors=[]
    def refresh(name):
        path=folder/name
        if not new_season and path.exists() and 0<=now-path.stat().st_mtime<86400:return
        if stop.wait(2):raise InterruptedError()
        language='cn' if name.startswith('cn-') else 'us'
        title=name.removeprefix('cn-')
        try:
            page=download('https://poe2db.tw/'+language+'/'+('' if title=='home' else title),6500000)
            if title=='home':ok='PoE2DB' in page and (not last.get('release') or release_number(page))
            elif title=='Modifiers':ok=len(directories(page))>=30
            elif title in main_pages:ok=len(parse_cards(page,main_pages[title]))>=100
            else:ok=bool(parse_mods(page).get('normal') or parse_cards(page,'base',title))
            if not ok:raise ValueError('incomplete page')
            tmp=path.with_suffix('.next')
            tmp.write_text(page,encoding='utf8')
            tmp.replace(path)
        except Exception as error:
            if getattr(error,'code',0) in (403,429):raise
            errors.append(name)
            if len(errors)>=5:raise ValueError('source unavailable')
    refresh('home')
    release=release_number((folder/'home').read_text(encoding='utf8'))
    new_season=bool(last and release and release!=last.get('release'))
    refresh('Modifiers')
    pages=directories((folder/'Modifiers').read_text(encoding='utf8'))
    if len(pages)<30 or len(pages)>100:raise ValueError('invalid directory')
    for name in [*main_pages,*pages]:
        refresh(name)
        refresh('cn-'+name)
    if errors and last:raise ValueError('update incomplete')
    # Only follow missing gem links on the unique item directory, with a bounded daily budget.
    unique=parse_cards((folder/'Unique_item').read_text(encoding='utf8'),'unique')
    try:
        pending=refresh_sources(folder,unique.values(),stop,now,release=release)
    except InterruptedError:raise
    except (OSError,ValueError,TypeError,KeyError,AttributeError):pending=1
    if (folder/'cn-Unique_item').is_file():
        try:
            known=parse_cards((folder/'cn-Keywords').read_text(encoding='utf8'),'keyword')
            pending+=refresh_popups(folder,(folder/'cn-Unique_item').read_text(encoding='utf8'),{r['name'] for r in known.values()},stop,now)
        except InterruptedError:raise
        except (OSError,ValueError,TypeError,KeyError):pending+=1
    existing=[entry for name in ('Skill_Gems','Support_Gems') for entry in
              parse_cards((folder/name).read_text(encoding='utf8'),main_pages[name]).values()]
    for slug in linked_skills([*unique.values(),*existing])[:8]:
        for language in ('us','cn'):
            path=folder/('extra-'+language+'-'+slug)
            if not new_season and path.exists() and 0<=now-path.stat().st_mtime<86400:continue
            if stop.wait(2):raise InterruptedError()
            try:
                page=download('https://poe2db.tw/'+language+'/'+slug,6500000)
                if not granted_skill(page):continue
                tmp=path.with_suffix('.next')
                tmp.write_text(page,encoding='utf8')
                tmp.replace(path)
            except Exception as error:
                if getattr(error,'code',0) in (403,429):raise
    optional_errors=[]
    for group in strategy_groups:
        if group in pages:continue
        for key in (group,'cn-'+group):
            refresh(key)
            if errors and errors[-1]==key:
                optional_errors.append(errors.pop())
                if not (folder/group).exists():break
    meta,chunks=package_index(folder,stop,now)
    meta['effects']['pending']=pending
    if new_season and optional_errors:raise ValueError('incomplete season')
    if meta['missing'] and last:raise ValueError('incomplete coverage')
    meta['missing']=sorted(set(meta['missing']+errors+optional_errors))
    if any(count>meta['counts'].get(kind,0)*1.25 for kind,count in last.get('counts',{}).items()):
        raise ValueError('unexpected coverage loss')
    if meta['version']!=last.get('version'):
        for index,chunk in enumerate(chunks):
            if stop.is_set():raise InterruptedError()
            if not send(dict(version=meta['version'],index=index,chunk=chunk)).get('ok'):raise ValueError('sync')
    if not send(dict(manifest=meta)).get('ok'):raise ValueError('publish')
    if not errors and not meta['missing']:
        tmp=state_path.with_suffix('.next')
        tmp.write_text(json.dumps(dict(**meta,at=now)))
        tmp.replace(state_path)
    return sum(meta['counts'].values())
