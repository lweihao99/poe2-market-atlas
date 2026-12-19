"""Local JSON boundary to unmodified GPL poe2brain; no market requests."""
import json
import sys
from analyze import decode_build


def run_audit(build_code):
    from importlib.metadata import version
    if version('poe2brain') != '0.2.6':
        raise RuntimeError('Unverified poe2brain version')
    import httpx
    from poe2brain.http import Poe2HttpClient
    from poe2brain.pob.bridge import Pob2Bridge
    from poe2brain.pob.service import BuildService

    def reject_request(request_data):
        raise RuntimeError('Network requests are disabled in this adapter')

    xml_text, _ = decode_build(build_code)
    http_client = Poe2HttpClient(sync_transport=httpx.MockTransport(reject_request))
    bridge_client = Pob2Bridge(auto_bootstrap=False, request_timeout=120)
    build_service = BuildService(bridge=bridge_client, owns_bridge=True, http_client=http_client)
    try:
        build_service.load_build(xml_text, name='Atlas audit')
        audit_data = build_service.audit_build(apply_dewater=False).model_dump(mode='json')
        selected_keys = ['configured_boss', 'audited_boss', 'raw_stats', 'sustainable_pinnacle_stats',
                         'stripped_flags', 'warnings', 'warning_codes', 'bottlenecks', 'bottleneck_codes']
        result_data = {key_name: audit_data.get(key_name) for key_name in selected_keys}
        metric_keys = ['effective_dps', 'effective_dps_source', 'total_ehp', 'life', 'energy_shield']
        for key_name in ['raw_stats', 'sustainable_pinnacle_stats']:
            result_data[key_name] = {metric_name: (result_data[key_name] or {}).get(metric_name) for metric_name in metric_keys}
        result_data['unparsed_count'] = len(audit_data.get('unparsed_modifiers') or [])
        skill_data = audit_data.get('active_skill_telemetry') or {}
        result_data['skill_name'] = skill_data.get('skill_name')
        result_data['totem_limit'] = skill_data.get('totem_limit')
        result_data['details_truncated'] = False
        for key_name in ['stripped_flags', 'warnings', 'warning_codes', 'bottlenecks', 'bottleneck_codes']:
            row_values = result_data[key_name] or []
            result_data['details_truncated'] |= len(row_values) > 20
            result_data[key_name] = row_values[:20]
        return result_data
    finally:
        build_service.close()
        http_client.close()


def score_trials(data):
    from types import SimpleNamespace
    from importlib.metadata import version
    if version('poe2brain')!='0.2.6':raise RuntimeError('Unexpected brain version')
    from poe2brain.upgrade_auditor import _priority_gain_score
    base=data['baseline']
    baseline=SimpleNamespace(effective_dps=base.get('FullDPS') or base.get('CombinedDPS') or base.get('TotalDPS') or 0,
        chaos_immune=bool(data.get('immune')),**{key.lower()+'_resist':base.get(key+'Resist') if base.get(key+'Resist') is not None else 100 for key in ('Fire','Cold','Lightning','Chaos')})
    scores=[]
    for row in data['trials']:
        diff=SimpleNamespace(full_dps_pct=row['damage_gain'],full_dps_delta=0,total_ehp_pct=row['defence_gain'],
            resist_deltas={key.lower():row['changes'].get(key+'Resist',0) for key in ('Fire','Cold','Lightning','Chaos')})
        scores.append({mode:round(_priority_gain_score(diff,baseline,mode),4) for mode in ('balanced','dps','ehp')})
    return {'scores':scores}


if __name__ == '__main__':
    try:
        input_data = json.loads(sys.stdin.read(2_100_000))
        result_data = {'status': 'completed', **(score_trials(input_data) if 'trials' in input_data else run_audit(input_data['build_code']))}
    except Exception as error:
        result_data = {'status': 'failed', 'error_type': type(error).__name__}
    print(json.dumps(result_data, ensure_ascii=True, allow_nan=False))
