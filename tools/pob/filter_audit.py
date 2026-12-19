"""Replay ordinary endgame drops against the merged PoE2 filter before installation."""
from collections import defaultdict
from functools import lru_cache
import json
import math
import operator
from pathlib import Path
import re

comparisons={'=':operator.eq,'==':operator.eq,'>=':operator.ge,'<=':operator.le,'>':operator.gt,'<':operator.lt}
grades=['Normal','Magic','Rare','Unique']
premium_sounds={6:'PlayAlertSound 6 300',10:'PlayAlertSound 10 300',9:'PlayAlertSound 9 300'}
tones={'atlas-ding-v1.mp3':8,'atlas-double-v1.mp3':10,'atlas-crown-v1.mp3':9,'卡兰德的魔镜.mp3':9}
classes={'UniqueJewels':'Jewels','UniqueCharms':'Charms','UniqueSanctumRelics':'Relics',
         'PrecursorTablets':'Tablet','UniqueTablets':'Tablet','LineageSupportGems':'Support Gems',
         'Runes':'Augment','SoulCores':'Augment','Idols':'Augment','Fragments':'Map Fragments'}


@lru_cache(maxsize=2)
def class_index(path,stamp):
    if not stamp:return {}
    return {row['name']:re.sub('_(?:int|dex|str).*','',row['group']).replace('_',' ')
            for row in json.loads(path.read_bytes()) if row.get('kind')=='base' and row.get('group')}


def item_class(name,category,index):
    if name.startswith('Omen of '):return 'Omen'
    if 'Reliquary Key' in name:return 'Vault Keys'
    if name=='Expedition Logbook':return name
    return classes.get(category,index.get(name,'Stackable Currency'))


def parse_conditions(text):
    """Index exact names. Broad rules remain in source order including Continue chains."""
    indexed=defaultdict(list)
    for position,block in enumerate(re.split(r'(?m)(?=^(?:Show|Hide|Minimal)\b)',text)):
        lines=[line.split('#',1)[0].strip() for line in block.splitlines()]
        if not lines or lines[0] not in ('Show','Hide','Minimal'):continue
        names=None
        conditions=[]
        alerts=[]
        for line in lines[1:]:
            if not line or line.startswith(('Set','Disable','Enable','PlayEffect','Minimap','Continue')):continue
            if line.startswith(('PlayAlertSound','CustomAlertSound')):
                alerts.append(line)
                continue
            field,_,arg=line.partition(' ')
            if field in ('BaseType','Class'):
                values=re.findall('"([^"]+)"',arg)
                if field=='BaseType' and arg.startswith('=='):names=values
                else:conditions.append((field,operator.contains if arg.startswith('==') else substring,values))
            elif field=='Rarity' and arg[0] not in '<>':
                conditions.append((field,operator.contains,arg.split()))
            elif arg in ('True','False'):
                conditions.append((field,operator.eq,arg=='True'))
            elif field=='Rarity':
                sign,rarity=arg.split()
                conditions.append(('grade',comparisons[sign],grades.index(rarity)))
            else:
                number=re.fullmatch(r'(==|>=|<=|>|<|=)?\s*(\d+)',arg)
                if not number:
                    # No explicit modifiers, special flags or quest states in these samples.
                    conditions.append(('unsupported',operator.eq,True))
                else:conditions.append((field,comparisons[number[1] or '='],int(number[2])))
        rule=(position,lines[0],conditions,alerts,'Continue' in lines)
        for name in names or ['']:indexed[name].append(rule)
    return indexed


def substring(value,choices):
    return any(choice in value for choice in choices)


def matches(condition,item):
    field,compare,expected=condition
    actual=item.get(field,False)
    return compare(expected,actual) if compare is operator.contains else compare(actual,expected)


def first_hit(rules,item):
    sounds=[]
    for _,action,checks,alerts,continues in rules:
        if all(matches(check,item) for check in checks):
            sounds.extend(alerts)
            if not continues:return action,sounds
    return 'Default',sounds


def alert_tier(sound):
    if sound.startswith('PlayAlertSound'):return int(sound.split()[1])
    return next((tier for filename,tier in tones.items() if filename in sound),0)


def value_band(price,divine):
    ratio=price/divine+1e-10
    return 9 if ratio>=50 else 10 if ratio>=5 else 6 if ratio>=1 else 0


def repair_block(item,lower,upper,quantity,end,cap,band,folder,local_audio):
    """Limit a correction to one variant. Leave crafted and exceptional gear untouched."""
    name=item['BaseType']
    if not re.fullmatch(r"[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ '’,:()\-]{0,119}",name):
        raise ValueError('Unsafe repair name')
    lines=['Show',f'    BaseType == "{name}"']
    if item['Rarity']=='Unique' or lower or item['Class']=='Tablet':lines.append('    Rarity '+item['Rarity'])
    if item['GemLevel']:lines.append('    GemLevel '+str(item['GemLevel']))
    if lower:
        lines.append('    ItemLevel >= '+str(lower))
        if upper<100:lines.append('    ItemLevel <= '+str(upper))
    if lower or item['Rarity']=='Unique':
        lines.extend(['    Corrupted False','    Mirrored False','    Quality <= 20','    Sockets 0'])
    if quantity>1:lines.append('    StackSize >= '+str(quantity))
    if end<cap:lines.append('    StackSize <= '+str(end))
    if band:
        colour={6:'Purple',10:'Red',9:'Pink'}[band]
        lines.extend(['    SetFontSize 45','    SetTextColor 255 255 255','    SetBackgroundColor 83 21 117',
                      '    PlayEffect '+colour,'    MinimapIcon 0 '+colour+' Star'])
        tone={9:'crown',10:'double'}.get(band)
        filename=f'atlas-{tone}-v1.mp3'
        if local_audio and tone and (folder/'音效'/filename).is_file():
            lines.append(f'    CustomAlertSound "音效\\{filename}" 300')
        else:lines.append('    '+premium_sounds[band])
    else:lines.extend(['    SetFontSize 42','    SetBorderColor 52 134 125','    SetTextColor 175 220 213'])
    lines.append('    DisableDropSound True')
    return '\n'.join(lines)+'\n\n'


