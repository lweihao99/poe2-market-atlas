import ctypes
import json
import msvcrt
import time
from pathlib import Path

state_dir=Path(__file__).resolve().parents[2]/'.local-pob'
settings_path=state_dir/'companion-settings.json'

def read_data(path):
    try:return json.loads(path.read_bytes())
    except (OSError,ValueError):return {}

def record_lookup(details,reason,league):
    path=state_dir/'unpriced.json'
    rows=read_data(path).get('rows',[])
    identity=dict(league=league,**details)
    same=lambda row:all(row.get(k)==v for k,v in identity.items())
    now=int(time.time())
    if reason=='matched':
        def older_base(row):
            return (row.get('rarity')=='中' and not row.get('base') and row.get('league')==league
                    and row.get('name')==details.get('name') and details.get('base','').startswith('iLv '))
        matches=[row for row in rows if (same(row) or older_base(row)) and not row.get('resolved')]
        if not matches:return
        for row in matches:row['resolved']=now
    else:
        previous=next((row for row in rows if same(row) and row['reason']==reason),None)
        if previous:rows.remove(previous)
        rows.insert(0,dict(**identity,reason=reason,count=(previous or {}).get('count',0)+1,last=now,resolved=0))
    temp=path.with_suffix('.tmp')
    temp.write_text(json.dumps({'rows':rows[:80]},ensure_ascii=False),encoding='utf8')
    temp.replace(path)

def overlay_active():
    try:
        with (state_dir/'overlay.lock').open('r+b') as handle:
            try:msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
            except OSError:return True
    except OSError:pass
    return False

def recheck_quotes(rows,quotes):
    from overlay_prices import clean,identify,prepare_index,uncut_title,nearby_base,base_rows,base_price,gem_rarities,gem_title
    if not quotes.get('rows') or not 0<=time.time()-quotes.get('time',0)<7200:return 0
    prepare_index(quotes)
    for row in rows:
        if row.get('resolved') or row.get('league')!=quotes.get('league'):continue
        name,base=row.get('name',''),row.get('base','')
        uncut=uncut_title(quotes,name,base)
        if uncut is not None:
            if uncut:
                result=identify(uncut,quotes,exact=True)
                if result:row['retry_price']=result[0]
                else:row['reference']='暂无该等级报价'
            else:row['reference']='请重新复制含宝石等级的物品'
            continue
        if row.get('rarity') in gem_rarities and name:
            title=gem_title(quotes,name)
            if title:
                row['canonical']=title
                result=identify(name,quotes,exact=True,gem_only=True)
                if result:row['retry_price']=result[0]
                elif title in quotes['_gems']['market']:row['reference']='血脉宝石行情已过期'
                elif title in quotes['_gems']['tagged']:
                    row['reference']='当前赛季暂无血脉宝石报价' if 'LineageSupportGems' in quotes.get('fetched',{}) else '血脉宝石行情尚未加载'
                else:row['reference']='行情未收录该辅助宝石'
        if row.get('rarity') in ('通貨','通货','currency','stackable currency') and name and not base:
            entries=quotes['rows'].get(clean(name),[])
            if len(entries)==1 and len(entries[0])>5 and not entries[0][1] and entries[0][5] in (
                    'Ritual','Abyss','Currency','Essences','Runes','Idols','Fragments','SoulCores',
                    'Breach','Delirium','Verisium','Forgemarks','Expedition'):
                result=identify(name,quotes,exact=True)
                if result:
                    row['retry_price']='单价 '+result[0]
                    row['canonical']=result[2]
        if row.get('rarity')=='unique' and name and base:
            result=identify(name,quotes,base,exact=True,corrupt=bool(row.get('corrupt')))
            if result:
                row['retry_price']=result[0]
                row['canonical']=result[2]
        if row.get('rarity') in ('normal','中') and clean(name.removeprefix('卓越 ')) in quotes.get('_base_choices',{}):
            row['reference']='中文底材重名，需英文名称才能区分'
        if row.get('rarity') in ('normal','中') and base.startswith('iLv ') and base[4:].isdigit() and not row.get('corrupt'):
            level=int(base[4:])
            available=base_rows(quotes,name)
            if available:
                result=base_price(available,level,quotes)
                if result:row['retry_price']=result[0]
                else:row['reference']=nearby_base(available,level,quotes)
    return quotes.get('_label_count',0)

