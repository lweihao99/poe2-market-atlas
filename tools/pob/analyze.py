"""Local PoB simulation and market screening. Never modifies original builds."""
import argparse
import base64
import datetime
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import xml.etree.ElementTree as element_tree
import zlib
from growth import build_growth_plan
from trade_search import reference_league,fetch_trade_stats,make_trade_search
from mechanisms import weapon_suffix,selected_child,build_profile,compare_peer,mechanism_gate,read_item,main_slots

script_path = Path(__file__).resolve().parent
workspace_path = script_path.parents[1]
market_types = ['UniqueWeapons','UniqueArmours','UniqueAccessories']
stat_keys = ['FullDPS','CombinedDPS','TotalDPS','TotalEHP','Life','EnergyShield','ManaUnreserved','Spirit','SpiritUnreserved','Armour','Evasion','FireResist','ColdResist','LightningResist','ChaosResist','PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken','Str','Dex','Int','ReqStr','ReqDex','ReqInt']

def utc_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def fetch_json(api_path, params=None):
    request_url = 'https://poe.ninja/poe2/api/economy/'+api_path
    if params:
        request_url += '?'+urllib.parse.urlencode(params)
    request_data = urllib.request.Request(request_url,headers={'Accept':'application/json','User-Agent':'PoE2-Market-Atlas/1.0'})
    with urllib.request.urlopen(request_data,timeout=25) as response:
        return json.load(response)

def decode_build(build_text):
    if len(build_text)>2_000_000:
        raise ValueError('BD 文件过大')
    build_text = build_text.strip()
    if not build_text.startswith('<'):
        compressed_data = base64.urlsafe_b64decode(build_text+'='*((-len(build_text))%4))
        inflate_data = zlib.decompressobj()
        xml_bytes = inflate_data.decompress(compressed_data,2_000_001)
        if len(xml_bytes)>2_000_000 or not inflate_data.eof:
            raise ValueError('分享码解压超过限制或不完整')
        build_text = xml_bytes.decode('utf-8')
    if '<!DOCTYPE' in build_text.upper() or '<!ENTITY' in build_text.upper():
        raise ValueError('不支持包含实体的 XML')
    root_node = element_tree.fromstring(build_text)
    if root_node.tag != 'PathOfBuilding2' or root_node.find('Build') is None:
        raise ValueError('需要 PoB 2 XML 或分享码')
    return build_text,root_node

def get_pob_path():
    import winreg
    for root_key in [winreg.HKEY_CURRENT_USER,winreg.HKEY_LOCAL_MACHINE]:
        try:
            with winreg.OpenKey(root_key,r'Software\Microsoft\Windows\CurrentVersion\Uninstall') as uninstall_key:
                for key_index in range(winreg.QueryInfoKey(uninstall_key)[0]):
                    with winreg.OpenKey(uninstall_key,winreg.EnumKey(uninstall_key,key_index)) as app_key:
                        try:
                            app_name = winreg.QueryValueEx(app_key,'DisplayName')[0]
                            if 'Path of Building' in app_name and 'PoE2' in app_name:
                                return Path(winreg.QueryValueEx(app_key,'InstallLocation')[0].strip('"'))
                        except OSError:
                            pass
        except OSError:
            pass
    raise ValueError('未找到本机 PoB 2，请用 --pob-path 指定安装目录')

def finite_number(value):
    return isinstance(value,(int,float)) and not isinstance(value,bool) and math.isfinite(value)

def percent_delta(before_value,after_value):
    if not finite_number(before_value) or not finite_number(after_value) or before_value<=0:
        return None
    return (after_value/before_value-1)*100

def config_warnings(stats_data):
    warning_list = []
    for attribute_name in ['Str','Dex','Int']:
        if stats_data.get('Req'+attribute_name,0)>stats_data.get(attribute_name,0):
            warning_list.append(attribute_name+' 不满足 PoB 计算的属性需求')
    for stat_name in ['SpiritUnreserved','ManaUnreserved']:
        if stats_data.get(stat_name,0)<0:
            warning_list.append(stat_name+' 为负数，需检查技能预留')
    for stat_name,stat_value in stats_data.items():
        if stat_name.endswith('Warning') and stat_value is True:
            warning_list.append('PoB 警告：'+stat_name)
    return warning_list

