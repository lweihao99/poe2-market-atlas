"""Private, read-only PoB2 equipment trials. Never send the character XML to the site."""
import datetime
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time

from analyze import check_version, decode_build, get_pob_path
from character_sync import fetch_character
from live_profile import audit_import, prepare_live

_snapshot = {}
_lab_errors = {
    'missing': '本机 PoB2 没有同名同底材的传奇模板，已停止试算。',
    'variants': '存在多个无法自动区分的版本，已停止试算。',
    'slot': '当前没有可单独替换的已穿戴部位。武器仅试算当前武器组同类武器，珠宝需要兼容插槽。',
    'control': '还原原装后面板不一致，已丢弃本次结果。',
}


def prepare_snapshot(league, version, fresh=False):
    key = (league, version)
    cached = _snapshot.get(key)
    if cached and not fresh and 0 <= time.time() - cached['synced'] < 300:
        return cached
    data = fetch_character(league)
    synced = time.time()
    code, selection = prepare_live(data, {})
    if not selection.get('skill'):
        raise ValueError('换装未找到可计算的主技能，请先检查角色同步。')
    audit = audit_import(data, decode_build(code)[1], {'current_profile': {'mechanisms_available': True}})
    if any(audit[field] for field in ('skills', 'items', 'nodes', 'jewels')):
        raise ValueError('换装前核对发现导入不完整，请检查角色同步结果。')
    snap = dict(xml=code, synced=synced, character=data['name'], level=data['level'],
                skill=selection['skill'], weapon_set=selection['weapon_set'], version=version,
                spirit_confirmed=selection.get('spirit_confirmed', 0), tree_verified=audit['tree_verified'])
    _snapshot.clear()
    _snapshot[key] = snap
    return snap


def check_trial(trial, result, profile):
    if trial.get('error'):
        return
    before, after = result['before'], trial['after']
    conflicts, warnings = [], []
    if trial.get('invalid') or trial.get('lost'):
        conflicts.append('无法单独穿戴，其他部位会失效 ' + '、'.join(trial.get('lost', [])))
    if after.get('skill') != before['skill'] or (after.get('CombinedDPS') or 0) <= 0:
        conflicts.append('原主技能已失效或无法计算伤害')
    if result.get('level', 0) > profile['level']:
        conflicts.append('等级不足，需达到 ' + str(result['level']) + ' 级')
    for stat, label in [('Str', '力量'), ('Dex', '敏捷'), ('Int', '智慧')]:
        need = after.get('Req' + stat, 0)
        if need > after.get(stat, 0):
            conflicts.append(f"{label}缺 {need - after.get(stat, 0):g} 点（需 {need:g}）")
    for stat, label in [('SpiritUnreserved', '精魂'), ('ManaUnreserved', '魔力')]:
        if after.get(stat, 0) < 0:
            conflicts.append(f"{label}不足，还需 {-after[stat]:g} 点")
    if after.get('ManaCost', 0) > after.get('ManaUnreserved', 0):
        conflicts.append('剩余魔力无法施放主技能')
    for stat, label in [('Fire', '火'), ('Cold', '冰'), ('Lightning', '电'), ('Chaos', '混沌')]:
        key = stat + 'Resist'
        if after.get(key, 0) < before.get(key, 0):
            warnings.append(f"{label}抗下降 {before[key] - after.get(key, 0):g} 个百分点")
    for key, label in [('TotalEHP', '有效生命'), ('PhysicalMaximumHitTaken', '物理承伤上限'),
                       ('FireMaximumHitTaken', '火焰承伤上限'), ('LightningMaximumHitTaken', '闪电承伤上限'),
                       ('ColdMaximumHitTaken', '冰霜承伤上限'), ('ChaosMaximumHitTaken', '混沌承伤上限')]:
        if before.get(key, 0) > 0 and after.get(key, 0) < before[key] * .95:
            warnings.append(f"{label}下降 {100*(1-after.get(key, 0)/before[key]):.1f}%")
    if trial.get('granted_before') != trial.get('granted_after'):
        warnings.append("装备提供的技能变化 " + (trial.get('granted_before') or "无") +
                        " → " + (trial.get('granted_after') or "无"))
    if trial.get('original_unique'):
        warnings.append('会卸下原有传奇，请核对其专属机制和触发条件')
    if result.get('unsupported') or trial.get('previous_unknown'):
        warnings.append('存在 PoB2 未完整计算的词缀')
    if not profile['tree_verified']:
        warnings.append('天赋树版本未核实')
    if 'SpiritUnreserved' not in after or not after.get('TotalEHP'):
        warnings.append('资源或防御面板不完整')
    trial.update(conflicts=conflicts, warnings=warnings)


def simulate_item(job):
    path = Path(get_pob_path())
    profile = prepare_snapshot(job['league'], check_version(path), job.get('fresh', False))
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        request = dict(xml=profile['xml'], name=job['name'], base=job['base'])
        (work/'in.json').write_text(json.dumps(request), encoding='utf-8')
        process = subprocess.run([sys.executable, str(Path(__file__).with_name('engine.py')), str(path),
                                  str(work/'in.json'), str(work/'out.json'), folder, 'lab'],
                                 capture_output=True, timeout=160, creationflags=subprocess.CREATE_NO_WINDOW)
        if process.returncode or not (work/'out.json').exists():
            raise ValueError('换装模拟未完成，请检查 PoB2 版本或尝试其他装备。')
        result = json.loads((work/'out.json').read_bytes())
    if result.get('error'):
        raise ValueError('换装实验室 · ' + _lab_errors[result['error']])
    if not any(row.get('after') for row in result['rows']):
        raise ValueError('换装后 PoB2 无法生成面板，请检查模板与装备限制。')
    before = result['before']
    if before.get('skill') != profile['skill'] or not before.get('CombinedDPS') or not before.get('TotalEHP'):
        raise ValueError('换装基准与当前主技能不匹配或面板不完整，已停止比较。')
    for row in result['rows']:
        check_trial(row, result, profile)
    return dict(result, name=job['name'], base=job['base'], league=job['league'],
                synced_at=datetime.datetime.fromtimestamp(profile['synced'], datetime.timezone.utc).isoformat(),
                **{key: value for key, value in profile.items() if key not in ('xml', 'synced', 'level')},
                character_level=profile['level'])
