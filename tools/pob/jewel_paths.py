"""Paired passive and rare Ruby trials for the validated Eviscerate boss loop."""
import json
import re
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from itertools import combinations
from boss import run_set, evaluate_pair, safe_pair, decode_build, load_groups

# PoE2 Ruby, Craft of Exile base 26. Distinct affix families, representative legal rolls.
# Matching explicit trade IDs come from trade2 stats. Missing ID is always disclosed.
ruby_mods = [
    ('攻击伤害', '10% increased Attack Damage', '2843214518'),
    ('全局物理伤害', '10% increased Global Physical Damage', '1310194496'),
    ('近战伤害', '10% increased Melee Damage', '1002362373'),
    ('护甲', '15% increased Armour', '2866361420'),
    ('剑伤', '10% increased Damage with Swords', None),
    ('生命再生率', '8% increased Life Regeneration rate', '44972811'),
    ('生命偷取量', '10% increased amount of Life Leeched', '2112395885'),
    ('暴击伤害加成', '15% increased Critical Damage Bonus', '3556824919'),
]


def ruby_combinations():
    singles = [(index,) for index in range(len(ruby_mods))]
    triples = [ids for ids in combinations(range(len(ruby_mods)),3) if ids[0]<5<=ids[-1]]
    return singles+triples


def delta(before,after):
    return round(100*(after/before-1),2)


def summarize_trial(pair,choice):
    trial = evaluate_pair(pair,choice)
    main = trial['normal']
    return dict(dps=main['dps'],long=trial['long']['dps'],life=main['life_net'],mana=main['mana_net'],
                ehp=trial['ehp'],stable=trial['stable'],
                blocked=bool(main['blocked'] or trial['slow']['blocked'] or trial['long']['blocked']))


def improvement(base,row):
    damage = min(delta(base['dps'],row['dps']),delta(base['long'],row['long']))
    defence = delta(base['ehp'],row['ehp'])
    sustain = min(3,max(0,row['life']-base['life'])/10) if base['life']<0 else 0
    return round((damage+defence)/2+sustain,3)


def eligible(base,row):
    return (not row['blocked'] and row['dps']>=base['dps'] and row['long']>=base['long']
            and row['ehp']>=base['ehp'] and row['life']>=min(0,base['life'])
            and row['mana']>=min(0,base['mana']) and (row['stable'] or not base['stable']))


def conditional(nodes,ids):
    return any(re.search(r'\b(if|when|while|recently|unless|stationary|per charge|on kill|against)\b', stat, re.I)
               for index in ids for stat in nodes[index]['stats'])


def rank_passives(pair,choice,variants,nodes):
    base = summarize_trial(pair,choice)
    jewels,paths,swaps = [],[],[]
    socket = None
    tested = 0
    situational = 0
    for key,left in pair[0]['trials'].items():
        right = pair[1]['trials'].get(key)
        plan = left['route']
        if not right or plan!=right['route']:
            continue
        data = (pair[0] if plan.get('mode')==2 else left, right)
        if any(not entry.get('base') or not entry.get('rage') for entry in data):
            continue
        if not safe_pair(pair,data):
            continue
        try:
            row = summarize_trial(data,choice)
        except (KeyError,ValueError,ZeroDivisionError):
            continue
        if key=='empty':
            socket = dict(route=plan,stats=row)
        elif plan.get('ruby'):
            jewels.append(dict(row,mods=variants[plan['ruby']-1]))
        else:
            tested += 1
            ids = plan['ids'] + ([plan['refund']] if plan.get('refund') else [])
            if any(index not in nodes for index in ids) or conditional(nodes,ids):
                situational += 1
                continue
            if not eligible(base,row) or improvement(base,row)<=0:
                continue
            entry = dict(row,route=plan,score=improvement(base,row))
            (swaps if plan.get('refund') else paths).append(entry)
    # Refund rows remain separate, as conditional losses may be invisible to PoB.
    ranked = []
    for points in range(1,5):
        bucket = [entry for entry in paths if len(entry['route']['ids'])==points]
        if not bucket:
            continue
        for metric in ('score','dps','ehp','life'):
            winner = max(bucket,key=lambda entry:(entry[metric],entry['score'],-entry['route']['id']))
            if winner not in ranked and (metric!='life' or winner['life']>base['life']):
                ranked.append(winner)
    ranked.sort(key=lambda entry:(-entry['score']/len(entry['route']['ids']),-entry['dps']))
    swaps.sort(key=lambda entry:(-entry['score'],entry['route']['id']))
    if socket:
        empty = socket['stats']
        for row in jewels:
            row['score'] = improvement(empty,row)
            row['eligible'] = eligible(base,row) and eligible(empty,row)
        jewels.sort(key=lambda row:(not row['eligible'],-row['score'],-row['life'],row['mods']))
    return dict(base=base,choice=choice,paths=ranked,swaps=swaps[:2],tested=tested,situational=situational,
                socket=socket,jewels=jewels if socket else [])


def analyze_passives(xml_text,report):
    boss = report.get('boss_rotation') or {}
    if not boss.get('current') or report.get('import_gaps'):
        return None
    _,root = decode_build(xml_text)
    groups = load_groups(root)
    engage = next(i for i,group in enumerate(groups,1) if group.get('enabled')!='false'
                  and group.get('set1')!='false' and group.find('Gem') is not None
                  and group.find('Gem').get('nameSpec')=='Engage' and group.find('Gem').get('enabled')!='false')
    variants = ruby_combinations()
    rubies = ['\n'.join(['Rarity: RARE','Atlas Spark','Ruby','Item Level: 80','Implicits: 0']+
                        [ruby_mods[index][1] for index in ids]) for ids in variants]
    choices = [{}]
    best = boss.get('best')
    if best and best['choice']:
        choices.append(best['choice'])
    request = dict(attack=int(root.find('Build').get('mainSocketGroup')),engage=engage,choices=choices,
                   paths=[],rubies=rubies,sizes=list(map(len,variants)))
    with ThreadPoolExecutor(2) as pool:
        first,second = pool.map(lambda number:run_set(xml_text,number,request),[1,2])
    tree_file = Path(__file__).resolve().parents[2]/'public/passive-tree-1_0.json'
    nodes = {entry['id']:entry for entry in json.loads(tree_file.read_bytes())['nodes']}
    profiles = []
    for index,choice in enumerate(choices,1):
        if index not in first or index not in second:
            continue
        profile = rank_passives((first[index],second[index]),choice,variants,nodes)
        reference = boss['current'] if index==1 else best
        if profile['base']['dps']!=reference['normal']['dps'] or profile['base']['long']!=reference['long']['dps']:
            raise ValueError('Passive trial baseline drift')
        profiles.append(profile)
    tree = root.find('Tree')
    spec = tree.findall('Spec')[int(tree.get('activeSpec','1'))-1]
    sets = {entry.tag[-1]:[int(node) for node in entry.get('nodes','').split(',') if node]
            for entry in spec if entry.tag.startswith('WeaponSet')}
    items = {entry.get('id'):entry.text.strip().splitlines()[1] for entry in root.findall('Items/Item') if entry.text and len(entry.text.strip().splitlines())>1}
    equipped = {entry.get('nodeId'):items[entry.get('itemId')] for entry in spec.findall('Sockets/Socket') if entry.get('itemId') in items}
    return dict(profiles=profiles,mods=ruby_mods,sets=sets,equipped=equipped,attempted=len(variants))