def snapshot():
    data={'seconds':7,'font':11,'effects':'brief',**read_data(settings_path)}
    book=state_dir/'codex-db/overlay-effects.json'
    entries=read_data(book).get('entries',{})
    data['effect_count']=len(entries)
    data['roll_count']=sum(bool(entry.get('rolls')) for entry in entries.values())
    data['misses']=[row for row in read_data(state_dir/'unpriced.json').get('rows',[])
                    if row.get('reason')!='affixes' and not row.get('name','').lower().startswith('you cannot use this item.')][:80]
    kernel=ctypes.windll.kernel32
    kernel.OpenMutexW.restype=ctypes.c_void_p
    handle=kernel.OpenMutexW(0x100000,False,'Local\\AtlasCompanionTray')
    data['tray']=bool(handle)
    if handle:kernel.CloseHandle(ctypes.c_void_p(handle))
    data['overlay']=overlay_active()
    status=read_data(state_dir/'overlay-status.json')
    data['stage']=status.get('stage') if status.get('stage') in ('ocr_error','price_error') else 'armed' if status.get('hotkey') else status.get('stage','')
    quotes=read_data(state_dir/'overlay-quotes.json')
    from unique_market import market_reader
    from unique_rolls import attach_market
    market=market_reader(book.parent).index(quotes)
    data['signal_count']=0
    for entry in entries.values():
        signals=market.get((entry.get('name'),entry.get('base')))
        if not signals:continue
        rolls=[dict(rule,values=[0]) for rule in entry.get('rolls',[])]
        try:attach_market(rolls,signals)
        except (ValueError,TypeError,KeyError,IndexError):continue
        if any('market' in roll for roll in rolls):data['signal_count']+=1
    from overlay_prices import diamond_reference,reference_price,valid_reference
    try:data['label_count']=recheck_quotes(data['misses'],quotes)
    except (ValueError,TypeError,KeyError,IndexError):data['label_count']=0
    if quotes.get('_label_stamp'):
        from overlay_prices import label_coverage
        try:data.update(label_coverage(quotes))
        except (OSError,ValueError,TypeError,KeyError,IndexError):pass
    if '_gems' in quotes and -300<=time.time()-quotes.get('fetched',{}).get('LineageSupportGems',0)<7200:
        data['lineage_count']=len(quotes['_gems']['market'])
        data['lineage_localized']=quotes['_gems']['bilingual']
    data['reference_count']=sum(valid_reference(row,time.time()) for row in quotes.get('references',{}).values())
    for row in data['misses']:
        if row.get('resolved') or row.get('league')!=quotes.get('league'):continue
        if row.get('reason')=='missing' and row.get('rarity') in ('currency','通货','通貨','normal',''):
            reference=reference_price(row.get('name',''),quotes)
            if reference:row['reference']=reference[0]
        if row.get('name')=='Diamond' and row.get('corrupt') and not row.get('base'):
            row['reference']=diamond_reference(quotes) or ''
    data.update(league=quotes.get('league',''),coverage=quotes.get('coverage',0),expected=quotes.get('expected',0),retained=len(quotes.get('retained',[])),base_count=quotes.get('base_count',0),quote_time=quotes.get('time',0))
    try:
        folder=Path(read_data(state_dir/'runner/filter-sync.json')['target_directory'])
        lines=(folder/'poe2_production_Config.ini').read_text(encoding='utf-8-sig',errors='replace').splitlines()
        name=next(line.split('=',1)[1].strip() for line in lines if line.startswith('item_filter='))
        if name and Path(name).name==name and name.endswith('.filter'):
            data['filename']=name
            data['modified']=(folder/name).stat().st_mtime
    except (KeyError,OSError,StopIteration):pass
    return data

def execute(command,sync_filter):
    data=read_data(settings_path)
    if not command or command['id']==data.get('ack') or command['expires']<=time.time()*1000:return
    if command['action']=='settings' and command['seconds'] in (4,7,12) and command['font'] in (10,11,13,15):
        mode=command.get('effects',data.get('effects','brief'))
        if mode not in ('brief','full','off'):return
        data.update(seconds=command['seconds'],font=command['font'],effects=mode)
        result='浮窗设置已保存，下次扫描生效'
    elif command['action']=='sync':
        try:
            from overlay_prices import refresh_quotes
            quotes=refresh_quotes()
            result='行情已更新（%s 类）'%quotes['coverage']
        except Exception:result='行情更新失败'
        try:
            sync=sync_filter()
            result+=' · 过滤器'+{'installed':'已写入','current':'已是最新','starter':'开荒版','disabled':'已停用','not_configured':'未配置'}.get(sync['status'],'同步失败')
        except Exception:result+=' · 过滤器同步失败'
    else:return
    data.update(ack=command['id'],result=result,finished=time.time())
    temp=settings_path.with_suffix('.tmp')
    temp.write_text(json.dumps(data),encoding='utf8')
    temp.replace(settings_path)
