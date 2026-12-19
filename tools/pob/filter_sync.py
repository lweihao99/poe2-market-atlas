"""Install an owner-selected economy overlay as a separate, backed-up PoE2 filter."""
import datetime
import hashlib
import json
from pathlib import Path
import re


patch_names={'Crimson Copper':'Sanguar Resin','Crimson Leather':'Sanguar Thread','Crimson Silver':'Sanguar Oil'}


def exact_bases(text):
    return {name for line in text.splitlines() if line.strip().startswith('BaseType == ')
            for name in re.findall(r'"([^"]+)"',line.split('#')[0])}


def retired_bases(previous,books):
    # References supply names only, never executable code or replacement rules.
    if len(books)!=3:raise ValueError('Missing reference')
    before=exact_bases(previous)
    after=set()
    for level,book in zip((0,4,6),books):
        if not re.search(r'(?m)^# TYPE:\s+'+str(level)+'-',book) or len(exact_bases(book))<1100:
            raise ValueError('Incomplete base reference')
        after.update(exact_bases(book))
    removed=before-after
    if len(removed)>20:raise ValueError('Large filter migration requires review')
    return sorted(removed)


def public_reference(books,checked):
    """Only share public names. Per tier: - absent, 0 exact, 1 alert, 2 unique alert."""
    levels=('0-SOFT','4-VERY-STRICT','6-UBER-PLUS-STRICT')
    versions=set()
    names={}
    for index,(level,book) in enumerate(zip(levels,books,strict=True)):
        version=re.search(r'(?m)^# VERSION:\s+([a-zA-Z0-9_.-]{1,36})\s*$',book)
        if not version or not re.search(r'(?m)^# TYPE:\s+'+level+r'\s*$',book):
            raise ValueError('Invalid NeverSink header')
        versions.add(version[1])
        for block in re.split(r'(?m)(?=^(?:Show|Hide|Minimal)\b)',book):
            lines=[line.split('#')[0].strip() for line in block.splitlines()]
            lines=[line for line in lines if line]
            if not lines or lines[0] not in ('Show','Hide','Minimal'):continue
            selectors=[line for line in lines if line.startswith('BaseType ')]
            if len(selectors)!=1 or not re.fullmatch(r'BaseType ==(?: "[^"]+")+',selectors[0]):continue
            flag='0'
            if lines[0]=='Show' and any(re.match(r'(?:PlayAlertSound|MinimapIcon|CustomAlertSound)\b',line) for line in lines):
                conditions=[line for line in lines[1:] if not re.match(r'(?:BaseType |Class |Set\w+ |Play\w+ |MinimapIcon |CustomAlertSound\w* |DisableDropSound\w*|EnableDropSound\w*)',line)]
                if not conditions:flag='1'
                elif conditions==['Rarity Unique']:flag='2'
            for name in re.findall(r'"([^"]+)"',selectors[0]):
                if not re.fullmatch(r"[A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff][A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u00ff '\u2019,:()\-]{0,119}",name):continue
                flags=names.setdefault(name,['-']*3)
                if flags[index]=='-' or flag!='0':flags[index]=flag
        if sum(flags[index]!='-' for flags in names.values())<1100:raise ValueError('Incomplete NeverSink tier')
    if len(versions)!=1:raise ValueError('Mixed NeverSink versions')
    return {'version':versions.pop(),'checked':int(checked*1000),'names':{name:''.join(flags) for name,flags in names.items()}}


