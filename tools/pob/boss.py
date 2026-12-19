"""Dual Greentusk / Eviscerate. Model a sequence of casts, not a held button."""
import json
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from live_profile import load_groups, set_xml, decode_build, get_pob_path, script_path, workspace_path
from analyze import config_warnings,percent_delta

def run_set(xml_text,number,request):
    _,root=decode_build(xml_text)
    root.find('Build').set('mainSocketGroup',str(request['engage' if number==1 else 'attack']))
    with tempfile.TemporaryDirectory(dir=workspace_path/'.local-pob') as directory:
        source=Path(directory)/'input.json'
        result=Path(directory)/'output.json'
        source.write_text(json.dumps(dict(request,xml=set_xml(root,number))),encoding='utf8')
        process=subprocess.run([sys.executable,str(script_path/'engine.py'),str(get_pob_path()),str(source),str(result),directory,'boss'],
                               capture_output=True,timeout=140)
        if process.returncode or not result.is_file():
            raise ValueError('PoB 2 首领配置重算失败')
        data=json.loads(result.read_bytes())
        if int(data['set'])!=number or data['main']!=('Engage' if number==1 else 'Eviscerate'):
            raise ValueError('武器或技能核对失败')
        return {row['choice']:row for row in data['rows']}

def safe_pair(current,trial):
    for src,dst in zip(current,trial):
        for state in ('base','rage'):
            old=src[state]
            new=dst[state]
            if config_warnings(new) or new.get('Speed',0)<=0 or new.get('TotalDPS',0)<=0:
                return False
            for key in ('FireResist','ColdResist','LightningResist','ChaosResist','FrenzyChargesMax','MaximumRage'):
                if new.get(key,0)<old.get(key,0):return False
            for key in ('Life','TotalEHP','PhysicalMaximumHitTaken','ChaosMaximumHitTaken','FireMaximumHitTaken','ColdMaximumHitTaken','LightningMaximumHitTaken'):
                if (percent_delta(old.get(key),new.get(key)) or 0)<-5:return False
    return True


def rotation(pair,balls=3,presses=2,delay=1.0,*,seconds=30,bonus=False,rage_mode='ramp',leech=True):
    """One charge packet per cycle. No kills, flasks, enemy damage or parry uptime assumed."""
    generator,attack=pair
    max_balls=min(row['base']['FrenzyChargesMax'] for row in pair)
    balls=min(balls,max_balls)
    if balls<1:return {'dps':0,'cycles':0,'blocked':'缺少狂怒球'}
    caps={res:min(row['base'][res+'Unreserved'] for row in pair) for res in ('Life','Mana')}
    pools=caps.copy()
    low=caps.copy()
    regen={res:min(row['base'].get(res+'RegenRecovery',0) for row in pair) for res in caps}
    rate=min(row['base'].get('RageRegenRecovery',0) for row in pair)
    remaining={res:0 for res in caps}
    recovery=remaining.copy()
    balance=remaining.copy()
    elapsed=damage=cycles=hits=0
    blocked=None

    def value(row,key):
        cold=row['base'].get(key,0)
        warm=row['rage'].get(key,cold)
        fraction=min(1,rate*elapsed/max(1,row['rage'].get('Rage',0))) if rage_mode=='ramp' else int(rage_mode=='full')
        return cold+(warm-cold)*fraction

    def advance(duration):
        nonlocal elapsed
        duration=min(duration,seconds-elapsed)
        for res in caps:
            gain=regen[res]*duration+min(remaining[res],duration)*recovery[res]
            remaining[res]=max(0,remaining[res]-duration)
            balance[res]+=gain
            pools[res]=min(caps[res],pools[res]+gain)
            if pools[res]>=caps[res] and not (res=='Life' and attack.get('overleech')):
                remaining[res]=0
        elapsed+=duration

    def pay(row):
        nonlocal blocked
        for res in caps:
            cost=value(row,res+'Cost')
            if cost>=pools[res] and cost>0:
                blocked=res
                return False
        for res in caps:
            cost=value(row,res+'Cost')
            pools[res]-=cost
            balance[res]-=cost
            low[res]=min(low[res],pools[res])
        return True

    while elapsed<seconds-1e-7 and not blocked:
        # Keep a complete cycle's budget even when the last window ends mid-attack.
        for _ in range(presses):
            if elapsed>=seconds or not pay(generator):break
            advance(1/value(generator,'Speed'))
        if elapsed>=seconds or blocked:break
        advance(delay/2)
        if elapsed>=seconds or not pay(attack):break
        # First strike at ordinary attack speed, subsequent strikes at +480% more.
        # The optional high case is a sensitivity test, not a guaranteed proc.
        strikes=balls*4
        if bonus and (cycles%4)==3:strikes*=2
        cycles+=1
        for strike in range(strikes):
            duration=1/value(attack,'Speed')/(5.8 if strike else 1)
            if elapsed+duration>seconds:
                advance(seconds-elapsed)
                break
            advance(duration)
            damage+=value(attack,'AverageDamage')
            hits+=1
            if leech:
                for res in caps:
                    # PoB 2 already resolves overlapping instances and enemy resistance.
                    remaining[res]=value(attack,res+'LeechDuration')
                    recovery[res]=value(attack,res+'LeechRateOverTime')
        advance(delay/2)
    return dict(dps=round(damage/seconds),cycles=cycles,strikes=hits,blocked=blocked,
                low=round(low['Life']),mana_low=round(low['Mana']),
                life_net=round(balance['Life']/seconds,1),mana_net=round(balance['Mana']/seconds,1),
                end_life=round(pools['Life']),end_mana=round(pools['Mana']),
                stop=round(elapsed,1) if blocked else None)