def evaluate_upgrade(baseline_data,next_data,price_divine):
    damage_stat = next((stat_name for stat_name in ['FullDPS','CombinedDPS','TotalDPS'] if baseline_data.get(stat_name,0)>0),None)
    damage_gain = percent_delta(baseline_data.get(damage_stat),next_data.get(damage_stat)) if damage_stat else None
    defence_gain = percent_delta(baseline_data.get('TotalEHP'),next_data.get('TotalEHP'))
    blocked_reasons = config_warnings(next_data)
    for stat_name in ['TotalEHP','Life','EnergyShield','PhysicalMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken','ChaosMaximumHitTaken']:
        stat_change = percent_delta(baseline_data.get(stat_name),next_data.get(stat_name))
        if stat_change is not None and stat_change < -5.00001:
            blocked_reasons.append(stat_name+' 下降超过 5%')
    for stat_name in ['FireResist','ColdResist','LightningResist','ChaosResist']:
        if stat_name in baseline_data and next_data.get(stat_name,-999)<baseline_data[stat_name]-0.01:
            blocked_reasons.append(stat_name+' 下降')
    if damage_gain is None or defence_gain is None:
        blocked_reasons.append('伤害或防御计算缺失')
    if damage_gain is not None and damage_gain < -5:
        blocked_reasons.append('伤害下降超过 5%')
    if not finite_number(price_divine) or price_divine<=0:
        blocked_reasons.append('无有效神圣石报价')
    benefit_score = (damage_gain or 0)*0.5+(defence_gain or 0)*0.5
    if benefit_score<=0:
        blocked_reasons.append('均衡收益不为正')
    value_score = benefit_score/price_divine if finite_number(price_divine) and price_divine>0 else None
    return {'damage_stat':damage_stat,'damage_gain':damage_gain,'defence_gain':defence_gain,'value_score':value_score,'blocked_reasons':blocked_reasons,'eligible':not blocked_reasons}

def get_market_candidates(league,budget_divine):
    candidate_list,warning_list = [],[]
    for market_type in market_types:
        try:
            market_data = fetch_json('stash/current/item/overview',{'league':league,'type':market_type})
            primary_unit = market_data.get('core',{}).get('primary')
            divine_rate = 1 if primary_unit=='divine' else market_data.get('core',{}).get('rates',{}).get('divine')
            if not finite_number(divine_rate) or divine_rate<=0:
                raise ValueError('缺少神圣石汇率，跳过该分类')
            for item_data in market_data['lines']:
                if item_data.get('corrupted') or item_data.get('variant') or item_data.get('listingCount',0)<5:
                    continue
                price_value = item_data.get('primaryValue')
                if not finite_number(price_value) or price_value<=0:
                    continue
                price_divine = price_value*divine_rate
                if price_divine>budget_divine:
                    continue
                candidate_list.append({'candidate_id':str(len(candidate_list)), 'name':item_data['name'],'base':item_data.get('baseType'),'price_divine':price_divine,'listing_count':item_data.get('listingCount'),'price_basis':'poe.ninja 分类参考价；PoB 默认词缀模板，不是具体挂单','source_type':'reference','source_url':'https://poe.ninja/poe2/economy','fetched_at':utc_now()})
        except Exception as error:
            warning_list.append(market_type+': '+str(error))
    return candidate_list,warning_list

def check_version(pob_path):
    version_node = element_tree.parse(pob_path/'manifest.xml').find('Version')
    engine_version = version_node.get('number')
    if engine_version not in ('0.23.1','0.24.0','0.25.0','0.26.0'):
        raise ValueError('当前适配器支持 PoB 2 0.23.1 / 0.24.0 / 0.25.0 / 0.26.0；检测到 '+engine_version)
    return engine_version

