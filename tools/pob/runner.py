"""Outbound-only PoB worker; credentials encrypted with Windows user DPAPI."""
import argparse
import ctypes
from ctypes import wintypes
import datetime
import hashlib
import getpass
import json
import msvcrt
from pathlib import Path
import sys
import threading
import time
import urllib.request
import urllib.error
from analyze import analyze_build, get_pob_path
from catalog_validation import catalog_evidence
from brain_link import audit_build, run_player_tool
from season_agent import run_season_agent
from filter_sync import sync_from_site
from build_planner import install_guide

workspace_path=Path(__file__).resolve().parents[2]
runner_path=workspace_path/'.local-pob'/'runner'
site_origin='https://atlas.example.invalid'

class DataBlob(ctypes.Structure):
    _fields_=[('size',wintypes.DWORD),('data',ctypes.POINTER(ctypes.c_byte))]

def protect_data(raw_bytes,decrypt=False):
    byte_buffer=ctypes.create_string_buffer(raw_bytes)
    input_blob=DataBlob(len(raw_bytes),ctypes.cast(byte_buffer,ctypes.POINTER(ctypes.c_byte)))
    output_blob=DataBlob()
    crypt_api=ctypes.windll.crypt32
    ctypes.windll.kernel32.LocalFree.argtypes=[ctypes.c_void_p]
    ctypes.windll.kernel32.LocalFree.restype=ctypes.c_void_p
    crypt_function=crypt_api.CryptUnprotectData if decrypt else crypt_api.CryptProtectData
    if not crypt_function(ctypes.byref(input_blob),None,None,None,None,1,ctypes.byref(output_blob)):
        raise ctypes.WinError()
    try:
        return ctypes.string_at(output_blob.data,output_blob.size)
    finally:
        ctypes.windll.kernel32.LocalFree(output_blob.data)

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*request_args,**request_kwargs):
        raise RuntimeError('Private site authentication requires renewal')

