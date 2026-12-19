"""Only local PoB2 snapshots are edited. Match the private planner's 1.0 recipes."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from xml.etree import ElementTree as element_tree

from analyze import decode_build
from boss import run_set, safe_pair, evaluate_pair
from live_profile import load_groups
from mechanisms import selected_child


def active_items(root):
    items = root.find('Items')
    active = selected_child(items, 'ItemSet', 'activeItemSet')
    by_id = {row.get('id'): row for row in items.findall('Item')}
    return {slot.get('name'): by_id[slot.get('itemId')] for slot in active.findall('Slot')
            if slot.get('itemId') in by_id}


def ring_trial(root, physical, life):
    clone = deepcopy(root)
    ring = active_items(clone)['Ring 1']
    ring.text = '\n'.join([
        'Rarity: RARE', 'Atlas Trial', 'Prismatic Ring', 'Item Level: 81', 'Implicits: 1',
        '+8% to all Elemental Resistances', '+238 to Accuracy Rating',
        f'+{life} to maximum Life', f'Adds {physical[0]} to {physical[1]} Physical Damage to Attacks',
        '+39% to Fire Resistance', '+25% to Cold Resistance', '+32 to Strength'])
    return element_tree.tostring(clone, encoding='unicode')


def rune_trial(root):
    clone = deepcopy(root)
    weapon = active_items(clone)['Weapon 2 Swap']
    lines = weapon.text.strip().splitlines()
    if (lines[2] != 'Tyrant Blade' or 'Quality: 20' not in lines or 'Implicits: 1' not in lines
            or any(line.startswith(('Rune:', 'Sockets:','Corrupted','Mirrored')) for line in lines)):
        return None
    pos = lines.index('Implicits: 1')
    lines[pos:pos+1] = ['Sockets: S S','Rune: Greater Iron Rune','Rune: Greater Iron Rune',
                        'Implicits: 3','{enchant}{rune}36% increased Physical Damage',
                        '{enchant}{rune}Bonded: 40% increased effect of Fully Broken Armour']
    weapon.text = '\n'.join(lines)
    return element_tree.tostring(clone, encoding='unicode')


def trial_summary(original, pair):
    trial = evaluate_pair(pair, {})
    return dict(dps=trial['normal']['dps'], slow=trial['slow']['dps'], long=trial['long']['dps'],
                life=round(pair[1]['base']['Life']), ehp=trial['ehp'],
                safe=safe_pair(original,pair), stable=trial['stable'],
                blocked=bool(trial['normal']['blocked'] or trial['long']['blocked']),
                mana_net=trial['normal']['mana_net'], life_net=trial['normal']['life_net'])


def compare_batch(original, batch):
    results = []
    for index, entry in enumerate(batch):
        try:
            pair = [row['crafts'][index] for row in original]
            error = next((row['error'] for row in pair if row.get('error')), None)
            if error:
                results.append(dict(error=error))
                continue
            for source, row in zip(original, pair):
                row['supports'] = source['supports']
                row['quality'] = source.get('quality')
            summary = trial_summary(original, pair)
            before, after = original[1]['base'], pair[1]['base']
            summary['losses'] = [name + ' ' + str(round(after[key]-before[key],1))
                for key,name in [('FireResist','火抗'),('ColdResist','冰抗'),('LightningResist','电抗'),
                                 ('ChaosResist','混沌抗'),('Life','生命'),('SpiritUnreserved','剩余精魂')]
                if key in before and key in after and after[key] < before[key]]
            results.append(summary)
        except (ValueError, KeyError, TypeError, IndexError, ZeroDivisionError):
            results.append(dict(error='无法维持原技能循环或换装数据不完整'))
    return results


def simulate_crafts(xml_text, report, batch=None):
    check = report['sync_check']
    if (report.get('import_gaps') or not check.get('consistent') or not check.get('tree_verified')
            or report['current_profile'].get('tree_version') != '1_0' or report.get('engine_version') != '0.26.0'
            or check.get('weapon_set') != 2 or check.get('skill') != 'Eviscerate'):
        return {'blocked':'导入、版本或主技能与当前首领模型不匹配。'}
    _, root = decode_build(xml_text)
    slots = active_items(root)
    if not all('Greentusk' in slots[key].text for key in ('Weapon 1','Weapon 2')):
        return {'blocked':'第一武器组已改变，请重新核对循环。'}
    groups = load_groups(root)
    engage = next((i for i, group in enumerate(groups,1) if group.get('enabled')!='false'
                   and group.get('set1')!='false' and group.find('Gem') is not None
                   and group.find('Gem').get('nameSpec')=='Engage' and group.find('Gem').get('enabled')!='false'),None)
    if not engage or int(groups[engage-1].find('Gem').get('level')) < 16:
        return {'blocked':'Engage 条件不符。'}
    request = dict(attack=int(root.find('Build').get('mainSocketGroup')),engage=engage,choices=[{}],paths=[])
    variants = {'baseline':xml_text,'phys_low':ring_trial(root,(12,22),120),
                'phys_mid':ring_trial(root,(16,27),120),'phys_high':ring_trial(root,(19,32),120),
                'life_high':ring_trial(root,(16,27),139)}
    if batch:
        variants = dict(baseline=xml_text)
    rune = None if batch else rune_trial(root)
    if rune:
        variants['runes'] = rune
    def calculate(task):
        key, number = task
        options = dict(request,crafts=batch) if batch and key=='baseline' else request
        return run_set(variants[key],number,options)[1]
    with ThreadPoolExecutor(2) as pool:
        tasks = [(key, number) for key in variants for number in (1,2) if key!='runes' or number==2]
        results = dict(zip(tasks,pool.map(calculate,tasks)))
    original = results['baseline',1],results['baseline',2]
    values = {}
    for key in variants:
        pair = results.get((key,1),original[0]),results[key,2]
        values[key] = trial_summary(original,pair)
    if batch:
        return dict(version=2,baseline=values['baseline'],batch=compare_batch(original,batch))
    return dict(version=1,slot='Ring 1',old=slots['Ring 1'].text.strip().splitlines()[2],rows=values)