def check_filter_patch(directory,force=False):
    import time,urllib.request,urllib.parse
    reference=directory/'level-4'/'base.filter'
    if not reference.exists():return []
    cache=directory/'filter-compatibility.json'
    now=time.time()
    previous=reference.read_text(encoding='utf-8-sig')
    digest=file_hash(previous.encode())
    state=json.loads(cache.read_text()) if cache.exists() else {}
    if state.get('digest')!=digest:state={'digest':digest,'removed':[]}
    if not force and state.get('next',0)>now and ('reference' in state or state.get('status')!='checked'):return state['removed']
    try:
        books=[]
        for level in ('0-SOFT','4-VERY-STRICT','6-UBER-PLUS-STRICT'):
            filename="NeverSink's filter 2 - "+level+'.filter'
            url='https://raw.githubusercontent.com/NeverSinkDev/NeverSink-Filter-for-PoE2/main/'+urllib.parse.quote(filename)
            with urllib.request.urlopen(url,timeout=6) as response:
                raw=response.read(1500001)
            if len(raw)>1500000:raise ValueError('Reference too large')
            books.append(raw.decode('utf-8-sig'))
        state.update(removed=retired_bases(previous,books),reference=public_reference(books,now),checked=now,next=now+3600,status='checked')
    except Exception as error:
        state.update(status=type(error).__name__,next=now+900)
    temp=cache.with_suffix('.tmp')
    temp.write_text(json.dumps(state),encoding='utf-8')
    temp.replace(cache)
    return state['removed']


def compatible_rules(text,removed):
    if not removed:return text
    output=[]
    for block in re.split(r'(?m)(?=^(?:Show|Hide|Minimal)\b)',text):
        skip=False
        def prune(match):
            nonlocal skip
            values=re.findall(r'"([^"]+)"',match[2])
            if not set(values).intersection(removed):return match[0]
            kept=[name for name in values if name not in removed]
            if not kept:skip=True
            return match[1]+' '.join('"'+name+'"' for name in kept)
        updated=re.sub(r'(?m)^([ \t]*BaseType == )((?:"[^"\n]+"[ \t]*)+)',prune,block)
        # Never leave an unconditional Hide/Show when its last base is gone.
        if not skip:output.append(updated)
    return ''.join(output)


def file_hash(raw_bytes):
    return hashlib.sha256(raw_bytes).hexdigest()


def validate_overlay(overlay_text):
    if not isinstance(overlay_text,str) or not overlay_text.startswith('# Atlas PoE2 economy highlights v1\n') or len(overlay_text)>1800000:
        raise ValueError('Invalid economy overlay')
    allowed_lines=[r'Show',r'    ItemLevel (?:>=|<=) (?:[1-9]|[1-9]\d|100)',r'    DisableDropSound True',r'    StackSize >= (?:[2-9]|[1-9]\d{1,2}|[1-4]\d{3}|5000)',r'    Rarity (?:Unique|Normal|Magic|Rare|Normal Magic)',r'    (?:Corrupted|Mirrored) False',r'    Quality <= (?:17|20)',r'    Sockets (?:0|<= 1)',r'    GemLevel (?:[1-9]|1[0-9]|20)',r'    BaseType == "[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ \'’,:()\-]{0,119}"',
                   r'    SetFontSize (?:3[8-9]|4[0-5])',r'    Set(?:Text|Border|Background)Color (?:\d{1,3} ){2,3}\d{1,3}',
                   r'    PlayEffect (?:Red|Yellow|Cyan(?: Temp)?|Pink|Orange|Purple)',r'    MinimapIcon (?:1 Red Star|(?:0 (?:Pink|Red|Orange|Purple)|1 (?:Yellow|Cyan)) (?:Star|Pentagon|Square|Hexagon|Diamond|Circle|Triangle))',r'    PlayAlertSound (?:[126] 200|9 300|10 (?:290|300)|6 300|8 280|6 290|3 280|5 (?:265|200)|4 (?:230|170)|2 (?:195|130|145|95)|1 (?:110|70|80|55))']
    allowed_line=re.compile('|'.join(allowed_lines))
    block_lines=[]
    def check_block():
        if block_lines and not any(line_text.startswith('    BaseType == ') for line_text in block_lines):
            raise ValueError('Unconditional overlay block would shadow the base filter')
    for line_text in overlay_text.splitlines():
        if not line_text or line_text.startswith('#'):continue
        if not allowed_line.fullmatch(line_text):raise ValueError('Unsupported overlay directive')
        if line_text=='Show':check_block();block_lines=[]
        elif not block_lines:raise ValueError('Directive outside Show block')
        block_lines.append(line_text)
        if 'Color ' in line_text and any(int(number_text)>255 for number_text in line_text.split()[1:]):raise ValueError('Invalid colour')
    check_block()
    if not block_lines:raise ValueError('Empty overlay')