def site_request(config_data,route_name,payload):
    request_data=urllib.request.Request(site_origin+'/api/pob/runner/'+route_name,data=json.dumps(payload,ensure_ascii=False).encode(),headers={'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+config_data['site_token'],'X-Pob-Runner-Key':config_data['runner_secret']},method='POST')
    with urllib.request.build_opener(NoRedirect).open(request_data,timeout=30) as response:
        return json.load(response)

def log_status(message_text):
    log_path=runner_path/'status.log'
    if log_path.exists() and log_path.stat().st_size>200000:
        log_path.write_text('',encoding='utf-8')
    with log_path.open('a',encoding='utf-8') as log_file:
        log_file.write(datetime.datetime.now(datetime.timezone.utc).isoformat()+' '+message_text+'\n')

def latest_save():
    from build_planner import planner_directory
    directory=planner_directory().parents[2]/'Path of Building (PoE2)'/'Builds'
    files=[f for f in directory.rglob('*.xml') if f.is_file() and not f.is_symlink() and f.resolve().is_relative_to(directory.resolve())]
    if not files:raise ValueError('没有找到 PoB 2 存档，请先保存 XML 或导入分享码')
    return max(files,key=lambda f:f.stat().st_mtime_ns)


def prepare_inputs(config_data,job_data):
    if job_data['preset']=='latest_save':
        from analyze import decode_build
        source_file=latest_save()
        saved_at=datetime.datetime.fromtimestamp(source_file.stat().st_mtime).strftime('%Y-%m-%d %H:%M')
        source_code=source_file.read_text(encoding='utf-8-sig')
        _,root_node=decode_build(source_code)
        build_node=root_node.find('Build')
        return source_code,source_file.name+' · Lv.'+build_node.get('level','?')+' '+build_node.get('ascendClassName','')+' · 保存于 '+saved_at,[]
    if job_data['preset']=='character_import':
        from analyze import decode_build
        source_code=job_data['build_code']
        _,root_node=decode_build(source_code)
        build_node=root_node.find('Build')
        return source_code,('Lv.'+build_node.get('level','?')+' '+(build_node.get('ascendClassName') or build_node.get('className','')) )[:100],[]
    if job_data['preset']=='catalog_verify':
        if job_data.get('catalog_id') not in ['arc_totems','ice_shot','ed_lich','bear','djinn','tactician'] or job_data.get('stage') not in ['leveling','starter','transition','endgame']:
            raise ValueError('Unknown catalog variant')
        if job_data.get('catalog_source')=='ky_leveling_v1':
            if job_data['catalog_id']!='arc_totems' or job_data['stage']!='leveling':raise ValueError('Registered source stage mismatch')
            source_code=(workspace_path/'.local-pob/catalog-sources/ky-leveling.txt').read_text(encoding='utf-8')
            if hashlib.sha256(source_code.encode()).hexdigest()!='30cdbc3e39b565798fcbdafad92878a7ff812f3a7d1f1f9fb2b9182dd3da7cb9':raise ValueError('Registered source fingerprint changed')
        else:source_code=job_data['build_code']
        return source_code,job_data['catalog_id']+' / '+job_data['stage'],[]
    if job_data['preset'] not in ['current_peer','reference_only','listing_compare']:
        raise ValueError('Unsupported preset')
    if job_data['league']!=config_data['league']:
        if job_data['preset']=='listing_compare':
            raise ValueError('挂单试算需要同赛季角色，已登记赛季为 '+config_data['league'])
        source_key='reference_build' if job_data['preset']=='reference_only' else 'current_build'
        if not config_data.get(source_key):raise ValueError('没有找到 PoB 登记存档')
        return Path(config_data[source_key]).read_text(encoding='utf-8-sig'),'历史存档 · '+config_data['league']+' · '+Path(config_data[source_key]).name,[]
    current_code=Path(config_data['current_build']).read_text(encoding='utf-8')
    reference_code=Path(config_data['reference_build']).read_text(encoding='utf-8')
    if job_data['preset'] in ['current_peer','listing_compare']:
        return current_code,'我的角色 · 自动分析',[{'name':config_data['reference_name'],'source_url':config_data['reference_url'],'code':reference_code}]
    return reference_code,config_data['reference_name']+' · 自动分析',[]

def engine_identity():
    engine_path=Path(get_pob_path())
    manifest_path=engine_path/'manifest.xml'
    manifest_bytes=manifest_path.read_bytes() if manifest_path.exists() else b''
    source_bytes=b''.join(file_path.read_bytes() for file_path in sorted(Path(__file__).parent.glob('*.py')))+ (Path(__file__).parent/'calculate.lua').read_bytes()+(Path(__file__).parent/'import_character.lua').read_bytes()
    source_bytes+=b''.join(path.read_bytes() for path in sorted(Path(__file__).parent.glob('*.lua')))
    tree_snapshot=workspace_path/'public/passive-tree-1_0.json'
    if tree_snapshot.exists():source_bytes+=tree_snapshot.read_bytes()
    audit_manifest=workspace_path/'.local-pob/integrations/brain-cache/pob2/manifest.json'
    source_bytes+=audit_manifest.read_bytes() if audit_manifest.exists() else b'brain-unavailable'
    return hashlib.sha256(manifest_bytes+source_bytes).hexdigest()

def add_decisions(config_data,report_data):
    from urllib.parse import urlencode
    from analyze import evaluate_upgrade
    from decision_market import load_quotes,decide
    trials=report_data['growth_plan'].pop('trial_data',{})
    def fetch_book(league,category):
        url=site_origin+'/api/market?'+urlencode({'league':league,'type':category})
        request=urllib.request.Request(url,headers={'OAI-Sites-Authorization':'Bearer '+config_data['site_token']})
        with urllib.request.build_opener(NoRedirect).open(request,timeout=12) as response:
            return json.load(response)
    quotes,errors=load_quotes(report_data['league'],fetch_book)
    report_data['decisions']=decide(report_data,trials,quotes,errors,evaluate_upgrade)

def calculate_job(config_data,job_data):
    if job_data['preset']=='unique_lab':
        from item_lab import simulate_item
        return simulate_item(job_data),False
    if job_data['preset']=='season_meta':
        market_context=[]
        for category_name in ['Currency','Runes','UniqueJewels']:
            try:
                from urllib.parse import urlencode
                request_url=site_origin+'/api/market?'+urlencode({'league':job_data['league'],'type':category_name})
                request_data=urllib.request.Request(request_url,headers={'OAI-Sites-Authorization':'Bearer '+config_data['site_token']})
                with urllib.request.build_opener(NoRedirect).open(request_data,timeout=25) as response_data:
                    payload_data=json.load(response_data)
                market_data=payload_data['data']
                metric_name='listingCount' if category_name.startswith('Unique') else 'volumePrimaryValue'
                metadata_rows={row_data.get('id'):row_data.get('name') for row_data in market_data.get('items',market_data.get('core',{}).get('items',[]))}
                market_rows=sorted(market_data.get('lines',[]),key=lambda row_data:row_data.get(metric_name) or 0,reverse=True)[:8]
                market_context.append({'category':category_name,'league':job_data['league'],'fetched_at':payload_data.get('fetchedAt'),'primary_currency':market_data.get('core',{}).get('primary'),'metric':metric_name,'rows':[{**{field_name:row_data.get(field_name) for field_name in ['id','itemId','name','variant','corrupted','primaryValue',metric_name]},'metadata_name':metadata_rows.get(row_data.get('id'))} for row_data in market_rows]})
            except Exception:
                market_context.append({'category':category_name,'status':'unavailable'})
        return run_season_agent(job_data['league'],market_context),False
    if job_data['preset'].startswith('brain_'):
        task_name=job_data['preset'][6:]
        if task_name not in ['regex','filter','sleeper','farming','craft']:
            raise ValueError('Unknown player tool')
        build_code=''
        if task_name in ['regex','filter','farming']:
            if job_data['league']!=config_data['league']:
                raise ValueError('Local build league does not match the selected league')
            build_code=Path(config_data['current_build']).read_text(encoding='utf-8')
        result_data=run_player_tool(task_name,job_data.get('tool_options',{}),job_data['league'],build_code)
        if result_data['status']!='completed':
            raise ValueError('Player workflow failed: '+str(result_data.get('error_type',result_data['status'])))
        report_data={'schema_version':1,'report_type':'brain_tool_result','task':task_name,
                     'league':job_data['league'],'generated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(),
                     'build_hash':hashlib.sha256(build_code.encode()).hexdigest() if build_code else None,
                     'tool_options':job_data.get('tool_options',{}),**result_data}
        if len(json.dumps(report_data,ensure_ascii=False).encode())>145000:
            raise ValueError('Player workflow result too large')
        return report_data,False
    if job_data['preset']=='live_character':
        from character_sync import fetch_character
        from live_profile import prepare_live
        character_data=fetch_character(job_data['league'])
        synced_at=datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        build_code,selection=prepare_live(character_data,job_data.get('live_options') or {})
        build_name=f"{character_data['name']} · Lv.{character_data['level']} {character_data['class']} · 同步于 {synced_at}"
        references=[]
    else:
        build_code,build_name,references=prepare_inputs(config_data,job_data)
    historical=job_data['preset'] in ('current_peer','reference_only') and config_data.get('league',job_data['league'])!=job_data['league']
    offline_mode=historical or job_data['preset'] in ('latest_save','character_import','live_character')
    cache_key=hashlib.sha256(json.dumps([job_data['preset'],build_name,build_code,references,job_data['budget'],job_data['league'],job_data.get('candidates',[]),job_data.get('include_bundle',False),[job_data.get(key_name) for key_name in ['catalog_id','stage','catalog_source','source_url','gear_quotes','quoted_at']],engine_identity()],sort_keys=True).encode()).hexdigest()
    cache_path=runner_path/(cache_key+'.json')
    if job_data['preset']!='live_character' and cache_path.exists() and 0<=time.time()-cache_path.stat().st_mtime<6*3600:
        return json.loads(cache_path.read_text(encoding='utf-8')),True
    report_data=analyze_build(build_code,build_name,job_data['league'],job_data['budget'],auto_market=False,references=references,include_reference_candidates=not offline_mode and job_data['preset']!='listing_compare',character_only=offline_mode,manual_candidates=job_data.get('candidates',[]),include_bundle=job_data.get('include_bundle',False),decision_trials=job_data['preset']=='live_character')
    report_data['analysis_mode']=job_data['preset']
    if offline_mode:
        report_data['source_notice']='历史角色与所选赛季不同，已跳过跨季对比。' if historical else '按保存的角色快照试算，未验证角色所属赛季。'
        report_data['source_notice']+=' 当前赛季仅用于报告归档，不生成购买推荐。'
    if job_data['preset']=='live_character':
        report_data['source_notice']=f"PoB 官方角色导入 · {len(character_data['equipment'])} 件装备 · {len(character_data['passives']['hashes'])} 个基础天赋节点。独立试算，未核实战斗条件和市场报价。"
        from character_sync import annotate_live
        annotate_live(report_data,character_data,build_code,selection)
        try:
            add_decisions(config_data,report_data)
        except Exception as error:
            report_data['growth_plan'].pop('trial_data',None)
            report_data['decisions']={'blocked':'升级试算未完成，已保留基础报告。'}
            log_status('decision failed: '+type(error).__name__)
        try:
            from boss import compare
            boss_result=compare(build_code,report_data)
            if boss_result:
                report_data['boss_rotation']=boss_result
        except Exception as error:
            report_data['boss_rotation']={'blocked':'首领循环复算失败，未生成持续伤害建议。'}
            log_status('boss rotation failed: '+type(error).__name__)
        if report_data.get('boss_rotation',{}).get('current'):
            try:
                from jewel_paths import analyze_passives
                report_data['passive_trials']=analyze_passives(build_code,report_data)
            except Exception as error:
                log_status('passive trials failed: '+type(error).__name__)
                report_data['warnings'].append('珠宝和加点复算失败，仅保留基础分析。')
        if job_data.get('craft_trials') and report_data.get('boss_rotation',{}).get('current'):
            try:
                from craft_trials import simulate_crafts
                report_data['craft_trials']=simulate_crafts(build_code,report_data,job_data.get('craft_batch'))
                if job_data.get('batch_key'):
                    report_data['craft_trials']['batch_key']=job_data['batch_key']
            except Exception as error:
                report_data['craft_trials']={'blocked':'做装副本复算未通过，请核对角色、技能与武器组。'}
                log_status('craft trial failed: '+type(error).__name__)
    try:
        from brain_link import rank_trials
        rank_trials(report_data)
    except Exception:report_data['warnings'].append('装备评分失败，保留 PoB 原始对照结果。')
    try:report_data['brain_audit']=audit_build(build_code)
    except Exception:report_data.setdefault('warnings',[]).append('附加检查未完成，已保留 PoB 计算结果。')
    if job_data['preset']=='catalog_verify':
        report_data['catalog_evidence']=catalog_evidence(report_data,job_data,build_code)
    if job_data['preset']=='listing_compare':
        report_data['warnings'].append('价格由你录入，未自动确认挂单仍在售；排名仅比较本次提交的候选，单件收益不能相加。')
    # Both payload and record stay within the server's limits; preserve explicit truncation.
    was_trimmed=False
    while len(json.dumps(report_data,ensure_ascii=False).encode())>140000 and report_data['candidates']:
        report_data['candidates'].pop()
        was_trimmed=True
    if len(json.dumps(report_data,ensure_ascii=False).encode())>140000 and report_data.get('passive_trials'):
        report_data['passive_trials']['profiles']=report_data['passive_trials']['profiles'][:1]
    if was_trimmed:report_data['warnings'].append('自动回传报告过大，已缩减候选列表；完整构筑仍在本机。')
    if len(json.dumps(report_data,ensure_ascii=False).encode())>145000:raise ValueError('Report too large')
    cache_path.write_text(json.dumps(report_data,ensure_ascii=False),encoding='utf-8')
    return report_data,False

def run_worker(config_data,once=False):
    stop_event=threading.Event()
    worker_state={'busy':False}
    engine_version=engine_identity()[:12]
    def send_heartbeat():
        from companion import snapshot,execute
        from filter_guard import guard_tick
        next_filter_check=0
        def sync_filter():
            nonlocal next_filter_check
            state=sync_from_site(runner_path/'filter-sync.json',lambda route_name,payload_data:site_request(config_data,route_name,payload_data))
            worker_state['filter_sync']=state
            next_filter_check=time.monotonic()+60
            return state
        while not stop_event.is_set():
            try:
                try:
                    guard_state,retry=guard_tick(runner_path)
                    if retry:next_filter_check=0
                except Exception as error:
                    guard_state={'guard_status':'error'}
                    log_status('filter guard failed: '+type(error).__name__)
                def report():
                    return site_request(config_data,'heartbeat',{'busy':worker_state['busy'],'engine_version':engine_version,'filter_sync':{**(worker_state.get('filter_sync') or {'status':'not_configured'}),**guard_state},'companion':snapshot()})
                command=report().get('command')
                if command:
                    execute(command,sync_filter)
                    report()
            except Exception as error:log_status('heartbeat failed: '+type(error).__name__)
            if time.monotonic()>=next_filter_check:
                try:
                    sync_state=sync_filter()
                    worker_state['filter_sync']=sync_state
                    if sync_state.get('status')=='installed':log_status('filter synced '+sync_state['filename'])
                except Exception as error:log_status('filter sync failed: '+type(error).__name__+' '+str(error)[:150])
                next_filter_check=time.monotonic()+60
            stop_event.wait(20)
    heartbeat_thread=threading.Thread(target=send_heartbeat,daemon=True)
    heartbeat_thread.start()
    def refresh_craft_weights():
        sys.path.append(str(workspace_path/'atlas'))
        from export_craft_weights import export
        stamp = runner_path/'craft-weights-ok.txt'
        while not stop_event.is_set():
            try:
                if stamp.is_file():
                    remaining = 86400 - (time.time()-stamp.stat().st_mtime)
                    if 0 < remaining <= 86400:
                        stop_event.wait(remaining)
                        continue
                packet = export(None,write=False)
                if not site_request(config_data,'craft-weights',packet).get('ok'):
                    raise ValueError('Rejected weight update')
                stamp.write_text(packet['coe_sha256'],encoding='ascii')
                log_status('craft weights updated '+packet['patch'])
            except Exception as error:
                log_status('craft weights retained: '+type(error).__name__)
                try:
                    site_request(config_data,'craft-weights',{'failed':True})
                except Exception:
                    pass
                stop_event.wait(3600)
    threading.Thread(target=refresh_craft_weights,daemon=True).start()
    def refresh_public_bosses():
        from boss_reference import refresh_boss_sources
        while not stop_event.is_set():
            try:
                accepted=refresh_boss_sources(workspace_path,lambda name,data:site_request(config_data,name,data),stop_event)
                if accepted:log_status('public boss references '+str(accepted))
            except Exception as error:log_status('boss reference sync failed: '+type(error).__name__)
            stop_event.wait(7200)
    threading.Thread(target=refresh_public_bosses,daemon=True).start()
    def refresh_season_trials():
        from season_trials import refresh_trials
        while not stop_event.is_set():
            delay=300
            try:
                if not worker_state['busy']:
                    saved=refresh_trials(site_origin,config_data['site_token'],
                        lambda packet:site_request(config_data,'season-trials',packet),
                        runner_path/'season-trials',engine_version,
                        lambda:worker_state['busy'] or stop_event.is_set())
                    if saved is not None:
                        log_status('season trials saved '+str(saved))
                        delay=3600-int(time.time())%3600+90
            except Exception as error:log_status('season trials retry '+type(error).__name__)
            stop_event.wait(delay)
    if not once:threading.Thread(target=refresh_season_trials,daemon=True).start()
    def refresh_item_database():
        from item_database import refresh_database
        while not stop_event.is_set():
            try:
                count=refresh_database(workspace_path/'.local-pob/codex-db',
                    lambda packet:site_request(config_data,'database',packet),stop_event)
                if count!='cached':log_status('item database published '+str(count))
                from overlay_effects import refresh_book
                refresh_book(workspace_path/'.local-pob/codex-db')
            except Exception as error:log_status('item database retry '+type(error).__name__)
            # Translation joins also run when the remote database publication fails.
            try:
                from overlay_labels import refresh_labels
                refresh_labels(workspace_path/'.local-pob/codex-db',stop_event)
            except Exception as error:log_status('item labels retry '+type(error).__name__)
            stop_event.wait(3600)
    if not once:threading.Thread(target=refresh_item_database,daemon=True).start()
    def refresh_unique_market():
        from unique_market import refresh_market
        while not stop_event.is_set():
            try:refresh_market(workspace_path/'.local-pob/codex-db',stop_event)
            except Exception as error:log_status('unique market retry '+type(error).__name__)
            stop_event.wait(3600)
    if not once:threading.Thread(target=refresh_unique_market,daemon=True).start()
    outbox_path=runner_path/'outbox.json'
    try:
        while True:
            try:
                if outbox_path.exists():
                    pending_data=json.loads(outbox_path.read_text(encoding='utf-8'))
                    try:site_request(config_data,'finish',pending_data)
                    except urllib.error.HTTPError as error:
                        if error.code==409:
                            outbox_path.rename(runner_path/('expired-'+str(int(time.time()))+'.json'))
                            log_status('result lease expired; server may retry job')
                        else:raise
                    else:
                        outbox_path.unlink()
                        log_status('report delivered')
                if (workspace_path/'.local-pob/meta-agent/verification.lock').exists():
                    if once:return
                    time.sleep(15)
                    continue
                job_data=site_request(config_data,'claim',{})['job']
                if job_data:
                    worker_state['busy']=True
                    log_status('job started '+job_data['job_id'])
                    finished_data={job_key:job_data[job_key] for job_key in ['owner','record_id','job_id','lease_token']}
                    try:
                        if job_data['preset']=='game_guide':
                            finished_data['installed_file']=install_guide(job_data['build_code'])
                        else:
                            report_data,cache_hit=calculate_job(config_data,job_data)
                            finished_data.update(report=report_data,cache_hit=cache_hit)
                    except Exception as error:
                        finished_data['error']=(str(error)[:350] if job_data['preset']=='season_meta' and isinstance(error,ValueError) else '自动赛季分析未完成，请检查本机 Codex 登录与浏览器连接。') if job_data['preset']=='season_meta' else ('Brain 工具未完成：请核对本机角色赛季、输入的底材和词缀；网络数据源也可能暂不可用。' if job_data['preset'].startswith('brain_') else '本机模拟失败（'+type(error).__name__+'）：请核对构筑赛季、PoB 安装与配置。')
                        if isinstance(error,ValueError) and str(error).startswith(('换装','角色同步','挂单试算','没有找到 PoB','当前适配器','需要 PoB','BD 文件','分享码','预算','赛季不在','参考角色属于')):
                            finished_data['error']=str(error)[:250]
                        elif isinstance(error,FileNotFoundError):
                            finished_data['error']='未找到本机存档或 PoB 程序，请检查保存位置。'
                        elif isinstance(error,TimeoutError):
                            finished_data['error']='计算超时，请先单独试算最新存档。'
                        log_status('failure stage '+job_data['preset']+' '+type(error).__name__)
                        if job_data['preset']=='game_guide':
                            finished_data['error']='指引安装失败，请检查 .build 格式和游戏文档目录的写入权限。'
                        log_status('simulation failed '+type(error).__name__)
                    finally:worker_state['busy']=False
                    temporary_path=runner_path/'outbox.tmp'
                    temporary_path.write_text(json.dumps(finished_data,ensure_ascii=False),encoding='utf-8')
                    temporary_path.replace(outbox_path)
                    site_request(config_data,'finish',finished_data)
                    outbox_path.unlink()
                    log_status('job completed '+job_data['job_id'])
                if once:return
            except Exception as error:
                log_status('connection/task error: '+type(error).__name__)
                if once:raise
            time.sleep(15)
    finally:stop_event.set()

if __name__=='__main__':
    argument_parser=argparse.ArgumentParser()
    argument_parser.add_argument('--configure',action='store_true')
    argument_parser.add_argument('--once',action='store_true')
    arguments=argument_parser.parse_args()
    runner_path.mkdir(parents=True,exist_ok=True)
    config_path=runner_path/'credentials.dpapi'
    if arguments.configure:
        # Configuration arrives over hidden stdin, never in process arguments or logs.
        config_data=json.loads(getpass.getpass('Runner configuration (hidden): '))
        config_path.write_bytes(protect_data(json.dumps(config_data).encode()))
        print('Encrypted runner configuration saved',flush=True)
    else:
        lock_file=(runner_path/'runner.lock').open('a+b')
        lock_file.seek(0)
        try:msvcrt.locking(lock_file.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:sys.exit(0)
        try:run_worker(json.loads(protect_data(config_path.read_bytes(),True)),arguments.once)
        except Exception as error:
            log_status('runner stopped: '+type(error).__name__)
            sys.exit(1)