def inspect_filter(text,payload,folder,local_audio):
    rows=payload['audit_rows']
    if not rows or len(rows)>12000:raise ValueError('Missing filter audit samples')
    divine=payload.get('divine_price')
    if not divine or not math.isfinite(divine) or divine<=0:raise ValueError('Missing Divine price')
    threshold=min(divine,payload['thresholds'][1])
    retired=set(payload.get('retired_bases',[]))
    lookup=Path(__file__).resolve().parents[2]/'.local-pob/codex-db/effects-preview.json'
    index=class_index(lookup,lookup.stat().st_mtime_ns if lookup.exists() else None)
    rules=parse_conditions(text)
    repairs=[]
    report={'checks':0,'hidden':0,'alerts':0,'skipped':0,'examples':[]}
    for row in rows:
        name,category,rarity,gem,price,sound_price,cap,*bounds=row
        if name in retired:
            report['skipped']+=1
            continue
        reference=category=='Reference' and price==sound_price==0 and cap==1
        if not reference and not (math.isfinite(price) and 0<=sound_price<=price and price>0 and cap in (1,1000,5000)):
            raise ValueError('Invalid filter audit quote')
        lower,upper=bounds or (0,0)
        if not (type(gem) is int and 0<=gem<=20 and type(lower) is int and type(upper) is int and 0<=lower<=upper<=100):
            raise ValueError('Invalid filter audit variant')
        rarity=rarity or 'Normal'
        item=dict(BaseType=name,Class=item_class(name,category,index),Rarity=rarity,grade=grades.index(rarity),
                  GemLevel=gem,ItemLevel=lower or 83,Quality=0,Sockets=0,AreaLevel=80,Height=1,Width=1,
                  UnidentifiedItemTier=1,Identified=rarity=='Normal')
        specific=rules[name]
        # Only consult the broad base rules after all earlier exact matches fail.
        candidates=specific
        broad=rules['']
        edges={1,cap+1}
        if cap>1:
            for factor in (threshold/divine,1,5,50):
                edge=math.ceil(divine*factor/sound_price-1e-10) if sound_price else cap+1
                if 1<edge<=cap:edges.add(edge)
            for _,_,checks,_,_ in specific:
                for field,sign,value in checks:
                    if field=='StackSize' and 1<=value<=cap:
                        edges.add(value)
                        edges.add(value+1)
        ordered=sorted(edges)
        if broad and specific:
            candidates=[rule for rule in specific if rule[0]<broad[0][0]]
        merged=None
        for start,end in zip(ordered,ordered[1:]):
            item['StackSize']=start
            action,sounds=first_hit(candidates,item)
            if action=='Default' and broad:
                if merged is None:merged=sorted(specific+broad,key=lambda rule:rule[0])
                action,sounds=first_hit(merged,item)
            report['checks']+=1
            target=value_band(sound_price*start,divine)
            high=reference or bool(target) or price*start>=threshold-1e-9
            hidden=high and action!='Show'
            actual=alert_tier(sounds[0]) if sounds else 0
            custom=name in (payload.get('audio_overrides') or {}) and start==1 and not lower
            premium=actual if actual in (6,8,9,10) else 0
            low_fallback=(price*start<threshold and sounds and sounds[0].startswith('PlayAlertSound')
                          and len(sounds[0].split())>2 and int(sounds[0].split()[-1])==300)
            wrong=len(sounds)>1 or (not custom and (premium!=target or low_fallback))
            if not (hidden or wrong):continue
            if len(repairs)>=128:raise ValueError('Large market mismatch')
            report['hidden' if hidden else 'alerts']+=1
            if len(report['examples'])<8:report['examples'].append([name,start,'hidden' if hidden else 'sound'])
            repairs.append(repair_block(item,lower,upper,start,end-1,cap,target,folder,local_audio))
    return repairs,report


def audit_and_repair(text,payload,folder,local_audio):
    repairs,report=inspect_filter(text,payload,folder,local_audio)
    if not repairs:return text,report
    head,separator,body=text.partition('\nShow')
    if not separator:raise ValueError('No safe point to repair')
    fixed=head+'\n# Atlas verified value corrections\n'+''.join(repairs)+'Show'+body
    remaining,_=inspect_filter(fixed,payload,folder,local_audio)
    if remaining:raise ValueError('Market repair failed recheck')
    return fixed,report