def level_overlay(payload,level):
    text=payload['overlay_text']
    if payload.get('policy_version')!=3:return text
    validate_overlay(text)
    high,medium,low=payload['thresholds']
    if not 0<low<medium<high:raise ValueError('Invalid filter thresholds')
    limits=[low,min(medium,low*1.5),min(medium,low*2.5),min(medium,low*5),medium,max(medium,high*0.4)]
    cutoff=limits[level-1]
    protected=set(payload.get('protected_bases') or [])|set(payload.get('audio_overrides') or {})
    parts=text.strip().split('\n\n')
    output=[parts[0]+f'\n# Atlas L{level} | dynamic minimum {cutoff:.4g} ex | low materials use quiet labels where supported']
    for block in parts[1:]:
        if not re.search(r'(?m)^Show$',block):continue
        if block.startswith('# Quantities '):
            counts,block=block.split('\n',1)
            sizes=[int(value) for value in counts[13:].split(',')]
            if len(sizes)!=6 or not all(0<=value<=5000 for value in sizes):raise ValueError('Invalid quantities')
            quantity=sizes[level-1]
            if not quantity:continue
            block=re.sub(r'(?m)^    StackSize >= \d+\n','',block)
            if quantity>1:block=block.replace('Show\n',f'Show\n    StackSize >= {quantity}\n',1)
            output.append(block)
            continue
        match=re.search(r'(?m)^# (.+?) \| ([\d.]+) exalted',block)
        if not match:
            output.append(block)
            continue
        name,price=match.groups()
        if name in protected or float(price)+0.005>=cutoff or 'SetFontSize 45' in block:
            output.append(block)
    result='\n\n'.join(output)+'\n'
    validate_overlay(result)
    if payload.get("audit_version")!=1:verify_highlights(result,payload.get('required_rules',[]))
    return result


def verify_highlights(text,required):
    rules=set()
    for block in re.split(r'(?m)^Show\s*$',text)[1:]:
        name=re.search(r'(?m)^    BaseType == "([^"]+)"',block)
        if 'StackSize' in block:continue
        if not name or not re.search(r'(?m)^    SetFontSize (42|45)$',block):continue
        rarity=re.search(r'(?m)^    Rarity (\w+)',block)
        gem=re.search(r'(?m)^    GemLevel (\d+)',block)
        rules.add((name[1],rarity[1] if rarity else '',int(gem[1]) if gem else 0))
    if any(tuple(item) not in rules for item in required):
        raise ValueError('High-value protection missing')


def commit_filter_batch(writes):
    """Validate all variants first. On an I/O failure restore only our own writes."""
    import tempfile
    staged=[]
    committed=[]
    try:
        for path,prior,data in writes:
            if path.is_symlink():raise ValueError('Unsafe managed file')
            with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as file:
                staged.append((path,prior,data,Path(file.name)))
                file.write(data)
        for path,prior,data,temp in staged:
            if path.is_symlink() or (path.read_bytes() if path.exists() else None)!=prior:
                raise ValueError('Managed file was edited during sync')
            temp.replace(path)
            committed.append((path,prior,data))
            if path.read_bytes()!=data:raise ValueError('Write verification failed')
    except Exception:
        for path,prior,data in reversed(committed):
            if path.is_symlink() or not path.exists() or path.read_bytes()!=data:continue
            if prior is None:path.unlink()
            else:
                with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as restore:
                    restore.write(prior)
                Path(restore.name).replace(path)
        raise
    finally:
        for _,_,_,temp in staged:temp.unlink(missing_ok=True)


