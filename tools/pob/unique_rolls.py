"""Exact local roll matching and conservative, non-additive stash guidance."""
import datetime
import re
import unicodedata
from functools import lru_cache

number=r'[+-]?\d{1,8}(?:\.\d{1,6})?'
interval=re.compile(r'\(('+number+r')-('+number+r')\)')
translation=str.maketrans('—–−~～','-----')

def normalize(line):
    text=unicodedata.normalize('NFKC',line).casefold().translate(translation)
    text=''.join(text.split()).replace('·','').replace('’',"'")
    return re.sub(r'\+(?=[0-9(#])','',text)

def bounds_of(text):
    return [sorted((float(a),float(b))) for a,b in interval.findall(text)]

# Rule labels describe utility, never a currency amount or an observed sale.
labels=[
 ('left equipped ring','左戒加成'),('right equipped ring','右戒加成'),
 ('return if they pierced','归返门槛'),('fewer enemies','包围减免'),
 ('faster dodge roll','翻滚速度'),('gain guard','翻滚防卫'),('seconds to cooldown','冷却时间'),
 ('totem placement','图腾放置'),('totems gain fire thorns','图腾荆棘'),('totems ignite','图腾点燃'),
 ('charges per second','每秒充能'),('flask life recovery','药剂回复'),('charm slots','咒符位'),
 ('charm charges used','咒符消耗减免'),('charm charges gained','咒符获取减益'),
 ('adds .* physical damage','物理点伤'),('adds .* fire damage','火焰点伤'),('adds .* cold damage','冰冷点伤'),
 ('adds .* lightning damage','闪电点伤'),('attack speed','攻速'),('cast speed','施法速度'),
 ('movement speed','移速'),('rarity of items','稀有度'),('level of .*skills','技能等级'),
 ('critical hit chance','暴击率'),('critical damage bonus','暴伤'),('physical damage','物理伤害'),
 ('spell damage','法术伤害'),('elemental damage','元素伤害'),('maximum elemental resistances','元素抗上限'),
 ('all elemental resistances','全元素抗'),('fire resistance','火抗'),('cold resistance','冰抗'),
 ('lightning resistance','电抗'),('chaos resistance','混沌抗'),('to spirit','精魂'),
 ('all attributes','全属性'),('mana regeneration','回魔'),('recouped as life','生命吸纳'),('recouped as mana','魔力吸纳'),
 ('maximum mana','魔力'),('to strength','力量'),('to dexterity','敏捷'),('to intelligence','智慧'),
 ('companion.*maximum life','伙伴生命'),('deflected hits.*companion','伙伴分摊'),('maximum life','生命'),
 ('armour and energy shield','护甲护盾'),('evasion and energy shield','闪避护盾'),('energy shield','护盾'),
 ('stun threshold','晕眩门槛'),('increased armour','护甲'),('increased evasion','闪避')]
combos=[
 ('每孔精魂','每孔全元素抗','每孔精魂与全抗'),('左戒加成','右戒加成','双戒增幅'),('翻滚速度','翻滚防卫','翻滚与防卫'),
 ('物理点伤','攻速','物理输出'),('火焰点伤','攻速','火焰输出'),('冰冷点伤','攻速','冰冷输出'),
 ('闪电点伤','攻速','闪电输出'),('攻速','归返门槛','攻速与归返'),('暴击率','暴伤','双暴'),
 ('稀有度','精魂','寻宝与精魂'),('精魂','生命','精魂与生命'),('精魂','全元素抗','精魂与全抗'),
 ('护甲','元素抗上限','高甲与低抗性惩罚'),('冷却时间','护盾','冷却与护盾'),
 ('魔力','回魔','魔力续航'),('药剂回复','每秒充能','药剂续航'),('图腾点燃','图腾荆棘','图腾伤害'),
 ('技能等级','施法速度','施法输出'),('生命','全元素抗','生命与全抗'),('闪避护盾','全元素抗','双防与全抗'),
 ('伙伴生命','伙伴分摊','伙伴防护'),('力量','敏捷','双属性')]