def evaluate_pair(pair,choice):
    if choice.get('add')=='Life Leech III' or 'Life Leech III' in pair[1].get('supports',[]):
        pair[1]['overleech']=True
    main=rotation(pair)
    slow=rotation(pair,presses=3,delay=2)
    fast=rotation(pair,presses=1)
    long=rotation(pair,seconds=90)
    floor=min(row['base']['LifeUnreserved'] for row in pair)
    stable=all(not row['blocked'] and row['low']>=floor*.50 and row['life_net']>=0 and row['mana_net']>=0 for row in (main,long,slow))
    return dict(choice=choice,normal=main,slow=slow,fast=fast,stable=stable,long=long,
                costs=[[row['base']['LifeCost'],row['base']['ManaCost']] for row in pair],
                leech=round(pair[1]['base']['LifeLeechRateOverTime'],1),
                ehp=round(pair[1]['base']['TotalEHP']))


def compare(xml_text,report):
    check=report['sync_check']
    if (report.get('import_gaps') or not check.get('consistent') or not check.get('tree_verified') or
        report['current_profile'].get('tree_version')!='1_0' or report.get('engine_version')!='0.26.0' or
        check.get('weapon_set')!=2 or check.get('skill')!='Eviscerate'):
        return None
    _,root=decode_build(xml_text)
    items=root.find('Items')
    active=next(item for item in items.findall('ItemSet') if item.get('id')==items.get('activeItemSet'))
    data={item.get('id'):item.text or '' for item in items.findall('Item')}
    slots={s.get('name'):data.get(s.get('itemId'),'') for s in active.findall('Slot')}
    if not all('Greentusk' in slots.get(key,'') for key in ('Weapon 1','Weapon 2')):return None
    groups=load_groups(root)
    def find_skill(name,set_key):
        return next((idx for idx,g in enumerate(groups,1) if g.get('enabled')!='false' and g.get(set_key)!='false'
                    and g.find('Gem') is not None and g.find('Gem').get('nameSpec')==name and g.find('Gem').get('enabled')!='false'),None)
    engage=find_skill('Engage','set1')
    attack=int(root.find('Build').get('mainSocketGroup'))
    if not engage or attack!=find_skill('Eviscerate','set2'):return None
    engage_level=int(groups[engage-1].find('Gem').get('level'))
    if engage_level<16 or not find_skill('Eternal Rage','set2'):return None
    attack_gem=groups[attack-1].find('Gem')
    if attack_gem.get('quality')!='20' or attack_gem.get('qualityId','Default') not in ('Default','1'):return None
    choices=[{}]
    attack_names={gem.get('nameSpec') for gem in groups[attack-1].findall('Gem') if gem.get('enabled')!='false'}
    engage_names={gem.get('nameSpec') for gem in groups[engage-1].findall('Gem') if gem.get('enabled')!='false'}
    if 'Momentum' in attack_names:
        choices.extend(dict(remove='Momentum',add=name) for name in
                       ('Heft','Brutality II','Life Leech III','Rapid Attacks II','Efficiency II','Physical Mastery'))
    if 'Lifetap' in engage_names:
        choices.extend([dict(choice,engage='Efficiency II') for choice in choices])
    if 'Heightened Charges' in attack_names:
        choices.append(dict(remove='Heightened Charges',add='Heft'))
    paths={}
    for bucket in report['growth_plan']['budgets']:
        for path in bucket['paths']:
            if path.get('checks_passed'):
                paths[tuple(node['id'] for node in path['nodes'])]=path
    request=dict(attack=attack,engage=engage,choices=choices,paths=list(paths))
    with ThreadPoolExecutor(2) as pool:
        first,second=pool.map(lambda number:run_set(xml_text,number,request),[1,2])
    original=(first[1],second[1])
    if not safe_pair(original,original):return {'blocked':'两组武器的资源或属性条件不满足，请先核对。'}
    pairs={}
    rows=[]
    for number,choice in enumerate(choices,1):
        if number not in first or number not in second:continue
        pair=(first[number],second[number])
        if safe_pair(original,pair):
            pairs[number]=pair
            rows.append(dict(evaluate_pair(pair,choice),id=number))
    return dict(summarize(rows,pairs,paths,original),engage_level=engage_level,attempts=len(choices))


