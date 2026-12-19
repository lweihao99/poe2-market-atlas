"""Local Steam patch monitor. No game input, process access or online-cache writes."""
import csv
import datetime
import json
from pathlib import Path
import re
import subprocess
import time
import tempfile

from filter_sync import check_filter_patch, compatible_rules, exact_bases, file_hash, patch_names
from filter_audio import check_sounds

fallback_name='Atlas_Emergency.filter'
fallback_bytes=(b'#realm:poe2\r\n# Emergency visibility - no item names, never hides drops\r\n'
                b'Show\r\n    Rarity Unique\r\n    SetFontSize 45\r\n    PlayAlertSound 6 250\r\n'
                b'    DisableDropSound True\r\nShow\r\n')
selection=re.compile(rb'(?m)^item_filter=([^\r\n]*)')
load_line=re.compile(r'^(\d{4}/\d\d/\d\d \d\d:\d\d:\d\d) \d+ \w+ \[INFO Client \d+\] \[Item Filter\] Finished reloading (online|local) filter (.+?)\. Result: (true|false)\.(?: Hash: (\w+)\.)?')


def write_atomic(path,data):
    if path.is_symlink():raise ValueError('Unsafe destination')
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as handle:
        temp=Path(handle.name)
        handle.write(data)
    try:temp.replace(path)
    finally:temp.unlink(missing_ok=True)


def save_state(path,value):
    raw=json.dumps(value,ensure_ascii=False,sort_keys=True).encode()
    if not path.exists() or path.read_bytes()!=raw:write_atomic(path,raw)


def game_closed():
    # A missing or unreadable process list is not proof the game has exited.
    listing=subprocess.run(['tasklist.exe','/FO','CSV','/NH'],capture_output=True,timeout=8,
                           creationflags=subprocess.CREATE_NO_WINDOW,check=True)
    names=[row[0].lower() for row in csv.reader(listing.stdout.decode('latin1').splitlines()) if len(row)>=5]
    return 'explorer.exe' in names and not any(name.startswith('pathofexile') for name in names)


def installed_build(manifest):
    values=dict(re.findall(r'"([^"]+)"\s+"([^"]*)"',manifest.read_text(encoding='utf-8-sig')))
    if values.get('appid')!='2694490' or not values.get('buildid','').isdigit():raise ValueError('Steam manifest')
    if not int(values['StateFlags'])&4 or values.get('TargetBuildID','0') not in ('0',values['buildid']):return None
    return values['buildid'],int(values['LastUpdated'])


def load_events(path,state,name,online,since,expected_hash):
    if not path.is_file():return
    size=path.stat().st_size
    pos=state.get('offset',0)
    if pos>size:pos=0
    start=max(pos,size-4194304)
    if start==size:return
    with path.open('rb') as handle:
        handle.seek(start)
        raw=handle.read(size-start)
    complete=raw.rfind(b'\n')+1
    state['offset']=start+complete
    for line in raw[:complete].splitlines():
        if b'[Item Filter]' not in line:continue
        match=load_line.match(line.decode('utf-8',errors='replace'))
        if not match:continue
        stamp,kind,target,result,digest=match.groups()
        if (kind=='online')!=online or target not in (name,name.removesuffix('.filter')):continue
        when=datetime.datetime.strptime(stamp,'%Y/%m/%d %H:%M:%S').timestamp()
        if when<int(since):continue
        if result=='true' and online and expected_hash and digest!=expected_hash:continue
        state['event']=result
        state['event_at']=when


def emergency_switch(directory,folder,ini,original,active,is_closed):
    if not is_closed():return False
    if ini.is_symlink() or ini.read_bytes()!=original or len(selection.findall(original))!=1:return False
    target=folder/fallback_name
    if target.is_symlink():return False
    if target.exists() and target.read_bytes()!=fallback_bytes:return False
    if not target.exists():write_atomic(target,fallback_bytes)
    backup=directory/'filter-guard-backups'
    backup.mkdir(exist_ok=True)
    copy=backup/(file_hash(original)+'.ini')
    if not copy.exists():write_atomic(copy,original)
    if copy.read_bytes()!=original or not is_closed() or ini.read_bytes()!=original:return False
    if selection.search(original)[1].decode('utf8')!=active:return False
    write_atomic(ini,selection.sub(b'item_filter='+fallback_name.encode(),original,count=1))
    return True


def repair_rules(raw,folder,removed):
    text=raw.decode('utf-8-sig').replace('\r\n','\n')
    if '#realm:poe2' not in text or not re.search(r'(?m)^Show\b',text):raise ValueError('Missing PoE2 rules')
    for old,new in patch_names.items():text=text.replace('"'+old+'"','"'+new+'"')
    text=compatible_rules(text,removed)
    def sound(match):
        if (folder/match[2]).is_file():return match[0]
        return match[1]+'PlayAlertSound 6 250'
    text=re.sub(r'(?m)^([ \t]*)CustomAlertSound "([^"]+)" \d+$',sound,text)
    if not re.search(r'(?m)^Show\b',text) or exact_bases(text).intersection(removed):raise ValueError('Invalid bases')
    check_sounds(text,folder)
    return text.replace('\n','\r\n').encode('utf-8')