def analyze_build(build_text,name,league,budget_divine,pob_path=None,manual_candidates=None,auto_market=True,references=None,locked_slots=None,required_lines=None,include_reference_candidates=False,include_bundle=False,character_only=False,decision_trials=False):
    if not finite_number(budget_divine) or budget_divine<=0:
        raise ValueError('预算必须大于 0')
    xml_text,root_node = decode_build(build_text)
    pob_path = Path(pob_path or get_pob_path())
    if decision_trials and 'PathOfBuilding-PoE2/' not in (pob_path/'manifest.xml').read_text(encoding='utf-8'):
        raise ValueError('升级试算要求 Path of Building 2，请检查安装目录')
    tree_cache={}
    def profile_with_mechanisms(profile_root):
        base_profile=build_profile(profile_root)
        tree_version=base_profile['tree_version']
        if tree_version not in tree_cache:
            tree_path=pob_path/'TreeData'/str(tree_version)/'tree.json'
            tree_cache[tree_version]=json.loads(tree_path.read_text(encoding='utf-8')) if tree_path.is_file() else None
            if tree_cache[tree_version] is None and tree_version=='1_0':
                snapshot_path=Path(__file__).resolve().parents[2]/'public/passive-tree-1_0.json'
                lua_path=tree_path.with_suffix('.lua')
                if snapshot_path.is_file() and lua_path.is_file():
                    snapshot=json.loads(snapshot_path.read_bytes())
                    if snapshot['source_hash']==hashlib.sha256(lua_path.read_bytes()).hexdigest():
                        tree_cache[tree_version]={'nodes':{str(node['id']):dict(node,isKeystone=node['kind']=='keystone') for node in snapshot['nodes']}}
        return build_profile(profile_root,tree_cache[tree_version])
    current_profile=profile_with_mechanisms(root_node)
    reference_results=[]
    reference_candidates=[]
    gear_comparisons=[]
    evidence_map={}
    seen_hashes={hashlib.sha256(xml_text.strip().encode()).hexdigest()}
    if len(references or [])>10:raise ValueError('最多导入 10 份参考 BD')
    for reference_data in references or []:
        peer_league=reference_league(reference_data.get('source_url',''))
        if peer_league and peer_league!=league:
            raise ValueError('参考角色属于 '+peer_league+'，当前分析选择 '+league+'；请核对并选择正确赛季')
        reference_xml,reference_root=decode_build(reference_data['code'])
        reference_hash=hashlib.sha256(reference_xml.strip().encode()).hexdigest()
        reference_profile=profile_with_mechanisms(reference_root)
        match_result=compare_peer(current_profile,reference_profile)
        if reference_hash in seen_hashes:
            match_result['matched']=False
            match_result['reasons'].append('与当前 BD 或已导入参考重复，不计为独立玩家依据')
        seen_hashes.add(reference_hash)
        reference_info={'name':reference_data.get('name') or '用户提供的参考玩家','source_url':reference_data.get('source_url',''),'league':peer_league,'build_hash':reference_hash,'level':reference_profile['level'],**match_result}
        reference_results.append(reference_info)
        for slot_name,reference_item in reference_profile['equipped'].items():
            current_item=current_profile['equipped'].get(slot_name,{})
            is_locked=slot_name in set(current_profile['locked_slots'])|set(locked_slots or [])
            branch_change=slot_name.startswith('Weapon') and current_item.get('base','').split(' ')[-1]!=reference_item['base'].split(' ')[-1]
            gear_comparisons.append({'slot':slot_name,'reference_name':reference_info['name'],'current_name':current_item.get('name','空'),'reference_item':reference_item['name'],'reference_raw':reference_item['raw'],'current_raw':current_item.get('raw',''),'locked':is_locked,'branch_change':branch_change,'matched':match_result['matched']})
            if match_result['matched']:
                evidence_key=slot_name
                evidence_map.setdefault(evidence_key,[]).append(reference_info)
                if not is_locked and not branch_change:
                    reference_candidates.append({**reference_item,'slot':slot_name,'reference_evidence':[reference_info]})
    pob_path = Path(pob_path or get_pob_path())
    engine_version=check_version(pob_path)
    leagues_data = [] if character_only else fetch_json('leagues')
    if not character_only and league not in [row['id'] for row in leagues_data]:
        raise ValueError('赛季不在当前行情源列表中')
    market_candidates,warning_list = get_market_candidates(league,budget_divine) if auto_market and reference_candidates else ([],[])
    price_map={(item_data['name'],item_data['base']):item_data for item_data in market_candidates}
    candidate_list=[]
    if auto_market or include_reference_candidates:
        used_items=set()
        for reference_item in reference_candidates:
            item_key=(reference_item['slot'],reference_item['raw'])
            if item_key in used_items:continue
            used_items.add(item_key)
            price_data=price_map.get((reference_item['name'],reference_item['base'])) if reference_item['rarity']=='UNIQUE' and not reference_item['corrupted'] else None
            candidate_list.append({**reference_item,'candidate_id':str(len(candidate_list)),'price_divine':price_data['price_divine'] if price_data else None,'source_type':'peer_reference','price_basis':'同流派玩家实际装备；'+('暗金分类参考价，非该词缀挂单价格' if price_data else '尚无匹配报价，需录入实际挂单价格'),'fetched_at':utc_now()})
    if not any(reference_data['matched'] for reference_data in reference_results):
        warning_list.append('尚无合格同流派参考：不生成全市场暗金推荐，手动候选只作待验证试算')
    for manual_item in manual_candidates or []:
        if not manual_item.get('raw') or len(manual_item['raw'])>30000:
            raise ValueError('候选装备需要完整游戏/交易站复制文本（不超过 30000 字符）')
        price_value = manual_item.get('price_divine')
        if not finite_number(price_value) or price_value<=0:
            raise ValueError('候选报价必须为正数，单位神圣石')
        if price_value<=budget_divine:
            candidate_list.append({**manual_item,'candidate_id':str(len(candidate_list)),'source_type':'listing_input','price_basis':'用户录入的装备词缀和报价；购买前核对挂单','fetched_at':utc_now()})
    bundle_xml=None
    bundle_members=[]
    if include_bundle:
        if len(manual_candidates or [])<2 or len({item_data.get('slot') for item_data in manual_candidates})!=len(manual_candidates) or any(item_data.get('slot') not in main_slots for item_data in manual_candidates) or sum(item_data['price_divine'] for item_data in manual_candidates)>budget_divine:
            raise ValueError('成套试算要求不同部位，且总价不超过预算')
        bundle_root=element_tree.fromstring(xml_text)
        items_node=bundle_root.find('Items')
        item_set=selected_child(items_node,'ItemSet','activeItemSet')
        if item_set is None:raise ValueError('当前构筑缺少活动装备组')
        next_item_id=max([int(item_node.get('id','0')) for item_node in items_node.findall('Item')]+[0])+1
        for item_data in candidate_list:
            if item_data['source_type']!='listing_input':continue
            slot_name=item_data['slot']+(weapon_suffix(item_set,items_node) if item_data['slot'].startswith('Weapon') else '')
            slot_node=next((slot_node for slot_node in item_set.findall('Slot') if slot_node.get('name')==slot_name),None)
            if slot_node is None:raise ValueError('当前构筑缺少指定槽位')
            item_node=element_tree.SubElement(items_node,'Item',{'id':str(next_item_id)})
            item_node.text=item_data['raw']
            slot_node.set('itemId',str(next_item_id))
            next_item_id+=1
            bundle_members.append(item_data)
        bundle_xml=element_tree.tostring(bundle_root,encoding='unicode')
    local_path = workspace_path/'.local-pob'
    local_path.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=local_path) as temp_path:
        temp_path = Path(temp_path)
        input_path,output_path = temp_path/'input.json',temp_path/'output.json'
        input_path.write_text(json.dumps({'xml':xml_text,'name':name,'candidates':candidate_list,'bundle_xml':bundle_xml,'bundle_members':bundle_members,'decision_trials':decision_trials},ensure_ascii=False),encoding='utf-8')
        engine_result = subprocess.run([sys.executable,str(script_path/'engine.py'),str(pob_path),str(input_path),str(output_path),str(temp_path)],capture_output=True,text=True,timeout=600,encoding='utf-8',errors='replace')
        if engine_result.returncode or not output_path.exists():
            raise RuntimeError('PoB 计算失败：'+(engine_result.stderr or engine_result.stdout)[-1800:])
        engine_data = json.loads(output_path.read_text(encoding='utf-8'))
        if 'missing node' in engine_result.stdout:
            warning_list.append('PoB 树数据初始化报告缺失节点；请在桌面 PoB 核对所选天赋和配置')
    baseline_data = engine_data['baseline']
    warning_list += config_warnings(baseline_data)
    if any(item_data.get('unsupported') for item_data in engine_data['equipped'].values()):
        warning_list.append('当前装备包含 PoB 未完整识别的词缀，结果仅供筛选，需在 PoB 中核对')
    try:
        trade_stats=fetch_trade_stats() if candidate_list else {'result':[]}
    except Exception:
        trade_stats={'result':[]}
        warning_list.append('官方交易词缀目录不可用；不生成未验证的装备搜索链接')
    candidate_map = {row['candidate_id']:row for row in candidate_list}
    if bundle_members:
        candidate_map['bundle']={'candidate_id':'bundle','name':'整组换装','slot':'组合','source_type':'bundle_input','price_divine':sum(item_data['price_divine'] for item_data in bundle_members),'price_basis':'各件录入报价之和；整组装备同时替换后重新计算','members':bundle_members}
    ranked_rows = []
    for simulated_item in engine_data['candidates']:
        market_item = candidate_map[simulated_item['candidate_id']]
        if market_item['source_type']=='bundle_input':
            simulated_item['name']='整组换装'
            simulated_item['slot']='组合'
        score_data = evaluate_upgrade(baseline_data,simulated_item['stats'],market_item['price_divine'])
        parsed_item=read_item(simulated_item['raw'])
        reference_evidence=evidence_map.get(simulated_item['slot'].removesuffix(' Swap'),[])
        if market_item['source_type']=='bundle_input':
            reference_evidence=[reference_data for reference_data in reference_results if reference_data['matched']]
            mechanism_reasons=[]
            for member_data in simulated_item['members']:
                mechanism_reasons+=mechanism_gate(current_profile,member_data,evidence_map.get(member_data['slot'],[]),locked_slots,required_lines)
            mechanism_reasons=list(dict.fromkeys(mechanism_reasons))
        else:
            mechanism_reasons=mechanism_gate(current_profile,simulated_item,reference_evidence,locked_slots,required_lines)
        score_data['blocked_reasons']+=mechanism_reasons
        score_data['eligible']=score_data['eligible'] and not mechanism_reasons
        score_data['reference_evidence']=reference_evidence
        score_data['mechanism_status']='preservation_checks_passed' if not mechanism_reasons else 'needs_review'
        if simulated_item.get('unsupported'):
            score_data['blocked_reasons'].append('候选装备包含 PoB 未完整识别的词缀')
            score_data['eligible']=False
        if simulated_item.get('level_requirement',0)>int(root_node.find('Build').get('level','1')):
            score_data['blocked_reasons'].append('不满足候选装备等级需求')
            score_data['eligible']=False
        trade_search=None if market_item['source_type']=='bundle_input' else make_trade_search({**parsed_item,'raw':simulated_item['raw']},trade_stats,league,budget_divine)
        ranked_rows.append({**market_item,**simulated_item,**score_data,'trade_search':trade_search,'stats':{stat_name:simulated_item['stats'].get(stat_name) for stat_name in stat_keys}})
    ranked_rows.sort(key=lambda row:(row['eligible'],row['blocked_reasons']==['无有效神圣石报价'],row['value_score'] if row['value_score'] is not None else ((row['damage_gain'] or 0)+(row['defence_gain'] or 0))/2),reverse=True)
    build_node = root_node.find('Build')
    saved_stats = {node.get('stat'):float(node.get('value')) for node in build_node.findall('PlayerStat') if node.get('value')}
    engine_data.get('growth',{}).get('skill_audit',{})['saved_dps']=saved_stats.get('TotalDPS')
    comparisons = {stat_name:percent_delta(saved_stats.get(stat_name),baseline_data.get(stat_name)) for stat_name in ['TotalDPS','TotalEHP','Life','EnergyShield']}
    if any(value is not None and abs(value)>1 for value in comparisons.values()):
        warning_list.append('本次重算与保存时的部分数值相差超过 1%；请检查 PoB 版本、技能组及配置')
    return {'schema_version':1,'mechanism_version':2,'growth_plan':build_growth_plan(engine_data,root_node,current_profile,evaluate_upgrade,stat_keys),'current_profile':current_profile,'references':reference_results,'gear_comparisons':gear_comparisons,'locked_slots':sorted(set(current_profile['locked_slots'])|set(locked_slots or [])),'report_type':'pob_upgrade_analysis','generated_at':utc_now(),'build_name':name,'build_hash':hashlib.sha256(xml_text.encode()).hexdigest(),'league':league,'budget_divine':budget_divine,'engine_version':engine_version,'weapon_set':engine_data.get('weapon_set',1),'class_name':build_node.get('ascendClassName'),'main_socket_group':build_node.get('mainSocketGroup'),'objective':'先核对同流派参考与机制保护，再比较均衡升级：伤害与 EHP 各占 50%；防御池/最大承伤不得下降超过 5%，抗性不得下降','warnings':warning_list,'baseline':{stat_name:baseline_data.get(stat_name) for stat_name in stat_keys},'saved_comparison':comparisons,'equipped':engine_data['equipped'],'candidate_count':len(candidate_list)+(1 if bundle_members else 0),'simulated_count':len(ranked_rows),'eligible_count':sum(row['eligible'] for row in ranked_rows),'candidates':ranked_rows[:40],'skipped':engine_data['errors'][:20],'coverage':'参考关系基于主技能、施放载体和关键天赋机制；装备、升华或辅助差异不直接等于不同 BD。当前暗金默认仅锁定单件试算，装备差异用于评估配套需求。触发阈值、转伤、资源循环和战斗条件仍需复核；无报价不推荐购买。'}

