"""Player workflows through the separately installed, pinned poe2brain package."""
import datetime
import json
import sys
from contextlib import contextmanager
from analyze import decode_build


@contextmanager
def local_build(build_code):
    import httpx
    from poe2brain.http import Poe2HttpClient
    from poe2brain.pob.bridge import Pob2Bridge
    from poe2brain.pob.service import BuildService
    def reject_request(request_data):
        raise RuntimeError('Local build requests cannot access the network')
    http_client = Poe2HttpClient(sync_transport=httpx.MockTransport(reject_request))
    build_service = BuildService(bridge=Pob2Bridge(auto_bootstrap=False, request_timeout=120), owns_bridge=True, http_client=http_client)
    try:
        build_service.load_build(decode_build(build_code)[0], name='Atlas player workflow')
        yield build_service
    finally:
        build_service.close()
        http_client.close()


def run_tool(task_name, options_data, league_name, build_code=''):
    from importlib.metadata import version
    if version('poe2brain') != '0.2.6':
        raise ValueError('Unverified package version')
    if task_name == 'regex':
        from poe2brain.knowledge.waystone_regex import WaystoneRegexEngine
        with local_build(build_code) as build_service, WaystoneRegexEngine() as regex_engine:
            inspect_data = build_service.inspect_build()
            build_data = {**(inspect_data.get('raw_pob_stats') or {}), **inspect_data['stats'].model_dump(mode='json')}
            return regex_engine.build_plan(build_data, vendor_preset=options_data.get('vendor_preset', 'campaign_caster'),
                                           relic_preset='sekhema_starter', tablet_preset=options_data.get('tablet_preset', 'breach_juice'),
                                           stash_want_keywords=options_data.get('keywords') or None,
                                           max_chars=50).model_dump(mode='json')
    if task_name == 'filter':
        from poe2brain.filters import FilterGenerator, extract_build_filter_context_from_xml
        build_context = extract_build_filter_context_from_xml(decode_build(build_code)[0])
        result_data = FilterGenerator().generate(filter_name='Atlas_Brain_Private', league=league_name,
                                                strictness=options_data.get('strictness', 'semi_strict'),
                                                build_context=build_context, use_live_economy=False).model_dump(mode='json')
        result_data['price_source'] = 'offline_reference'
        return result_data
    if task_name == 'sleeper':
        raise ValueError('自动天梯查询已停用；请在赛季生态导入公开或授权汇总快照')
    if task_name == 'farming':
        from poe2brain.trade.economy import EconomyService
        from poe2brain.trade.farming import recommend_farming_strategies
        with EconomyService() as economy_service, local_build(build_code) as build_service:
            result_data = recommend_farming_strategies(economy_service, league=league_name, stage='endgame',
                                                       focus='balanced', build_stats=build_service.get_stats())
            market_snapshot = economy_service._ensure_snapshot(league_name)
            if market_snapshot.rates.league != league_name:
                raise ValueError('Market source returned a different league')
            result_data['market_fetched_at'] = datetime.datetime.fromtimestamp(market_snapshot.fetched_at,datetime.timezone.utc).isoformat()
            result_data['market_item_count'] = len(market_snapshot.entries_by_id)
        # Source scoring combines liquidity and contextual fit, not measured profit/hour.
        result_data['strategies'] = [row_data for row_data in result_data.get('strategies', [])
                                     if row_data.get('market_summary', {}).get('priced_count', 0) > 0][:8]
        return result_data
    if task_name == 'craft':
        from poe2brain.crafting.planner import CraftingPlanner
        result_data = CraftingPlanner().plan_craft(base=options_data['base'], ilvl=options_data.get('ilvl',82),
                       target_mods=options_data['targets'], currency_prices_ex=options_data.get('prices') or {},
                       base_cost_ex=options_data.get('base_cost',0), buy_price_ex=options_data.get('buy_price'),
                       league=league_name, n_sims=1000, seed=42, use_fallback_prices=True).model_dump(mode='json')
        result_data['price_source'] = 'manual_with_reference_fallback'
        result_data['simulation_count'] = 1000
        result_data['budget_exalted'] = options_data.get('craft_budget')
        return result_data
    raise ValueError('Unknown tool')


if __name__ == '__main__':
    try:
        input_data = json.loads(sys.stdin.read(2_100_000))
        result_data = run_tool(input_data['task'], input_data.get('options', {}), input_data['league'], input_data.get('build_code',''))
        output_data = {'status':'completed', 'data':result_data}
    except Exception as error:
        output_data = {'status':'failed','error_type':type(error).__name__,
                       'message':'引擎未能完成此任务。请核对赛季、底材或词缀；网络数据源可能暂不可用。'}
    print(json.dumps(output_data, ensure_ascii=True, allow_nan=False))