def describe(english,local):
    text=english.casefold()
    stat=interval.sub('#',normalize(english))
    common={
        '#liferegenerationpersecond':'生命再生','#toaccuracyrating':'命中值','#toevasionrating':'闪避',
        '#toarmour':'护甲','#%increasedblockchance':'格挡率','#to#physicalthornsdamage':'物理荆棘',
        'gain#lifeperenemykilled':'击杀回生命','gain#manaperenemykilled':'击杀回魔',
        'leeches#%ofphysicaldamageaslife':'生命偷取','leeches#%ofphysicaldamageasmana':'魔力偷取',
        '#%increasedstunbuildup':'晕眩累积','minionsdeal#%increaseddamage':'召唤物伤害',
        '#%increasedspirit':'精魂','#%increasedcooldownrecoveryrate':'冷却回复',
        '#%increasedflaskchargesgained':'药剂充能','#%increasedchancetoshock':'感电几率',
        'adds#to#chaosdamage':'混沌点伤','#%increasedareaofeffect':'范围',
        '#%ofdamagetakenrecoupedaslife':'生命吸纳','#%ofdamagetakenrecoupedasmana':'魔力吸纳',
        '#%increasedenergyshieldrechargerate':'护盾充能','#%tofireandcoldresistances':'火冰抗',
        '#%tocoldandlightningresistances':'冰电抗','#%tofireandlightningresistances':'火电抗',
        '#%increasedarmour,evasionandenergyshield':'护甲闪避护盾'}
    if stat in common:return common[stat],1
    if stat=='#%reducedattackspeed':return '攻速惩罚',-1
    local=local.translate(translation)
    label=next((name for pattern,name in labels if re.search(pattern,text)),None)
    if 'per socket filled' in text and label:label='每孔'+label
    if not label:
        title=interval.sub('',local).strip(' +-%')
        return title[:16]+('…' if len(title)>16 else ''),0
    if label in ('冷却时间','归返门槛','咒符获取减益'):return label,-1
    if label=='咒符消耗减免':return label,1
    if 'reduced rarity' in text:return '稀有度减益',-1
    if re.search(r'hits against you|resistance modifier|allies in your presence|minions (?:have|regenerate)|^attacks |of maximum mana|chance to avoid|taken as|also applies|chance for|damage taken|lose |sacrifice|cost|leech|instead|you take|while |per [0-9]|less |reduced |of your |on kill|enemies |as extra|grants .*allies',text):
        if label not in ('包围减免','图腾点燃','伙伴分摊'):return interval.sub('',local).strip(' +-%')[:17],0
    return label,1

def templates(row,tw_lines,mods=None):
    # Reordering across language versions is common. Join only on a unique
    # range signature, or a full matching sequence for repeated intervals.
    records=[]
    english=row.get('lines',[])
    languages=[english,row.get('cn',[]),tw_lines]
    for lines in languages:
        for index,line in enumerate(lines):
            raw=normalize(line)
            bounds=bounds_of(raw)
            if not bounds or len(bounds)>3 or any(a==b for a,b in bounds) or len(raw)>280:continue
            equivalents=[]
            for other in languages:
                candidates=[v for v in other if bounds_of(normalize(v))==bounds]
                if len(candidates)==1:equivalents.append(candidates[0])
                elif len(other)==len(lines) and all(bounds_of(normalize(a))==bounds_of(normalize(b)) for a,b in zip(lines,other)):
                    equivalents.append(other[index])
                else:equivalents.append('')
            en,cn,_=equivalents
            label,direction=describe(en,cn or line)
            if not en:label,direction=describe('',line)
            stat=interval.sub('#',normalize(en))
            row_data=dict(raw=raw,label=label,direction=direction,stat=stat,bounds=bounds)
            if row_data not in records:records.append(row_data)
    if row.get('slug')=='Morior_Invictus':
        for name,lines in (mods or {}).items():
            if 'PerSocketable' not in name:continue
            for line in lines:
                if 'per Socket filled' not in line or not interval.search(line):continue
                records.extend(templates(dict(lines=[line]),[]))
                if 'to Spirit per' in line or 'all Elemental Resistances per' in line:
                    for raw in ('每个已填充的插槽','每个已填入的插槽','每個已填滿的插槽','每個已填入的插槽'):
                        for suffix in (['精魂'] if 'Spirit' in line else ['% 所有元素抗性','% 全元素抗性']):
                            records.extend(templates(dict(lines=[line],cn=[raw+interval.search(line)[0]+suffix]),[]))
    return records