def summarize(rows,pairs,paths,original):
    current=rows[0]
    eligible=[row for row in rows if row['stable'] and row['choice'].get('remove')!='Heightened Charges']
    best=max(eligible,key=lambda row:(not row['slow']['blocked'],row['normal']['dps'],row['normal']['low']),default=None)
    selected=pairs[best['id']] if best else original
    path_rows=[]
    for i,path in enumerate(paths.values()):
        pair=tuple(row['paths'][i] for row in selected)
        if not safe_pair(selected,pair):continue
        test=evaluate_pair(pair,{})
        if not test['stable'] and best:continue
        path_rows.append(dict(name=path['name'],nodes=[n['name'] for n in path['nodes']],points=path['points'],
                         dps=test['normal']['dps'],life_net=test['normal']['life_net'],ehp=test['ehp'],
                         gain=round(percent_delta(selected[1]['base']['TotalEHP'],test['ehp']),2)))
    return dict(current=current,best=best,rows=rows,paths=path_rows,
             supports=[row['supports'] for row in original],
             limits=[row['base']['FrenzyChargesMax'] for row in original],
             rage=original[1]['rage'].get('Rage',0),rage_rate=original[1]['base'].get('RageRegenRecovery',0),
             regen=original[1]['base']['LifeRegenRecovery'],
             hit=round(original[1]['base']['AverageDamage']),parried_hit=round(original[1]['parry']['AverageDamage']),
             no_leech=rotation(selected,leech=False),cold=rotation(selected,rage_mode='cold'),
             full=rotation(selected,rage_mode='full'),long=rotation(selected,seconds=90),
             high=rotation(selected,bonus=True) if 'Heightened Charges' in original[1]['supports'] else None)
