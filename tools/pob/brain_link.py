"""Optional independent local poe2brain audit. Base simulation survives audit failure."""
import datetime
import json
import os
from pathlib import Path
import subprocess

integration_path = Path(__file__).resolve().parents[2] / '.local-pob' / 'integrations'
source_commit = '7bb2d35ac5738adbeb72077c157ecd129956c18c'


def call_brain(input_data, adapter_name, output_limit=24000):
    result_data = {'status': 'unavailable', 'version': '0.2.6', 'source_commit': source_commit,
                   'checked_at': datetime.datetime.now(datetime.timezone.utc).isoformat()}
    python_path = integration_path / 'brain-env' / 'Scripts' / 'python.exe'
    if not python_path.exists():
        return result_data
    manifest_path = integration_path / 'brain-cache' / 'pob2' / 'manifest.json'
    if not manifest_path.exists():
        return result_data
    try:
        result_data['pob_commit'] = json.loads(manifest_path.read_text(encoding='utf-8')).get('pob2_commit')
    except (ValueError, OSError):
        return result_data
    process_env = {**os.environ, 'POE2BRAIN_CACHE_DIR': str(integration_path / 'brain-cache'), 'PYTHONIOENCODING': 'utf-8'}
    try:
        child_process = subprocess.Popen([str(python_path), str(Path(__file__).with_name(adapter_name))],
                                        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                        text=True, encoding='utf-8', env=process_env, creationflags=subprocess.CREATE_NO_WINDOW)
    except OSError:
        return {**result_data, 'status': 'failed', 'error_type': 'LaunchError'}
    try:
        output_text, _ = child_process.communicate(json.dumps(input_data), timeout=300)
        if child_process.returncode or len(output_text) > output_limit:
            raise ValueError('Invalid audit output')
        audit_data = json.loads(output_text)
        if audit_data.get('status') not in ['completed', 'failed']:
            raise ValueError('Unknown audit state')
        result_data.update(audit_data)
    except subprocess.TimeoutExpired:
        # Only terminate this adapter and its own native Lua child.
        subprocess.run(['taskkill', '/PID', str(child_process.pid), '/T', '/F'], capture_output=True)
        child_process.communicate()
        result_data.update(status='failed', error_type='TimeoutExpired')
    except (ValueError, OSError):
        result_data.update(status='failed', error_type='InvalidResult')
    return result_data


def audit_build(build_code):
    tree_dir=integration_path/'brain-cache/pob2/PathOfBuilding-PoE2/src/TreeData'
    if tree_dir.is_dir() and not (tree_dir/'1_0/tree.lua').exists():
        from analyze import decode_build
        tree=decode_build(build_code)[1].find('Tree')
        if tree is not None:
            specs=tree.findall('Spec')
            index=int(tree.get('activeSpec','1'))-1
            if 0<=index<len(specs) and specs[index].get('treeVersion')=='1_0':
                return {'status':'unavailable','error_type':'MissingTree','required_tree':'1_0'}
    return call_brain({'build_code': build_code}, 'brain_adapter.py')


def run_player_tool(task_name, options_data, league_name, build_code=''):
    return call_brain({'task':task_name, 'options':options_data, 'league':league_name, 'build_code':build_code}, 'brain_tools.py', 140000)

def rank_trials(report):
    plan=report.get('growth_plan') or {}
    trials=[row for row in plan.get('rolls',[]) if row.get('damage_gain') is not None and row.get('defence_gain') is not None]
    if not trials:return
    immune=any(node.get('name')=='Chaos Inoculation' for node in report.get('current_profile',{}).get('keystones',[]))
    result=call_brain({'baseline':report['baseline'],'trials':trials,'immune':immune},'brain_adapter.py')
    scores=result.get('scores',[])
    if len(scores)!=len(trials):return
    for row,score in zip(trials,scores):row['brain_scores']=score
    plan['rank_engine']='poe2brain '+result['version']