@lru_cache(maxsize=1024)
def pattern(raw):
    parts=interval.sub('\x00',raw).split('\x00')
    return re.compile(('('+number+')').join(map(re.escape,parts)))

def copy_lines(item_text):
    chunks=re.split(r'(?m)^\s*-{6,}\s*$',item_text[:30000],maxsplit=30)
    for line in '\n'.join(chunks[1:]).splitlines()[:160]:
        if not 1<=len(line)<=400:continue
        text=normalize(line)
        implicit=text.endswith(('(implicit)','(固定)','(固定词缀)','(固定詞綴)','(基底)'))
        text=re.sub(r'\((?:implicit|固定|固定词缀|固定詞綴|基底|explicit|外显|外顯)\)$','',text)
        if re.search(r'\((?:rune|enchant|scourge|augmented|符文|附魔|增幅|腐化|socketed)\)$',text):continue
        yield interval.sub('',text),implicit

def variants(rule):
    yield rule['raw'],1
    if len(rule['bounds'])!=1 or not rule['bounds'][0][0]<0<rule['bounds'][0][1]:return
    for old,new in (('reduced','increased'),('降低','提高'),('減少','增加')):
        if old in rule['raw']:yield rule['raw'].replace(old,new),-1

def evaluate(rule,values):
    positions=[(value-a)/(b-a) for value,(a,b) in zip(values,rule['bounds'])]
    if rule['direction']<0:positions=[1-p for p in positions]
    score=sum(positions)/len(positions)
    if not rule['direction']:grade='区间位置'
    elif min(positions)==1:grade='满值'
    elif score>=.8:grade='高档'
    elif score>=.4:grade='中档'
    else:grade='低档'
    unit='%' if ')%' in rule['raw'] else ''
    actual=' / '.join(f'{v:g}{unit}' for v in values)
    ranges=' / '.join(f'{a:g}～{b:g}{unit}' for a,b in rule['bounds'])
    return dict(**rule,values=values,actual=actual,ranges=ranges,score=score,grade=grade)

def matched_lines(rules,lines):
    found={}
    outside=set()
    for line,implicit in lines:
        matches={}
        invalid=set()
        for rule in rules:
            for raw,sign in variants(rule):
                match=pattern(raw).fullmatch(line)
                if not match:continue
                values=[sign*float(v) for v in match.groups()]
                if any(not a<=v<=b for v,(a,b) in zip(values,rule['bounds'])):
                    invalid.add(rule['label'])
                    continue
                key=(rule['stat'] or raw,str(rule['bounds']))
                if implicit and rule['label']=='稀有度减益':continue
                matches[key]=evaluate(rule,values)
                if sign==-1:
                    matches[key].update(label=rule['label'].replace('减益','增益'),actual=f'{-values[0]:g}%')
                    matches[key]['inverted']=True
        if len(matches)==1:
            key,result=next(iter(matches.items()))
            if key in found and found[key]!=result:found[key]=None
            else:found[key]=result
        elif not matches:outside.update(invalid)
    return [r for r in found.values() if r],outside

def attach_market(rolls,signals):
    for roll in rolls:
        if len(roll['bounds'])!=1:continue
        for signal in sorted(signals,key=lambda s:-s['delta']):
            stat=normalize(signal['text']).removesuffix('(local)')
            limits=roll['bounds'][0]
            inverted=limits[0]==-limits[1] and 'reduced' in roll['stat'] and stat==roll['stat'].replace('reduced','increased')
            if signal['limits']!=limits or not (stat==roll['stat'] or inverted):continue
            value=roll['values'][0]*(-1 if inverted else 1)
            lo,hi=signal['bounds']
            left,right=signal['inclusive']
            hit=(lo<value or (left and lo==value)) and (value<hi or (right and value==hi))
            roll['market']=signal
            roll['hit']=hit
            roll['target']=('≤' if signal['band']=='low' else '≥')+f'{hi if signal["band"]=="low" else lo:g}'
            if inverted and not roll.get('inverted'):roll['target']='增幅'+roll['target']
            if '%' in stat:roll['target']+='%'
            break