def audit_installed(directory,folder,removed):
    results={}
    for home in [directory]+[directory/f'level-{level}' for level in range(1,7)]:
        path=home/'filter-sync-state.json'
        if not path.is_file():continue
        record=json.loads(path.read_bytes())
        name=record.get('filename','')
        if not re.fullmatch(r'Atlas_Auto_[A-Za-z0-9_-]+\.filter',name):continue
        target=folder/name
        if target.is_symlink():continue
        if not target.is_file():
            results[name]='missing'
            continue
        raw=target.read_bytes()
        if file_hash(raw)!=record.get('installed_hash'):
            results[name]='edited'
            continue
        try:fixed=repair_rules(raw,folder,removed)
        except ValueError:
            results[name]='invalid'
            continue
        if fixed!=raw:
            backup=home/'filter-backups'
            backup.mkdir(exist_ok=True)
            write_atomic(backup/(file_hash(raw)+'.filter'),raw)
            if target.read_bytes()!=raw:continue
            write_atomic(target,fixed)
            record.update(installed_hash=file_hash(fixed),installed_at=datetime.datetime.now(datetime.timezone.utc).isoformat())
            save_state(path,record)
            results[name]='repaired'
        else:results[name]='ok'
    return results


def guard_tick(directory,now=None,is_closed=game_closed):
    now=time.time() if now is None else now
    settings=directory/'filter-guard.json'
    if not settings.is_file():return {},False
    config=json.loads(settings.read_bytes())
    profile=json.loads((directory/'filter-sync.json').read_bytes())
    if not config.get('enabled') or not profile.get('enabled'):return {},False
    folder=Path(profile['target_directory'])
    manifest=Path(config['manifest'])
    version=installed_build(manifest)
    if not version:return {'guard_status':'updating'},False
    build,since=version
    path=directory/'filter-guard-state.json'
    state=json.loads(path.read_bytes()) if path.exists() else {}
    new_build=state.get('build')!=build
    if new_build:state={'build':build}
    ini=folder/'poe2_production_Config.ini'
    original=ini.read_bytes()
    matches=selection.findall(original)
    if len(matches)!=1:raise ValueError('Ambiguous filter selection')
    active=matches[0].decode('utf-8')
    online=bool(re.fullmatch(r'[A-Za-z0-9_-]{5,32}',active))
    local=bool(re.fullmatch(r'Atlas_(?:Auto_[A-Za-z0-9_-]+|Starter|Emergency)\.filter',active))
    target=folder/'OnlineFilters'/active if online else folder/active if local else None
    if state.get('active')!=active:
        for key in ('event','event_at','failed_since','offset','signature','last_repair'):state.pop(key,None)
        state['active']=active
    due=new_build or now>=state.get('audit_due',0)
    if due:
        removed=check_filter_patch(directory,force=new_build)
        state['audit']=audit_installed(directory,folder,set(removed))
        state.update(removed=removed,audit_due=now+3600,checked=now)
    reason=''
    exists=target is not None and target.is_file() and not target.is_symlink()
    signature=[target.stat().st_mtime_ns,target.stat().st_size] if exists else []
    if signature!=state.get('signature') or due:
        if signature!=state.get('signature'):
            state.pop('event',None)
            state.pop('event_at',None)
        state.update(signature=signature,invalid=False,expected_hash='')
        if exists:
            text=target.read_text(encoding='utf-8-sig',errors='replace')
            digest=re.search(r'(?m)^#hash:(\w+)',text)
            state['expected_hash']=digest[1] if digest else ''
            state['invalid']=bool(exact_bases(text).intersection(set(patch_names)|set(state['removed'])))
            if local and not re.search(r'(?m)^Show\b',text):state['invalid']=True
    if online or local:
        load_events(manifest.parent/'common'/'Path of Exile 2'/'logs'/'Client.txt',state,active,online,
                    max(since,int(target.stat().st_mtime) if exists and local else 0),state['expected_hash'])
    if active==fallback_name:status='fallback'
    elif not (online or local):status='external'
    else:
        if state.get('event')=='false':reason='load'
        elif local and not exists:reason='missing'
        elif state['invalid'] and (not online or state.get('event')!='true'):reason='base'
        elif local and state.get('audit',{}).get(active)=='invalid':reason='invalid'
        status='loaded' if state.get('event')=='true' else 'pending'
        if active in state.get('audit',{}) and state['audit'][active]=='repaired' and status=='pending':status='repaired'
    retry=False
    if reason:
        if 'failed_since' not in state:
            state['failed_since']=now
            state['audit_due']=0
            retry=True
        status='retry'
        if now-state['failed_since']>=90:
            status='queued'
            if is_closed():
                if emergency_switch(directory,folder,ini,original,active,is_closed):
                    state.update(previous=active,switched=now)
                    status='fallback'
                else:status='blocked'
    else:state.pop('failed_since',None)
    state.update(status=status,reason=reason)
    save_state(path,state)
    return {'guard_status':status,'guard_build':build,'guard_time':int(state['checked']*1000),
            'guard_reason':reason,'guard_count':sum(value in ('ok','repaired') for value in state['audit'].values())},new_build or retry