def sync_filter(config_path,payload_data,selected=False,writes=None,reports=None):
    config_path=Path(config_path)
    config_data=json.loads(config_path.read_text(encoding='utf-8'))
    if not config_data.get('enabled'):return {'status':'disabled'}
    alternate=selected and payload_data.get('league')!=config_data['league']
    if alternate and not payload_data.get('starter') and config_data.get('follow_season'):
        config_data['league']=payload_data['league']
        alternate=False
    if alternate:
        league_name=payload_data['league']
        if not isinstance(league_name,str) or not league_name.strip() or len(league_name)>100:raise ValueError('Invalid league')
        suffix=re.sub('[^A-Za-z0-9_-]','_',league_name)[:45]+'_'+file_hash(league_name.encode())[:8]
        config_data.update(league=league_name,target_name='Atlas_Auto_'+suffix+'.filter')
    if not isinstance(payload_data.get('league'),str) or not payload_data['league']:raise ValueError('Missing league')
    if payload_data.get('league')!=config_data['league'] or payload_data.get('validation')!='structural_only':raise ValueError('Filter season or format mismatch')
    generated_at=datetime.datetime.fromisoformat(payload_data['generated_at'].replace('Z','+00:00'))
    if generated_at.tzinfo is None:raise ValueError('Missing source timezone')
    age_seconds=(datetime.datetime.now(datetime.timezone.utc)-generated_at).total_seconds()
    if not -300<=age_seconds<=7200:raise ValueError('Filter source is stale; retaining installed version')
    overlay_text=payload_data['overlay_text']
    validate_overlay(overlay_text)
    if payload_data.get("audit_version")!=1:verify_highlights(overlay_text,payload_data.get('required_rules',[]))
    target_directory=Path(config_data['target_directory']).resolve(strict=True)
    target_name=config_data['target_name']
    if not re.fullmatch(r'Atlas_Auto_[A-Za-z0-9_-]+\.filter',target_name):raise ValueError('Invalid managed filename')
    target_path=target_directory/target_name
    if target_path.is_symlink() or target_path.resolve().parent!=target_directory:raise ValueError('Unsafe target path')
    if payload_data.get('starter') and not alternate:raise ValueError('No fresh market data; retaining existing base')
    if alternate:
        base_text='#realm:poe2\n# Visible fallback for the selected league\nShow\n'
        state_path=config_path.with_name('filter-state-'+suffix+'.json')
    else:
        base_path=Path(config_data['base_path']).resolve(strict=True)
        base_bytes=base_path.read_bytes()
        if file_hash(base_bytes)!=config_data['base_hash']:raise ValueError('Base copy changed; review before updating')
        base_text=base_bytes.decode('utf-8-sig')
        if '#realm:poe2' not in base_text or not re.search(r'(?m)^Show(?:\s|$)',base_text):raise ValueError('Not a verified PoE2 base')
        if '# Atlas PoE2 economy highlights v1' in base_text:raise ValueError('Cannot layer over an existing Atlas output')
        state_path=config_path.with_name('filter-sync-state.json')
    state_data=json.loads(state_path.read_text(encoding='utf-8')) if state_path.exists() else {}
    if payload_data.get('starter'):
        if state_data and not state_data.get('starter'):raise ValueError('Cannot downgrade to starter')
        if state_data.get('starter'):payload_data={**payload_data,'generated_at':state_data['generated_at']}
    if not payload_data.get('starter') and not state_data.get('starter') and state_data.get('generated_at') and generated_at<datetime.datetime.fromisoformat(state_data['generated_at'].replace('Z','+00:00')):raise ValueError('Refusing an older artifact')
    removed=set(payload_data.get('retired_bases',[]))
    overlay_text=compatible_rules(overlay_text,removed)
    base_text=compatible_rules(base_text,removed)
    validate_overlay(overlay_text)
    output_bytes=(overlay_text+'\n# Original PoE2 base copy follows; no changes to its rules.\n'+base_text).replace('\r\n','\n').replace('\n','\r\n').encode('utf-8')
    if config_data.get('local_audio'):
        from filter_audio import apply_sounds,check_sounds,install_value_tones
        if not payload_data.get('starter'):install_value_tones(target_directory)
        output_text=apply_sounds(output_bytes.decode('utf8'),target_directory,payload_data.get('audio_overrides'),payload_data.get('premium_only'))
        check_sounds(output_text,target_directory)
        output_bytes=output_text.replace('\n','\r\n').encode('utf8')
    if payload_data.get('audit_version')==1:
        from filter_audit import audit_and_repair
        from filter_audio import check_sounds
        candidate=output_bytes.decode('utf8').replace('\r\n','\n')
        output_text,report=audit_and_repair(candidate,payload_data,target_directory,config_data.get('local_audio'))
        check_sounds(output_text,target_directory)
        required=[row for row in payload_data.get('required_rules',[]) if row[0] not in removed]
        verify_highlights(output_text.split('# Original PoE2 base copy follows',1)[0],required)
        if reports is not None:reports.append(dict(report,filename=target_name))
        output_bytes=output_text.replace('\n','\r\n').encode('utf8')
    output_hash=file_hash(output_bytes)
    pending=[] if writes is None else writes
    installed_bytes=target_path.read_bytes() if target_path.exists() else None
    current=(installed_bytes==output_bytes and state_data.get('installed_hash')==output_hash and state_data.get('league')==config_data['league'])
    if not current:
        if installed_bytes is not None:
            if file_hash(installed_bytes)!=state_data.get('installed_hash'):raise ValueError('Managed file was edited outside Atlas; retaining it')
            backup_directory=config_path.parent/'filter-backups'
            backup_directory.mkdir(exist_ok=True)
            backup_path=backup_directory/(file_hash(installed_bytes)+'.filter')
            if not backup_path.exists():backup_path.write_bytes(installed_bytes)
        pending.append((target_path,installed_bytes,output_bytes))
        state_data={'starter':bool(payload_data.get('starter')),'status':'installed','league':config_data['league'],'filename':target_name,
                    'installed_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'installed_hash':output_hash}
    if not current or state_data['generated_at']!=payload_data['generated_at']:
        state_data['generated_at']=payload_data['generated_at']
        pending.append((state_path,state_path.read_bytes() if state_path.exists() else None,json.dumps(state_data,ensure_ascii=False,indent=2).encode()))
    if writes is None:commit_filter_batch(pending)
    return {**state_data,'status':'current' if current else 'installed'}


def sync_from_site(config_path,site_fetch):
    config_path=Path(config_path)
    if not config_path.exists():return {'status':'not_configured'}
    config_data=json.loads(config_path.read_text(encoding='utf-8'))
    if not config_data.get('enabled'):return {'status':'disabled'}
    checked_at=datetime.datetime.now(datetime.timezone.utc).isoformat()
    last_path=config_path.with_name('filter-last-success.json')
    try:
        request_data={'league':config_data['league'],'material_audio':1,'lineage_audio':1,'market_bands':1,'charm_bands':1,'safety_bands':1,'audit_version':1,'contrast_audio':1}
        removed=[]
        cache=config_path.with_name('filter-compatibility.json')
        if config_data.get('daily_levels'):
            removed=check_filter_patch(config_path.parent)
            if cache.exists():
                state=json.loads(cache.read_bytes())
                reference=state.get('reference')
                if reference and reference['checked']!=state.get('shared') and len(json.dumps(reference))<145000:
                    request_data['reference']=reference
        payload_data=site_fetch('filter-download',request_data)
        if 'reference' in request_data and payload_data.get('reference_checked')==reference['checked']:
            state['shared']=reference['checked']
            temp=cache.with_suffix('.shared.tmp')
            temp.write_text(json.dumps(state),encoding='utf-8')
            temp.replace(cache)
        if config_data.get('daily_levels') and payload_data.get('base_health'):
            try:
                from base_relay import relay_bases
                relay_bases(config_path.parent,payload_data,site_fetch)
            except Exception:
                # A failed optional feed must not prevent a verified filter install.
                import logging
                logging.getLogger(__name__).warning('Base feed unavailable')
        payload_data['retired_bases']=removed
        # Older server snapshots and saved audio preferences can lag a patch.
        for old,new in patch_names.items():
            payload_data['overlay_text']=payload_data['overlay_text'].replace(old,new)
            for row in payload_data.get('required_rules',[]):
                if row[0]==old:row[0]=new
            for key,source in [('protected_bases',payload_data),('items',payload_data.get('premium') or {})]:
                if source.get(key):source[key]=[new if name==old else name for name in source[key]]
            settings_items=(payload_data.get('audio') or {}).get('items') or {}
            if old in settings_items:settings_items.setdefault(new,settings_items.pop(old))
        if config_data.get('local_audio'):
            from filter_audio import prepare_audio
            settings=payload_data.get('audio')
            if not settings and last_path.exists() and json.loads(last_path.read_text(encoding='utf8')).get('audio_revision'):
                raise ValueError('Missing audio settings')
            premium=payload_data.get('premium') or {}
            items=(settings or {}).get('items',{})
            payload_data['premium_only']=set(premium.get('items',[]))-set(items)
            if items:
                payload_data['audio_overrides']=prepare_audio(config_data['target_directory'],{'items':items},site_fetch)
        levels=config_data.get('daily_levels',[])
        if levels and payload_data.get('policy_version')==3 and not payload_data.get('starter') and payload_data.get('audit_version')!=1:
            raise ValueError('Missing filter audit manifest')
        if any(type(level) is not int or not 1<=level<=6 for level in levels):raise ValueError('Invalid filter level')
        overlays={level:level_overlay(payload_data,level) for level in levels}
        primary=payload_data
        if '# Atlas value bands v2' in payload_data['overlay_text']:
            primary={**payload_data,'overlay_text':overlays.get(1) or level_overlay(payload_data,1)}
        writes=[]
        reports=[]
        result=sync_filter(config_path,primary,selected=True,writes=writes,reports=reports)
        if config_data.get('local_audio') and settings:
            result['audio_revision']=settings['revision']
        for level in levels:
            level_path=config_path.parent/('level-'+str(level))/'filter-sync.json'
            level_result=sync_filter(level_path,{**payload_data,'overlay_text':overlays[level]},selected=True,writes=writes,reports=reports)
            if level_result['status'] not in ('current','installed'):raise ValueError('Variant unavailable')
        if reports:
            variants=reports[1:] if levels else reports
            if len(variants)!=(len(levels) or 1):raise ValueError('Incomplete filter audit')
            result.update(audit_checks=sum(row['checks'] for row in variants),audit_levels=len(variants),
                          audit_hidden=sum(row['hidden'] for row in variants),audit_alerts=sum(row['alerts'] for row in variants),
                          audit_skipped=max(row['skipped'] for row in variants),audit_pass='ok')
            report_path=config_path.with_name('filter-value-audit.json')
            details={'league':result['league'],'generated_at':result['generated_at'],'cloud':payload_data.get('cloud_audit'),'discovery':payload_data.get('discovery'),'base_health':payload_data.get('base_health'),
                     'levels':dict(zip(['primary']+list(map(str,levels)),reports))}
            data=json.dumps(details,indent=2,ensure_ascii=False).encode()
            prior=report_path.read_bytes() if report_path.exists() else None
            if data!=prior:writes.append((report_path,prior,data))
        commit_filter_batch(writes)
        report=config_path.parent/'filter-compatibility.json'
        if levels and report.exists():
            audit=json.loads(report.read_text())
            result['patch_status']=audit.get('status','')
            result['patch_checked']=str(int(audit.get('checked',0)*1000))
            result['patch_removed']=', '.join(audit.get('removed',[]))[:145]
        if not last_path.exists() or json.loads(last_path.read_text(encoding='utf-8'))!=result:
            temporary_path=last_path.with_suffix('.tmp')
            temporary_path.write_text(json.dumps(result),encoding='utf-8')
            temporary_path.replace(last_path)
        return {**result,'status':'starter' if result.get('starter') else result['status'],'checked_at':checked_at}
    except Exception as error:
        if not last_path.exists():last_path=config_path.with_name('filter-sync-state.json')
        last_data=json.loads(last_path.read_text(encoding='utf-8')) if last_path.exists() else {}
        reason='stale' if 'stale' in str(error) else 'pending' if getattr(error,'code',0)==409 else 'edited' if 'edited' in str(error) else 'invalid' if isinstance(error,ValueError) else 'connection'
        return {'league':config_data['league'],**last_data,'status':'failed','audit_pass':'blocked','reason':reason,'checked_at':checked_at}