def highlights(rolls):
    high={r['label'] for r in rolls if r['grade'] in ('高档','满值')}
    if any(r['label']=='稀有度减益' for r in rolls):
        high.discard('稀有度')
        if '稀有度减益' in high:high.add('稀有度')
    if '稀有度增益' in high:high.add('稀有度')
    paired=[r['label'] for r in rolls if r.get('hit')]
    if len(set(paired))>=2:return '多条命中高价组 · 建议单独查价'
    if {'火抗','冰抗','电抗'}<=high:return '三抗全高 · 建议单独查价'
    for first,second,tag in combos:
        if {first,second}<=high:return '搭配亮点 · '+tag+'双高'
    if paired:return '命中高价组偏好 · 建议单独查价'
    return ''

def priority(roll):
    label=roll['label']
    core=label in ('左戒加成','右戒加成','翻滚速度','翻滚防卫','冷却时间','归返门槛','攻速','精魂','技能等级',
                    '稀有度减益','稀有度增益','元素抗上限','物理点伤','图腾点燃','图腾荆棘','每秒充能','药剂回复','每孔精魂','每孔全元素抗')
    return (roll.get('hit',False),roll.get('market',{}).get('delta',0),core,bool(roll['direction']),roll['score'])

def market_note(roll):
    signal=roll['market']
    (a,n),(b,m)=signal['counts']
    date=datetime.datetime.fromtimestamp(signal['stamp']).strftime('%m-%d')
    return (f"{roll['label']} {roll['target']} · "+('命中' if roll['hit'] else '未达')+
            f"\n高价组 {a/n:.0%}（{a}/{n}） · 对照组 {b/m:.0%}（{b}/{m}） · {date}")

def analyze(entry,item_text,corrupt,signals):
    rules=entry.get('rolls',[])
    if not rules:return
    rolls,outside=matched_lines(rules,list(copy_lines(item_text)))
    if not rolls:
        if outside:return '实物超出原版范围 · 暂不评级',[['范围核对','可能有品质、腐化或版本差异，请按实物另查。']]
        if len(re.findall(r'(?m)^-{6,}\s*$',item_text))>=2:
            return '未匹配到原版浮动词缀 · 暂不评级',[['范围核对','可能是特殊版本、不同语言或词缀变更。请以实物为准。']]
        return
    if not corrupt:attach_market(rolls,signals)
    rolls.sort(key=priority,reverse=True)
    label='原版参考' if corrupt else '词缀档次'
    def short(roll):
        suffix='区间 '+f"{roll['score']:.0%}" if not roll['direction'] else roll['grade']
        if 'market' in roll:suffix+=' ★' if roll['hit'] else '（偏好'+roll['target']+'）'
        return f"{roll['label']} {roll['actual']} {suffix}"
    lines=[label+'　'+' · '.join(short(r) for r in rolls[:2])]
    combo=highlights(rolls) if not corrupt else ''
    if combo:lines.append(combo)
    if any(r.get('hit') for r in rolls[:2]) and '高价组' not in combo:lines.append('★ 高价组常见 · 建议单独查价')
    warnings=[]
    if outside:warnings.append('超出原版范围 · '+'、'.join(sorted(outside)[:2]))
    if any(r['label'] in ('冰抗','电抗','火抗') and r['values'][0]<0 for r in rolls):warnings.append('含负抗，留意降价风险')
    if corrupt:warnings.append('腐化结果需单独核价')
    if warnings:lines.append(warnings[0])
    details=[]
    for roll in rolls:
        score=roll['score']
        fraction=100 if score==1 else min(99,round(100*score))
        details.append(f"{roll['label']} {roll['actual']}〔{roll['ranges']}〕 {roll['grade']} {fraction}%")
    details+=warnings
    sections=[['已匹配 '+str(len(rolls))+' 条 · 原版区间','\n'.join(details)]]
    for roll in rolls:
        if 'market' in roll:
            sections.append(['MTM 挂单分组',market_note(roll)+'\n仅比较原版数值范围内的挂单占比，不代表成交价。'])
    return '\n'.join(lines),sections
