"""One league, one quote per material. Never substitute estimated rare prices."""
import datetime
import math
from concurrent.futures import ThreadPoolExecutor

categories={'Currency':{'artificers','whetstone','scrap'},'Runes':{'greater-iron-rune'},
            'UncutGems':{'uncut-'+kind+'-gem-'+str(level) for kind,cap in [('support',5),('skill',20)] for level in range(1,cap+1)}}

def positive(value):
    return type(value) in (float,int) and math.isfinite(value) and value>0

def load_quotes(league,fetch,now=None):
    now=now or datetime.datetime.now(datetime.timezone.utc)
    def read_category(category):
        try:
            book=fetch(league,category)
            stamp=datetime.datetime.fromisoformat(book['fetchedAt'].replace('Z','+00:00'))
            if not -90<=(now-stamp).total_seconds()<3600:
                return {},'行情过期'
            data=book['data']
            core=data['core']
            if any(obj.get('league',league)!=league for obj in [book,data,core]):
                return {},'赛季不符'
            rate=1 if core['primary']=='divine' else core['rates']['divine']
            if not positive(rate):
                return {},'无汇率'
            quotes={}
            names={item['id']:item['name'] for item in data.get('items',[]) if item.get('name')}
            for line in data.get('lines',[]):
                key=line.get('id')
                if key not in categories[category] or not positive(line.get('primaryValue')):
                    continue
                volume=line.get('volumePrimaryValue')
                quotes[key]=dict(name=names.get(key,key),unit=line['primaryValue']*rate,
                                 volume=volume*rate if positive(volume) else 0,at=book['fetchedAt'])
            return quotes,None
        except Exception:
            return {},'暂不可用'
    errors=[]
    quotes={}
    with ThreadPoolExecutor(max_workers=3) as pool:
        for category,(rows,error) in zip(categories,pool.map(read_category,categories)):
            if error:errors.append(category+' · '+error)
            quotes.update(rows)
    return quotes,errors


def price_row(row,quotes,budget):
    total=0
    inputs=[]
    notes=[]
    for key,count in sorted(row['materials'].items()):
        entry=quotes.get(key)
        if not entry or not positive(count):
            notes.append('缺少报价')
            inputs.append(dict(name=key,count=count))
            continue
        total+=count*entry['unit']
        inputs.append(dict(**entry,count=count))
        if entry['volume']<max(1,count*entry['unit']*5):
            notes.append('成交量偏低')
    price=round(total,8) if total and '缺少报价' not in notes else None
    if price and price>budget:notes.append('超过预算')
    return dict(cost=price,inputs=inputs,notes=list(dict.fromkeys(notes)))


def decide(report,trial_data,quotes,errors,evaluate):
    plan=report['growth_plan']
    stats=report['baseline']
    base=dict(stats,**trial_data.get('baseline',{}))
    if (report.get('import_gaps') or not report['sync_check'].get('consistent') or
        not report['sync_check'].get('tree_verified') or not trial_data.get('restored')):
        return {'blocked':'角色导入或复算不一致，已暂停排名。'}
    base['FullDPS']=0
    paid,skills,review,swaps=[],[],[],[]
    counts={'swap':0,'support':0,'gear':0,'protected':0}
    protected=set()
    for trial in trial_data.get('rows',[]):
        kind=trial['kind']
        counts[kind if kind in counts else 'gear']+=1
        after=trial['stats']
        if kind=='swap':
            old_text=' '.join(trial.get('old_stats') or []).lower()
            if not old_text or any(term in old_text for term in ('rage','charge','leech','blind','movement speed','trigger','bleed','while',' if ','spirit','chance to','cooldown','conversion','converted')):
                protected.add(trial['before'])
                counts['protected']+=1
                continue
        delta=evaluate(base,after,1)
        if not delta['eligible'] or delta['damage_gain']<-.01:continue
        row={key:value for key,value in trial.items() if key not in ('stats','materials')}
        row.update(dps=round(after['CombinedDPS']),ehp=round(after['TotalEHP']),
                   damage=round(delta['damage_gain'],3),defence=round(delta['defence_gain'],3),
                   gain=round(delta['value_score'],4),life=after.get('LifeCost'),mana=after.get('ManaCost'),
                   life_sec=round(after.get('LifePerSecondCost') or 0,1))
        if kind=='swap':row['notes']=[]
        else:
            row.update(price_row(trial,quotes,report['budget_divine']))
            if row['cost']:row['score']=round(delta['value_score']/row['cost'],2)
        if (after.get('LifeCost',0)>base.get('LifeCost',0) or
            after.get('LifePerSecondCost',0)>base.get('LifePerSecondCost',0)+.1 or
            after.get('ManaCost',0)>base.get('ManaCost',0) or
            after.get('ManaPerSecondCost',0)>base.get('ManaPerSecondCost',0)+.1 or
            after.get('RageCost',0)>base.get('RageCost',0)):
            row['notes'].append('消耗上升，先确认续航')
        if kind=='swap':
            if not row['notes']:swaps.append(row)
        elif kind=='support':
            row['notes'].append('辅助机制改变')
            skills.append(row)
        elif row['notes'] or not row['cost']:
            review.append(row)
        else:
            paid.append(row)
    paid.sort(key=lambda row:(-round(row['score'],1),-row['gain'],row['cost']))
    swaps.sort(key=lambda row:-row['gain'])
    review.sort(key=lambda row:-row['gain'])
    skills.sort(key=lambda row:(row['cost'] is None or row['cost']>report['budget_divine'] or '成交量偏低' in row['notes'],-row['gain']))
    # Keep one representative for each new support instead of hiding alternatives.
    choices={}
    for row in skills:
        choices.setdefault(row['after'],row)
    paths={}
    for group in plan.get('budgets',[]):
        for path in group['paths']:
            if path.get('checks_passed') and (path.get('damage_gain') or 0)>=0:
                paths.setdefault(path['points'],dict(name=path['name'],points=path['points'],damage=round(path['damage_gain'],2),
                    defence=round(path['defence_gain'],2),nodes=[n['name'] for n in path['nodes']]))
    return dict(paid=paid[:12],skills=list(choices.values())[:6],review=review[:10],swaps=swaps[:3],protected=sorted(protected),
                paths=list(paths.values()),counts=counts,errors=errors,failed=trial_data.get('failed',0),
                incompatible=trial_data.get('incompatible',0),life=base.get('LifeCost'),mana=base.get('ManaCost'),
                life_sec=round(base.get('LifePerSecondCost') or 0,1))