if __name__=='__main__':
    argument_parser = argparse.ArgumentParser()
    argument_parser.add_argument('--build',required=True)
    argument_parser.add_argument('--league',required=True)
    argument_parser.add_argument('--budget',type=float,default=20)
    argument_parser.add_argument('--pob-path')
    argument_parser.add_argument('--candidates')
    argument_parser.add_argument('--manual-only',action='store_true')
    argument_parser.add_argument('--output',required=True)
    argument_parser.add_argument('--references',help='参考 JSON 数组：name/code/source_url')
    argument_parser.add_argument('--locked-slots',default='',help='逗号分隔额外锁定槽位')
    argument_parser.add_argument('--required-lines',default='',help='必须保留的机制词缀，分号分隔')
    arguments = argument_parser.parse_args()
    build_path = Path(arguments.build)
    manual_candidates = json.loads(Path(arguments.candidates).read_text(encoding='utf-8')) if arguments.candidates else []
    report_data = analyze_build(build_path.read_text(encoding='utf-8'),build_path.stem,arguments.league,arguments.budget,arguments.pob_path,manual_candidates,not arguments.manual_only,json.loads(Path(arguments.references).read_text(encoding='utf-8')) if arguments.references else [],arguments.locked_slots.split(',') if arguments.locked_slots else [],arguments.required_lines.split(';') if arguments.required_lines else [])
    Path(arguments.output).write_text(json.dumps(report_data,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'output':arguments.output,'simulated':report_data['simulated_count'],'eligible':report_data['eligible_count'],'warnings':report_data['warnings']},ensure_ascii=False))
