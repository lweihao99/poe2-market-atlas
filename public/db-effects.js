// Resolve the source's marked terms, never guessing from an arbitrary substring.
const aliases={
 '植物':'Plant_Skills_and_Overgrowth','溢出':'Surpassing_Chance','暴击击中':'Critical_Hits','扩散':'Spreading_Ailments',
 '重复':'Repeating_Skills','减速强度':'Slow_Magnitude_Modifier','晕眩':'Stun','格挡':'Block','捷':'Herald_Skills',
 '奉献':'Offering_Skills','风暴':'Storm_Skills','可复活':'Reviving_Minions','先驱高塔地图':'Precursor_Towers',
 '冻结积蓄':'Freeze','暴击法术伤害加成':'Critical_Damage_Bonus','元素抗性':'Resistances','冲刺':'Sprint',
 '奋威':'Rallying','强化攻击':'Empowered_Skills','德鲁伊之力':'Druidic_Prowess','过量累赘':'Overencumbered',
 '利维坦之铠':'Leviathan_Scales','狂野':'Feral','命定攻击暴击':'Inevitable_Critical_Hits','血井':'Bloodwell','史实':'Historic_Jewels',
 '榴弹':'Grenade_Skills','法术暴击伤害加成':'Critical_Damage_Bonus','格挡几率':'Chance_to_Block','overencumbrance':'Overencumbered',
 'lesser affinity':'Affinity_Modifier','moderate affinity':'Affinity_Modifier','greater affinity':'Affinity_Modifier',
 '浸血':'Blood-Soaked','远行者':'Wayfarer','怪物群首领':'Packleader','镶嵌宝石':'Bejewelled','准备姿态':'Ready_Stance',
 '风刃':'Wind_Blades','沙袭':'Sand-Ingrained','蔓生':'Plant_Skills_and_Overgrowth','双重分叉造成暴击':'Bifurcated_Critical_Hits',
 '护甲完全破损':'Armour_Break','完全破损':'Armour_Break','火焰灌注':'Elemental_Infusions','闪电灌注':'Elemental_Infusions','冰霜灌注':'Elemental_Infusions',
 'fire resistance':'Resistances','cold resistance':'Resistances','lightning resistance':'Resistances','chaos resistance':'Resistances',
 '物理':'Physical_Damage','火焰':'Fire_Damage','冰霜':'Cold_Damage','闪电':'Lightning_Damage','混沌':'Chaos_Damage',
 '元素':'Elemental_Damage_Types','元素伤害':'Elemental_Damage_Types','击中':'Hit_Damage','暴击率':'Critical_Hits','暴击几率':'Critical_Hits',
 '暴击球':'Charges','耐力球':'Charges','狂怒球':'Charges','闪避值':'Evasion','偏转值':'Deflect','触发':'Triggered_Skills',
 '能量护盾充能率':'Energy_Shield_Recharge_Rate','被腐化':'Corrupted_Items','威力值':'Monster_Power','被招架减益状态':'Parried',
 '装填':'Crossbow_Reloading','重新装填':'Crossbow_Reloading','弹药':'Crossbow_Ammunition_Skills','效果区域':'Area_of_Effect_Skills',
 '可重复':'Repeating_Skills','吟唱':'Channelling','火焰抗性上限':'Maximum_Resistances','冰霜抗性上限':'Maximum_Resistances',
 '闪电抗性上限':'Maximum_Resistances','元素抗性上限':'Maximum_Resistances','混沌抗性上限':'Maximum_Resistances',
 '火焰抗性':'Resistances','冰霜抗性':'Resistances','闪电抗性':'Resistances','混沌抗性':'Resistances',
 'physical':'Physical_Damage','fire':'Fire_Damage','cold':'Cold_Damage','lightning':'Lightning_Damage','chaos':'Chaos_Damage',
 'elemental':'Elemental_Damage_Types','elemental damage':'Elemental_Damage_Types','hit':'Hit_Damage','hits':'Hit_Damage',
 'critical hit chance':'Critical_Hits','power charge':'Charges','frenzy charge':'Charges','endurance charge':'Charges',
 'trigger':'Triggered_Skills','corrupted':'Corrupted_Items','evasion rating':'Evasion','deflection rating':'Deflect',
 'recouped':'Recoup','leeches':'Leech','leeched as life':'Life_Leech','ignited':'Ignite','blinded':'Blind',
 'rarity of items':'Item_Rarity','reload':'Crossbow_Reloading','sprinting':'Sprint','parried debuff':'Parried',
 'ancestrally boosted':'Ancestral_Boost','surpassing':'Surpassing_Chance','historic':'Historic_Jewels',
 'aoe':'Area_of_Effect_Skills','repeatable':'Repeating_Skills','ammunition':'Crossbow_Ammunition_Skills'
}
const contextual=[
 [/^灵魂$/,/吞噬|噬魂/,'Eaten_Souls'],
 [/^强化$/,/强化攻击/,'Empowered_Skills'],
 [/^大地震击$/,/护甲完全破损/,'Sundered_Armour'],
 [/^冻结$/,/被冻结|已冻结|冻结的敌人|冻结目标/,'Frozen','Freeze'],
 [/^(?:晕眩阈值|stun threshold)$/i,/敌人|怪物|enemy|enemies|monster/i,'Enemy_Stun_Threshold','Player_Stun_Threshold'],
 [/^(?:转化|convert(?:ed|s)?)$/i,/伤害|damage/i,'Damage_Conversion'],
 [/^(?:获得|额外|gain|extra)$/i,/(?:额外.*伤害|伤害.*额外|as extra)/i,'Damage_Gained_as_extra_X'],
 [/^(?:强度|magnitudes?)$/i,/减速|slow/i,'Slow_Magnitude_Modifier'],
 [/^(?:强度|magnitudes?)$/i,/增益|减益|buff/i,'Buff_Debuff_Magnitude'],
 [/^(?:粉碎|完全粉碎|fully broken|breaks?)$/i,/护甲|armour/i,'Armour_Break'],
 [/^(?:恶性|aggravate[sd]?)$/i,/流血|bleed/i,'Aggravated_Bleeding'],
 [/^(?:恶性|aggravate[sd]?)$/i,/点燃|ignite/i,'Aggravated_Ignite'],
 [/^(?:作用于|contributes?)$/i,/异常状态|点燃|中毒|流血|ailment|ignite|poison|bleed/i,'Damage_Contributing_to_Ailments']
]
const key_for=value=>String(value||'').trim().toLowerCase().replaceAll('’',"'")
const escape_effect=value=>String(value??'').replace(/[<>"'&]/g,key=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[key]))

export function effect_index(rows){
 const names=new Map(),keywords=new Map(),gems=new Map(),gem_names=new Map()
 function add(map,name,row){
  if(!name)return
  const key=key_for(name)
  if(!map.has(key))map.set(key,[])
  if(!map.get(key).includes(row))map.get(key).push(row)
 }
 for(const row of rows){
  if(row.kind==='keyword'){
   keywords.set(row.slug,row)
   for(const name of [row.name,row.zh])add(names,name,row)
  }else if(['skill','support'].includes(row.kind)){
   add(gems,row.slug,row)
   for(const name of [row.name,row.zh])add(gem_names,name,row)
  }
 }
 function lookup(word,line,context){
  if(word.startsWith('@')){
   const entries=gems.get(key_for(word.slice(1)))||[]
   return entries.length===1?entries[0]:entries.find(entry=>entry.kind==='skill')
  }
  const key=key_for(word)
  if(Object.hasOwn(aliases,key)&&keywords.has(aliases[key]))return keywords.get(aliases[key])
  const exact=names.get(key)
  if(exact?.length===1)return exact[0]
  if(exact?.length>1){
   const relevant=exact.filter(entry=>context.has(key_for(entry.name)))
   if(relevant.length===1)return relevant[0]
  }
  for(const [pattern,test,yes,no] of contextual){
   if(pattern.test(key)){
    const slug=test.test(line)?yes:no
    if(slug)return keywords.get(slug)
   }
  }
  if(/^[a-z ]{3,}$/.test(key)){
   const alternate=names.get(key.endsWith('s')?key.slice(0,-1):key+'s')
   if(alternate?.length===1)return alternate[0]
  }
 }
 // Older snapshots have no markup. Match full English words, longest phrase first.
 const first_word=new Map()
 for(const entry of keywords.values()){
  const term=key_for(entry.name)
  if(term.length<4)continue
  const first=term.split(' ')[0]
  if(!first_word.has(first))first_word.set(first,[])
  first_word.get(first).push(term)
 }
 for(const terms of first_word.values())terms.sort((a,b)=>b.length-a.length)
 function legacy_refs(line){
  const words=key_for(line).replace(/[^a-z0-9' ]+/g,' ').split(/\s+/)
  const refs=[]
  for(let i=0;i<words.length;i++){
   const match=first_word.get(words[i])?.find(term=>words.slice(i,i+term.split(' ').length).join(' ')===term)
   if(match){refs.push(match);i+=match.split(' ').length-1}
  }
  return refs
 }
 return function annotated_lines(row){
  const translated=!!row.cn?.length
  const lines=translated?row.cn:row.lines
  const context=new Set((row.refs||[]).flat().map(key_for))
  const legacy=!(row.refs||row.cn_refs)
  return lines.map((line,i)=>{
   let words=(translated?row.cn_refs:row.refs)?.[i]||[]
   if(legacy){
    const original=row.lines[i]||''
    const fallback=legacy_refs(original)
    words=translated?fallback.filter(term=>names.get(term)?.some(entry=>entry.zh&&line.includes(entry.zh))):fallback
   }
   const grant=line.match(/^(?:获得技能|賦予技能|Grants Skill)\s*[:：]\s*(?:(?:等级|Level)\s*\d+\s*)?(.+)$/i)
   const linked=grant&&gem_names.get(key_for(grant[1]))
   const entries=new Set(),labels=new Map()
   if(linked?.length===1&&!words.some(word=>word.startsWith('@')))entries.add(linked[0])
   const unresolved=[]
   for(const word of new Set([...words,...(names.has(key_for(line))||Object.hasOwn(aliases,key_for(line))?[line]:[])])){
    const mapped=translated&&Object.hasOwn(row.popup_ids||{},word)&&keywords.get(row.popup_ids[word])
    const target=mapped||lookup(word,line,context)
    if(target&&target!==row){
     entries.add(target)
     if(!word.startsWith('@')&&word!==target.zh&&word!==target.name)labels.set(target,word)
    }
    else if(!target)unresolved.push(word)
   }
   return {line,entries:[...entries],labels,unresolved,grant:!!grant}
  })
 }
}

export function render_effects(row,annotate){
 const skill=entry=>entry.kind==='skill'||entry.kind==='support'
 const ordinary=new Set(['Strength','Dexterity','Intelligence','Armour','Evasion','Energy_Shield','Critical_Hits','Attacks','Spells','Hit_Damage','Physical_Damage','Cold_Damage','Lightning_Damage','Fire_Damage','Chaos_Damage','Resistances'])
 const rev=row.wiki_rev
 const wiki_url=Number.isSafeInteger(rev)&&rev>0?'https://www.poe2wiki.net/w/index.php?oldid='+rev+'#Mechanics':''
 const notes=wiki_url&&row.kind==='unique'?row.mechanics||[]:[]
 const paragraphs=wiki_url&&row.kind==='unique'?row.wiki_details||[]:[]
 const detached=new Set(notes)
 function explain(note){
  detached.delete(note)
  const source=note.mod?'<a target="_blank" rel="noopener noreferrer" href="https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/master/src/Data/ModItemExclusive.lua">PoB2 词缀 · '+escape_effect(note.mod)+' ↗</a>':''
  return '<details class="effect-definition community" open><summary>'+(note.translated?'机制详解':'社区说明 · 英文')+' · '+escape_effect(note.term)+'</summary>'+
   '<div class="effect-description"><p>'+escape_effect(note.body)+'</p>'+source+'</div></details>'
 }
 function section(item,extra=false){
  const lines=annotate(item)
  const important=lines.findIndex(({line,entries,grant})=>grant||entries.some(entry=>line===entry.zh||line===entry.name||entries.length===1&&line.length<10&&!/\d/.test(line)))
  const first=important<0?lines.findIndex(({entries})=>entries.some(entry=>!ordinary.has(entry.slug))):important
  return lines.map(({line,entries,labels,grant},i)=>{
   if(!extra&&row.kind==='unique'&&row.cn?.length&&/^[a-z][a-z0-9_ +%.-]* \[[+-]?\d+\]$/.test(line))return ''
   const local_notes=extra?'':notes.filter(note=>line===note.zh||line===note.term).map(explain).join('')
   const sorted=entries.sort((a,b)=>Number(skill(b))-Number(skill(a))||Number(ordinary.has(a.slug))-Number(ordinary.has(b.slug)))
   const name=entry=>escape_effect(entry.zh||entry.name)
   const explanations=sorted.map((entry,j)=>{
    const detail=(entry.cn?.length?entry.cn:entry.lines).join(' · ').replace(/(?:\s*·\s*){2,}/g,'\n')
    const open=!notes.length&&!paragraphs.length&&!extra&&i===first&&j===0&&row.kind!=='keyword'
    const title=(skill(entry)?'技能 · ':labels.has(entry)?escape_effect(labels.get(entry))+' · ':'')+name(entry)
    const source='/database.html?'+new URLSearchParams({kind:entry.kind,q:entry.name})
    return '<details class="effect-definition"'+(open?' open':'')+'><summary>'+title+'</summary><div class="effect-description">'+
     '<p>'+escape_effect(detail)+'</p><a href="'+escape_effect(source)+'" target="_blank" rel="noopener noreferrer">'+escape_effect(entry.name)+' · 查看完整条目 ↗</a></div></details>'
   }).join('')
   const missing=local_notes?'':grant&&!entries.some(skill)?'<small>暂未收录该技能说明，请查阅 PoE2DB 原页。</small>':
    row.kind==='unique'&&!sorted.length&&line.length<10&&!/\d/.test(line)?'<small>资料未提供独立机制解释</small>':''
   return '<div class="effect-line"><div>'+escape_effect(line)+'</div>'+local_notes+explanations+missing+'</div>'
  }).join('')
 }
 const wiki_text=paragraphs.map(note=>'<p lang="'+(note.zh?'zh-CN':'en')+'">'+
  (note.zh?'':'<small>保留英文</small> ')+escape_effect(note.zh||note.en)+'</p>').join('')
 const original=paragraphs.filter(note=>note.zh).map(note=>'<p lang="en">'+escape_effect(note.en)+'</p>').join('')
 const auto=paragraphs.some(note=>note.source==='machine')
 const wiki_panel=paragraphs.length?'<section class="wiki-notes"><header><b>机制与交互</b><small>'+
  (auto?'含自动翻译 · 非官方':original?'社区资料 · 中文整理':'社区资料 · 英文')+'</small></header>'+wiki_text+
  (original?'<details><summary>对照英文原文</summary>'+original+'</details>':'')+'</section>':''
 const source=wiki_url?'<div class="wiki-source"><a target="_blank" rel="noopener noreferrer" href="'+wiki_url+'">PoE 2 Wiki 贡献者 · '+(notes.length||paragraphs.length?'机制原文':'查看社区机制说明')+' ↗</a>'+
  (notes.length||paragraphs.length?' · '+(auto?'机器翻译':original||notes.some(note=>note.translated)?'中文整理':'摘录')+' · <a target="_blank" rel="noopener noreferrer" href="https://creativecommons.org/licenses/by-nc-sa/3.0/">CC BY-NC-SA 3.0</a>':'')+'</div>':''
 const main=section(row)+[...detached].map(explain).join('')+wiki_panel+source
 const variant=row.mutations?'<details class="effect-variants"><summary>变异词缀 · '+row.mutations.lines.length+' 条</summary><p>仅供查看可能出现的变异效果，不计入普通版本或换装试算。</p>'+section(row.mutations,true)+'</details>':''
 return '<div class="effects">'+(main.includes('effect-definition')?'<div class="effect-tools"><small>点开名词查看作用与条件</small><button type="button" data-expand-effects>展开全部</button></div>':'')+main+variant+'</div>'
}
