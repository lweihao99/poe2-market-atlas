"""Use installed PoB in the background. Interactive renewal is a fallback."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid
from analyze import get_pob_path,decode_build

sync_dir=Path(__file__).resolve().parents[2]/'.local-pob'/'character-sync'
def _start_desktop(pob_path):
    """Launch an installed PoB for interactive renewal, never duplicate an open editor."""
    executable=pob_path/'Path of Building-PoE2.exe'
    if not executable.is_file():
        raise ValueError('没有找到 PoB 2 程序')
    existing=subprocess.run(['tasklist.exe','/FI','IMAGENAME eq '+executable.name,'/FO','CSV','/NH'],
        capture_output=True,timeout=8,creationflags=subprocess.CREATE_NO_WINDOW)
    if existing.returncode or executable.name.lower().encode() in existing.stdout.lower():
        return False
    subprocess.Popen([str(executable)],cwd=pob_path)
    return True


def _background_character(pob_path,timeout):
    with tempfile.TemporaryDirectory(dir=sync_dir) as work_dir:
        folder=Path(work_dir)
        result_file=folder/'result.json'
        try:
            process=subprocess.run([sys.executable,str(Path(__file__).with_name('engine.py')),str(pob_path),
                str(folder/'unused'),str(result_file),work_dir,'sync'],stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,timeout=timeout,creationflags=subprocess.CREATE_NO_WINDOW)
        except subprocess.TimeoutExpired as error:
            raise ValueError('角色同步超时，检查官网连接和 PoB 授权后重试。') from error
        if process.returncode or not result_file.exists():
            return {'error':'engine'}
        return json.loads(result_file.read_bytes())


def fetch_character(league,timeout=85):
    from analyze import check_version
    pob_path=Path(get_pob_path())
    check_version(pob_path)
    sync_dir.mkdir(exist_ok=True,parents=True)
    data=_background_character(pob_path,timeout)
    if data.get('error') in ('renew','login','engine'):
        installed='local function atlas_sync_tick' in (pob_path/'Modules'/'Build.lua').read_text(encoding='utf-8-sig')
        launched=_start_desktop(pob_path)
        if not installed:
            raise ValueError('角色同步需要在 PoB 2 登录或续期。请登录后重试，桌面同步扩展未加载。')
        data=_desktop_character(60 if launched else 22)
    return validate_character(data,league)


def _desktop_character(timeout):
    if (sync_dir/'request').exists():
        raise ValueError('角色同步正在进行，请稍后再试')
    request_id=uuid.uuid4().hex
    request_path=sync_dir/'request'
    response_path=sync_dir/(request_id+'.json')
    temp_path=sync_dir/(request_id+'.request')
    temp_path.write_text(request_id,encoding='ascii')
    temp_path.replace(request_path)
    deadline=time.monotonic()+timeout
    try:
        while not response_path.exists():
            if time.monotonic()>=deadline:
                raise ValueError('角色同步未收到桌面端响应，后台授权需要续期或 PoB 版本改变。请在 PoB 2 登录后重试。')
            time.sleep(.5)
        data=json.loads(response_path.read_bytes())
    finally:
        response_path.unlink(missing_ok=True)
        if request_path.exists() and request_path.read_text()==request_id:request_path.unlink(missing_ok=True)
    return data

def validate_character(data,league):
    if data.get('error'):
        reason={'login':'请在 PoB 2 导入页重新登录','rate':'请求过于频繁，请稍后重试','character':'账号下未找到 example_exile','download':'PoB 无法下载 example_exile，请检查网络及官方授权'}
        raise ValueError('角色同步失败，'+reason.get(data['error'],'请重试'))
    if data.get('name','').lower()!='example_exile' or data.get('league')!=league:
        raise ValueError('角色同步赛季不符，example_exile 属于 '+str(data.get('league','未知'))+'，请切换赛季')
    if not data.get('equipment') or not data.get('passives',{}).get('hashes') or not data.get('skills'):
        raise ValueError('角色同步数据不完整，缺少装备、技能或天赋')
    return data

def convert_character(data):
    with tempfile.TemporaryDirectory(dir=sync_dir) as work_dir:
        folder=Path(work_dir)
        input_path=folder/'input.json'
        output_path=folder/'snapshot.xml'
        input_path.write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
        result=subprocess.run([sys.executable,str(Path(__file__).with_name('engine.py')),str(get_pob_path()),str(input_path),str(output_path),work_dir,'character'],capture_output=True,timeout=180)
        if result.returncode or not output_path.exists():
            raise ValueError('角色同步导入 PoB 失败，请检查 PoB 版本')
        xml_text,root=decode_build(output_path.read_text(encoding='utf8'))
        if not root.findall('./Items/Item') or not root.findall('./Tree/Spec') or not root.findall('.//Skill'):
            raise ValueError('角色同步结果缺少装备、技能或天赋，已停止模拟')
        return xml_text

def annotate_live(report_data,data,xml_text,selection=None):
    from live_profile import audit_import,load_groups
    _,root=decode_build(xml_text)
    checks=audit_import(data,root,report_data)
    selection=selection or {}
    report_data['sync_check']={**checks,**selection}
    groups=load_groups(root)
    index=int(root.find('Build').get('mainSocketGroup') or 0)
    gem=groups[index-1].find('Gem') if 0<index<=len(groups) else None
    selected_name=gem.get('nameSpec') if gem is not None else '未知'
    report_data['source_notice']+=' 当前技能 '+str(selected_name)+'，武器组 '+str(report_data['weapon_set'])+'。'
    missing_items=checks['items']+checks['jewels']
    missing_skills=checks['skills']
    active=report_data['current_profile']['equipped']
    for slot,item in active.items():
        raw=report_data['equipped'].get(slot,{}).get('raw','')
        if not raw or (item.get('base') and item['base'] not in raw):
            missing_items.append(slot+' · 重算不一致')
    if checks['nodes'] or not checks['tree_verified']:
        missing_items.append('天赋树版本或节点不一致')
    if selection.get('unresolved') or (report_data['baseline'].get('CombinedDPS') or 0)<=0:
        missing_skills.append('无可用主技能伤害')
    if selection.get('weapon_set',report_data['weapon_set'])!=report_data['weapon_set']:
        missing_items.append('武器组不一致')
    skill_audit=report_data['growth_plan'].get('skill_audit',{})
    comparisons=[(skill_audit.get(field),report_data['baseline'].get(key)) for field,key in
                 [('main_dps','TotalDPS'),('main_combined','CombinedDPS'),('main_ehp','TotalEHP')]]
    consistent=all(a is not None and b is not None and abs(a-b)<=max(.01,abs(b)*.001) for a,b in comparisons)
    report_data['sync_check']['consistent']=consistent
    if not consistent:
        missing_skills.append('PoB 主面板与换装计算结果不一致')
    if missing_items or missing_skills:
        notice='PoB 未完整导入 '+', '.join(missing_items+missing_skills)+'。伤害不可用，防御仅供参考。'
        report_data['source_notice']+=notice
        report_data['warnings'].insert(0,notice)
        for key in ('CombinedDPS','TotalDPS','FullDPS'):report_data['baseline'][key]=None
        report_data['import_gaps']={'items':missing_items,'skills':missing_skills}
        report_data['saved_comparison'].pop('TotalDPS',None)
        plan=report_data['growth_plan']
        plan.pop('skill_audit',None)
        for row in plan.get('rolls',[]):
            row.update(damage_gain=None,balanced_gain=None,checks_passed=False)
            row.setdefault('blocked_reasons',[]).append('导入不完整')
        for candidate in report_data.get('candidates',[]):
            candidate.update(eligible=False,damage_gain=None,value_score=None)
            candidate.setdefault('blocked_reasons',[]).append('导入不完整')
        for row in plan['probes']+[path for group in plan['budgets'] for path in group['paths']]:
            row.update(damage_gain=None,balanced_gain=None,checks_passed=False)
            row.setdefault('blocked_reasons',[]).append('导入不完整')
    if report_data.get('import_gaps'):return
    priorities=[]
    for label,slot in [('戒指一','Ring 1'),('戒指二','Ring 2'),('腰带','Belt'),('头盔','Helmet'),('鞋','Boots')]:
        item=report_data['equipped'].get(slot)
        if not item:continue
        text=item['raw']
        missing_life='to maximum Life' not in text
        missing_resist=all(word not in text for word in ('Fire Resistance','Cold Resistance','Lightning Resistance','all Elemental Resistances'))
        if missing_life and missing_resist:
            priorities.append(label+' '+item['name']+' 缺少直接生命和元素抗性词缀，优先对比带生命和最低元素抗性的替代品，保留必要属性与回复。')
    if priorities:report_data['source_notice']+=' '+priorities[0]
