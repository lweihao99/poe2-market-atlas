"""Read public PoE 2 Wiki revisions and PoB2 metadata as inert text only."""
import hashlib
import html
import json
import re
import time
from urllib.parse import urlencode

from season_trials import download

wiki_url='https://www.poe2wiki.net/w/api.php'
pob_url='https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/master/src/Data/ModItemExclusive.lua'
day=86400
max_age=7*day

def clean_name(value):
    return ' '.join(value.replace('’',"'").replace('_',' ').split()).casefold()

def read_cache(path):
    try:
        data=json.loads(path.read_text(encoding='utf8'))
        return data if isinstance(data,dict) else {}
    except (OSError,ValueError):
        return {}

def save_cache(path,packet):
    temp=path.with_suffix('.next')
    temp.write_text(json.dumps(packet,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    temp.replace(path)

def parse_pob(source):
    # The generated file is never executed. Only the leading stat strings are used.
    mods={}
    for line in source.splitlines():
        match=re.match(r'\s*\["([A-Za-z0-9_]+)"\] = \{ affix = "[^"]*", (.*?), statOrder = ',line)
        if not match:continue
        effects=re.findall(r'"([^"\\]{1,400})"',match[2])
        if effects:mods[match[1]]=effects
    return mods

def parse_page(page,allowed):
    title=page.get('title','')
    if not isinstance(title,str) or page.get('ns')!=0 or clean_name(title) not in allowed or not page.get('revisions'):return None
    revision=page['revisions'][0]
    code=revision['slots']['main']['content']
    if not isinstance(revision.get('revid'),int) or not isinstance(code,str) or len(code)>350000:return None
    code=re.sub(r'<!--.*?-->','',code,flags=re.S)
    attrs=dict(re.findall(r'(?m)^\|\s*(name|base_item|rarity_id|(?:explicit|implicit|enchant)\d+)\s*=[ \t]*([^\n|{}]+)',code))
    attrs={key:val.strip() for key,val in attrs.items()}
    if attrs.get('rarity_id')!='unique' or clean_name(attrs.get('name',''))!=clean_name(title) or not attrs.get('base_item'):return None
    sections=re.findall(r'(?ims)^==[ \t]*(?:Mechanics|Mechanics and interactions|Interactions)[ \t]*==[ \t]*\n(.*?)(?=^==[^=]|\Z)',code)
    mechanics='\n'.join(sections).split('{{Item acquisition')[0].strip()
    ids=[value for key,value in attrs.items() if re.fullmatch(r'(?:explicit|implicit|enchant)\d+',key) and re.fullmatch(r'[A-Za-z0-9_]+',value)]
    return dict(title=title,base=attrs['base_item'],rev=revision['revid'],timestamp=revision.get('timestamp',''),ids=ids,body=mechanics[:6000])

def refresh_sources(folder,unique,stop,now,fetch=download,release=""):
    path=folder/'effect-sources.json'
    cache=read_cache(path)
    if release and cache.get('release',release)!=release:cache={}
    if release:cache['release']=release
    names=sorted({item['name'] for item in unique if item.get('name') and not re.search(r'[|#\r\n]',item['name'])})
    wanted={clean_name(name) for name in names}
    pages={key:value for key,value in cache.get('pages',{}).items() if key in wanted}
    cache['pages']=pages
    if not 0<=now-cache.get('pob_at',0)<day:
        try:
            mods=parse_pob(fetch(pob_url,6500000))
            if len(mods)>=1500:cache.update(mods=mods,pob_at=now)
        except (OSError,ValueError):pass
    pending=[name for name in names if not 0<=now-pages.get(clean_name(name),{}).get('checked',0)<day]
    for start in range(0,len(pending),20):
        if stop.wait(2):raise InterruptedError()
        group=pending[start:start+20]
        allowed={clean_name(name) for name in group}
        params=dict(action='query',format='json',formatversion=2,prop='revisions',rvslots='main',
                    rvprop='ids|timestamp|content',titles='|'.join(group),maxlag=5)
        try:
            reply=json.loads(fetch(wiki_url+'?'+urlencode(params),6500000))
            if not isinstance(reply,dict) or 'error' in reply or 'continue' in reply:break
            valid={}
            for page in reply['query']['pages']:
                key=clean_name(page['title'])
                if key not in allowed:continue
                entry=parse_page(page,allowed)
                if entry or page.get('missing') or page.get('revisions'):
                    valid[key]=dict(entry or {},checked=now)
            if not valid:break
            pages.update(valid)
        except (OSError,ValueError,TypeError,KeyError,IndexError,AttributeError):break
    cache['pending']=sum(not 0<=now-pages.get(key,{}).get('checked',0)<day for key in wanted)
    if not 0<=now-cache.get('pob_at',0)<day:cache['pending']+=1
    save_cache(path,cache)
    return cache['pending']

def normalize_stat(value):
    return ' '.join(value.casefold().replace('—','-').replace('–','-').replace('’',"'").split())

def plain_text(markup):
    value=re.sub(r'<ref\b[^>]*(?:/>|>.*?</ref>)','',markup,flags=re.I|re.S)
    value=re.sub(r'\[\[(?:[^\[\]|]+\|)?([^\[\]]+)\]\]',r'\1',value)
    value=re.sub(r'\{\{(?:c\|mod|il|sl)\|([^{}|]+)\}\}',r'\1',value)
    return html.unescape(value.replace("'''","").replace("''",""))

# A translated summary is valid only while its stat and the corresponding wiki evidence still match.
def translated_note(mod,body):
    if mod=='UniqueDivineFlight1' and 'Divine Flight: This modifier causes the wearer to visually float' in body and 'It does not have any other functional effects.' in body:
        return '神圣斗魄','只改变角色外观，让角色看起来悬浮，没有额外战斗效果。翻滚加速和防卫来自这双鞋的其他词缀。'
    if mod=='UniqueDuplicatesRingStats1' and 'mimics the stats provided by the opposite ring slot, including enchantments.' in body:
        note='复制另一侧戒指提供的属性，包括附魔。'
        if 'cannot copy a socket or any items within a socket' in body:note+='不会复制插槽和槽内物品。'
        if "cannot reflect another Kalandra's Touch" in body:note+='两枚相同的传奇戒指不能互相复制。'
        return '映射另一枚戒指',note
    if mod=='UniqueDodgeRollAvoidAllDamage1' and 'to avoid enemy hits which usually cannot be avoided. It does not prevent damage over time effects.' in body:
        return '闪避翻滚回避所有击中','翻滚能避开通常无法回避的敌人击中。持续伤害仍然生效。'
    if mod in ('UniqueJewelAlternateTreeInRadiusKalguur','UniqueJewelAlternateTreeInRadiusAbyssal') and 'The seed determines what the notable passives in radius will transform into, and the name determines what keystone passives in radius will transform into.' in body:
        return '','珠宝的数字决定范围内的中型天赋如何变化，人物名决定核心天赋如何变化。比较时要同时看数字和名字。'
    if mod=='UniquePerandusArrows1' and all(part in body for part in (
        'Crescendo Arrows Chain 6 additional times.', 'Splinter Arrows Split towards 6 targets.',
        'Reversing Arrows Pierce all targets and Return to you.',
        'Critical Hit Chance with Diamond Arrows is Lucky with 60% increased Critical Damage Bonus.',
        'Enemies killed by Covetous Arrows drop items with 600% increased Rarity.',
        'Blunt Arrows cause 600% increased Stun Buildup.')):
        return '每支射出的箭都是渐强、裂片、回转、金刚、贪婪或钝击箭矢',(
            '渐强　额外连锁 6 次\n裂片　分裂射向 6 个目标\n回转　穿透所有目标后返回\n'
            '金刚　暴击率判定幸运，暴击伤害加成提高 60%\n贪婪　击杀时物品稀有度提高 600%\n钝击　晕眩累积提高 600%')
    if mod=='UniqueEverlastingSacrifice1' and 'When you reach full Energy Shield, Sacrifice all Energy Shield to gain +5% to all Maximum Resistances for 4 seconds.' in body:
        return '永恒献祭','能量护盾回满时献祭全部能量护盾，获得 +5% 全部抗性上限，持续 4 秒。'
    if mod=='UniqueCannotBlock1' and 'Even while using the Raise Shield skill granted by the shield, the player cannot block.' in body:
        return '无法格挡','格挡几率为零，即使使用盾牌自带的架盾技能也无法格挡。'
    if mod=='CorruptedMagicJewelModEffectUnique__1' and 'only affects corrupted magic regular (not time-lost) jewels in a jewel socket in the passive skill tree. It does not affect jewels socketed to equipment and Sinister Jewel Sockets.' in body:
        return '','只强化天赋树常规珠宝槽内已腐化的魔法珠宝。时光珠宝、装备内的珠宝和特殊的 Sinister 珠宝槽不生效。'
    if mod=='UniqueDisableChestSlot1' and 'Disables the equipped body armour even if the attribute requirements to equip The Bringer of Rain are not satisfied.' in body:
        return '不能使用胸甲','即便属性不足以装备这顶头盔，已装备的胸甲仍会失效。'

def extract_notes(row,page,mods):
    stats={normalize_stat(x):x for line in row['lines'] for x in line.split(' · ')}
    body=plain_text(page['body'])
    if re.search(r'\{\{\s*(?:disputed|outdated|unverified|verification needed|verify|stub|needs testing)\b',body,re.I):return [],False
    verified={}
    notes=[]
    for mod in page['ids']:
        values=mods.get(mod,[])
        if not values or not all(normalize_stat(value) in stats for value in values):continue
        for value in values:verified[normalize_stat(value)]=mod
        summary=translated_note(mod,body)
        if summary:
            zh,note=summary
            notes.append(dict(term=values[0],zh=zh,body=note,mod=mod,translated=True))
    # Future stats with no hand-written translation: accept only labelled, whole short definitions.
    remaining=24
    for line in body.splitlines():
        label,sep,note=line.strip(' *').partition(': ')
        key=normalize_stat(label)
        if not sep or key not in stats or any(normalize_stat(n['term'])==key for n in notes):continue
        if not re.fullmatch(r"[\w ()'’%,+./!?–—-]{12,260}\.",note) or re.search(r'\b(?:TBA|TBD|TODO|unconfirmed|unknown|possibly|probably|legacy|untested|https?)\b',note,re.I):continue
        if key=='extra gore' and note=='This modifier grants the cosmetic effect of the Extra Gore microtransaction. It has no gameplay effects.':
            notes.append(dict(term=stats[key],zh='更明显打击效果',body='只增加命中时的视觉特效，不改变伤害或其他战斗数值。',translated=True))
        elif key in verified and len(note.split())<=remaining:
            mod=verified[key]
            digest,zh,summary=reviewed.get(mod,(None,'',''))
            translated=digest==hashlib.sha256(note.encode()).hexdigest()[:20]
            notes.append(dict(term=stats[key],zh=zh if translated else '',body=summary if translated else note,mod=mod,translated=translated))
            remaining-=len(note.split())
    return notes,bool(verified)

def enrich_effects(folder,rows,now=None):
    now=now or time.time()
    cache=read_cache(folder/'effect-sources.json')
    if not 0<=now-cache.get('pob_at',0)<max_age:return
    for row in rows:
        if row.get('kind')!='unique':continue
        key=clean_name(row['name'])
        page=cache.get('pages',{}).get(key)
        if not page or not page.get('body') or not 0<=now-page['checked']<max_age:continue
        if clean_name(page['title'])!=key or clean_name(page['base'])!=clean_name(row.get('base','')):continue
        notes,verified=extract_notes(row,page,cache.get('mods',{}))
        if not notes and (not verified or len(page['body'])<45 or not re.search(r'[a-z]{3} [a-z]{3,} .{8,}\.',page['body'])):continue
        row['wiki_rev']=page['rev']
        if notes:row['mechanics']=notes


# Reviewed summaries are tied to the exact English explanation, never to its position.
reviewed={
    'UniqueLocalPhysicalDamageAddedAsEachElement1':('7f9e783d7c549ec06ce4','使用此武器的攻击获得等同于 100% 物理伤害的额外每种元素伤害',
        '火焰、冰霜、闪电各自额外获得相当于物理伤害 100% 的伤害。'),
    'UniqueGlobalElementalGemLevel1':('56b1d950f03d8e9f1988','所有元素技能等级 +(2—4)',
        '有火焰、冰霜或闪电宝石标签的技能都能获得等级加成。'),
    'UniqueLocalPoisonOnHit1':('fa338c5bcf4e51381ab3','此武器击中时必定使目标中毒',
        '适用于使用这把武器的所有攻击，中毒几率为 100%。'),
    'UniqueFullManaThreshold1':('58dce63d44c166e7818a','达到或高于魔力上限的 90% 时将你视作满魔',
        '魔力达到该门槛就能享受要求满魔的属性加成。'),
    'UniqueCriticalStrikesCannotBeRerolled1':('a3ecbc7e423474cc1ba2','你的暴击率不能被重置',
        '影响暴击率的幸运判定会失效，Forced Outcome 也无法重掷暴击率。'),
    'UniqueElementalPenetrationBelowZero1':('cec78de603c75fbea6eb','你的击中可以穿透元素抗性，最多降低至 -50%',
        '元素穿透通常只能降至 0%，该效果允许穿透至 -50%。'),
    'UniqueImmobiliseThreshold1':('5abe671d4fcf8c2a44bb','积蓄至 50% 时使敌人不可移动，而非 100%',
        '重度晕眩、定身、冻结和触电只需要积蓄到一半就能触发。'),
    'UniqueRandomMovementVelocityOnHit1':('88c25d28899b16ce7b53','被击中时移动速度提高0% - 40%，直到被再次击中',
        '每次被击中都会重新随机决定移速加成，范围为 0% 到 40%。'),
    'UniqueDodgeRollPhasing1':('ba5ba9ada157a10714bb','闪避翻滚可穿越敌人',
        '翻滚期间不会被敌人的碰撞体挡住。'),
    'UniquePhysicalDamageTakenPercentToReflect1':('64a409b94128090121b9','受到近战物理伤害的 250% 会反射给攻击者',
        '这种反射伤害不属于荆棘，荆棘词缀无法提高它。'),
    'UniquePowerChargeOnHit1':('4d403ef511bb1a8f2572','击中时有 20% 的几率获得暴击球',
        '同一次技能使用即使多次击中，也最多通过这条词缀获得一个暴击球。'),
    'UniqueIronGrip1':('bdbe4508aeea94c3154a','钢铁之握',
        '每 2 点力量使投射物攻击伤害提高 1%，同时失去力量固有的生命上限加成。'),
    'UniqueDamageRemovedFromManaBeforeLife1':('ec7e46eed70807510ac8','50% 的伤害优先从魔力扣除',
        '无法与 Mind Over Matter 的效果叠加。'),
    'UniqueThornsOnAnyHit1':('4525f53efc9687954134','荆棘可以反击所有击中',
        '敌人的非近战击中也能触发荆棘，但敌人的荆棘伤害除外。'),
    'UniqueLightningFreezes1':('75f538ccbca5a56bc226','击中造成的闪电伤害作用于冻结积蓄，而非感电几率',
        '闪电伤害可以积蓄冻结，但不会因此施加冰缓。'),
    'UniqueElementalDamageConvertToChaos1':('280b4a5483bc278feddd','元素伤害的 100% 转化为混沌伤害',
        '技能自身转化产生的元素伤害也可以继续转为混沌伤害。'),
    'UniqueEnemiesIgniteChaosDamage1':('60b0702de5aa7d14755c','你施加的点燃造成混沌伤害而非火焰伤害',
        '点燃改为造成混沌持续伤害。这个变化不按伤害转化机制处理。'),
    'UniqueMaximumPhysicalReductionOverride1':('8037031734ced226040b','物理伤害上限减免为 50%',
        '护甲和百分比物理伤害减免合计最多减免 50%。其他物理伤害缓解方式不受这个上限影响。'),
}
