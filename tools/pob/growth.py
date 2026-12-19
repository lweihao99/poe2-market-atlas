"""Bounded, independent PoB experiments; not a full build optimizer."""
def build_growth_plan(engine_data, root_node, current_profile, evaluate_upgrade, stat_keys):
    growth_data = engine_data.get('growth', {})
    baseline_data = engine_data['baseline']
    def score_row(row_data):
        score_data = evaluate_upgrade(baseline_data, row_data['stats'], 1)
        # A unit denominator is only used to reuse the safety gates, never a currency quote.
        return {**{key:value for key,value in row_data.items() if key != 'stats'},
                'damage_gain':score_data['damage_gain'], 'defence_gain':score_data['defence_gain'],
                'balanced_gain':score_data['value_score'], 'checks_passed':score_data['eligible'],
                'blocked_reasons':score_data['blocked_reasons'],
                'stats':{key:row_data['stats'].get(key) for key in stat_keys}}
    roll_rows=[]
    seen_rolls=set()
    for trial in growth_data.get('rolls',[]):
        signature=(trial.get('slot'),trial.get('before'),trial.get('after'))
        if signature in seen_rolls:continue
        seen_rolls.add(signature)
        scored=score_row(trial)
        stats=scored.pop('stats')
        scored['changes']={key:round(value-baseline_data[key],2) for key,value in stats.items() if key in ['Life','EnergyShield','ChaosResist','FireResist','ColdResist','LightningResist','SpiritUnreserved','Dex','Int','Str','PhysicalMaximumHitTaken','ChaosMaximumHitTaken'] and isinstance(value,(int,float)) and isinstance(baseline_data.get(key),(int,float)) and value!=baseline_data[key]}
        roll_rows.append(scored)
    roll_rows.sort(key=lambda row:(row['checks_passed'],row['balanced_gain']),reverse=True)
    path_rows = [score_row(row_data) for row_data in growth_data.get('paths', [])]
    for row_data in path_rows:
        row_data['gain_per_point'] = row_data['balanced_gain']/row_data['points']
    path_rows.sort(key=lambda row_data:(row_data['checks_passed'],row_data['gain_per_point']),reverse=True)
    budget_rows = []
    for point_budget in [1,3,5]:
        eligible_rows = [row_data for row_data in path_rows if row_data['points']<=point_budget]
        eligible_rows.sort(key=lambda row_data:(row_data['checks_passed'],row_data['balanced_gain']),reverse=True)
        budget_rows.append({'budget':point_budget,'paths':eligible_rows[:2]})
    probe_rows = [score_row(row_data) for row_data in growth_data.get('probes', [])]
    probe_rows.sort(key=lambda row_data:(row_data['checks_passed'],row_data['balanced_gain']),reverse=True)
    return {'version':1,'rolls':roll_rows,'roll_skips':growth_data.get('roll_skips',[]),'skill_audit':growth_data.get('skill_audit',{}),'tree_version':current_profile.get('tree_version'),
            **({'trial_data':growth_data['trial_data']} if 'trial_data' in growth_data else {}),
            'source':'Installed Path of Building 2 allocation graph and calculator',
            'simulated_paths':len(path_rows),'considered_paths':growth_data.get('considered',0),
            'budgets':budget_rows,'probes':probe_rows,'errors':growth_data.get('errors',[])[:8],
            'stage_count':len(root_node.findall('./Tree/Spec')),
            'stage_status':'需要各阶段技能、装备与天赋快照；多个天赋页也不等于已验证的练级路线。',
            'limitations':['各方案相对当前角色独立试算，收益不能叠加。',
                '每档最多检查 16 条路径；仅普通公共天赋，排除属性选择、关键天赋、珠宝与升华。不是全树最优解。',
                '点数是新增成本，未确认等级或任务剩余点数；满点角色需要另做等点洗点试算。',
                '词缀为全局单变量增量实验，不代表装备可制作词缀、局部词缀或市场性价比。',
                '沿用原 PoB 配置和技能；需要同时复核报告警告、触发条件与实际战斗资源循环。']}
