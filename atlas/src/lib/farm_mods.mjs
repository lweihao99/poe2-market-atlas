import {affix_families,compact_token,split_search} from '../../../public/affix-search.js'

import {tablet_plan} from '../../../public/tablet-plan.js'
import {affix_value} from '../../../public/affix-value.js'

// Order is a playstyle preference. Only effects present in the current DB may be used.
const priorities={
 Expedition:[/quantity of expedition logbooks/i,/number of runic monster markers/i,/explosive area/i,/additional verisium sentries/i],
 Breach:[/quantity of hiveblood/i,/quantity of wombgifts/i,/one level higher/i,/breaches in map have .*pack size/i],
 Delirium:[/stack size of simulacrum/i,/pauses the delirium/i,/before dissipating/i,/dissipates .*slower/i],
 Ritual:[/chance to be omens/i,/rerolling favours .*additional times/i,/rerolling favours .*reduced tribute/i,/tribute .*sacrific/i],
 Abyss:[/additional abysses/i,/desecrated currency/i,/twice as likely to have rewards/i,/lead to an abyssal depth/i],
 Irradiated:[/rarity of items found/i,/increased waystones found/i,/increased pack size/i]
}
export const route_notes={
 Expedition:'日志本数量与符文怪标记优先。爆破范围方便覆盖更多目标，不额外计入收入。',
 Breach:'优先专属掉落与等级。虫巢之血和孕育赠礼的加成不能用来上调裂片掉率。',
 Delirium:'优先裂片堆叠与延长迷雾。断雾频繁时先保时长。',
 Ritual:'优先预兆出现率与重置次数，再看贡品消耗。延期奖励到手后再入账。',
 Abyss:'先看额外深渊与渎灵通货，再看深渊坑奖励。罕见颚骨只作回本参照。',
 Irradiated:'优先物品稀有度与引路石补给，能稳定清场后再叠怪群。'
}
const display=line=>line.split(' · ')[0]
const hints={
 us:/expedition logbooks|monster markers|explosive area|hiveblood|quantity of wombgifts|drop one level|simulacrum splinters|pauses the delirium|before dissipating|chance to be omens|allow rerolling|rerolling favours at|additional abysses|desecrated currency|twice as likely|rarity of items|waystones found|increased pack size|additional random|unique monsters have|increased effectiveness|deliriousness|damage penetrates|less recovery|as extra (?:fire|cold|chaos|lightning)|accuracy rating|maximum player|additional projectiles|increased critical hit|extra damage from critical/i,
 cn:/秘藏日志|符文怪物标记|爆炸范围|虫巢之血|孕育赠礼的掉落|高一级|拟像裂片|倒计时暂停|消散前|恩典为预兆|额外重置恩典|重置恩典消耗|额外的深渊|渎灵通货|物品的稀有度|引路石数量|怪物群规模|随机词缀|传奇怪物额外|效能提高|玩家的亢奋度|伤害穿透|总回复速度|额外(?:火焰|冰霜|混沌|闪电)|命中值提高|抗性上限|额外投射物|怪物暴击率/
}
function selection(pool,entries,language){
 const valid=entries.filter(item=>item&&item.row)
 const short={ 'expedition logbooks':'logbook','monster markers':'monster mark','explosive area':'explosive area',
  'increased effectiveness':'effectiveness','additional random':'random mod','unique monsters have':'unique monsters have',
  'damage penetrates':'penetrate','less recovery':'less rec','accuracy rating':'accuracy','maximum player':'maximum player',
  'additional projectiles':'projectiles','increased critical hit':'increased crit','simulacrum splinters':'simulacrum',
  'pauses the delirium':'pauses the','before dissipating':'before dis','additional abysses':'additional aby','desecrated currency':'desecrated',
  'allow rerolling':'allow reroll','rerolling favours at':'rerolling favours at','chance to be omens':'be omens' }
 const words=valid.map(item=>{
  const text=language==='cn'?item.row.cn?.[0]:item.row.lines[0]
  const match=text&&display(text).match(hints[language])?.[0].toLowerCase()
  return short[match]||match||compact_token(item,pool,language)
 })
 const elements=words.filter(word=>word?.startsWith('as extra '))
 const combined=elements.length>=2?['extra ('+elements.map(word=>word.slice(9)).join('|')+')',...words.filter(word=>!elements.includes(word))]:words
 const expressions=split_search(combined)
 const other=pool.filter(item=>!valid.includes(item)&&expressions.some(expression=>{
  const line=language==='cn'?item.row.cn?.[0]:item.row.lines[0]
  return line&&new RegExp(expression.slice(1,-1),'i').test(line)
 }))
 return {expressions,overlap:other.length,rows:valid.map((entry,i)=>({
  valuation:entry.valuation,text:display(entry.row.cn?.[0]||entry.row.lines[0]),en:display(entry.row.lines[0]),token:words[i],
  side:entry.row.side==='Prefix'?'前缀':entry.row.side==='Suffix'?'后缀':'',key:entry.key
 }))}
}
export function tablet_search(rows,base,language,market,options){
 const group=base+'_Tablet'
 const pool=affix_families(rows,group,0,'special',{}).filter(item=>item.row.pool==='normal')
 const picks=[]
 for(const rule of priorities[base]||[]){
  const entry=pool.find(item=>!picks.includes(item)&&rule.test(item.row.lines[0]))
  if(entry)picks.push(entry)
  if(!market&&picks.length===3)break
 }
 if(market){
  for(const entry of pool){
   entry.valuation=affix_value(entry.row,market,options)
   if(entry.valuation&&entry.status==='strategy'&&!picks.includes(entry)&&['direct','estimate'].includes(entry.valuation.kind))picks.push(entry)
  }
  picks.sort((a,b)=>(b.valuation?.boost||0)-(a.valuation?.boost||0))
 }
 const plan=tablet_plan(pool,market,language,options?.rare,compact_token)
 const bad=pool.filter(item=>/additional random modifiers|increased effectiveness|unique monsters have .*additional rare|increased deliriousness/i.test(item.row.lines[0])).slice(0,4)
 const good=selection(pool,picks.slice(0,3),language)
 if(market&&plan.best){
  const cores=plan.options.filter(option=>option.action!=='不追高'||option===plan.best)
  const rows=cores.map(option=>{
   const entry=option.entries[0]
   return {key:entry.key,side:'后缀',text:display(entry.row.cn?.[0]||entry.row.lines[0]),en:entry.row.lines[0],token:option.tokens[0]}
  })
  Object.assign(good,{rows,expressions:split_search(rows.map(row=>row.token).filter(Boolean)),overlap:0})
 }
 return {group,plan,good,values:picks.filter(row=>row.valuation),bad:selection(pool,bad,language)}
}
export function waystone_search(rows,fit,language,group){
 const pool=affix_families(rows,group,0,'risk',{}).filter(item=>item.row.pool==='normal')
 const tags=['MapMonstersElementalPenetration','MapPlayerReducedRegen']
 if(fit.reliable){
  tags.push(...fit.deficits.map(entry=>'MapMonster'+entry.id+'Damage'))
  if(fit.stats.Evasion>fit.stats.Armour)tags.push('MapMonstersAccuracy')
  if(fit.stats.CritChance>40)tags.push('MapMonstersBaseSelfCriticalMultiplier')
 }else tags.push('MapMonsterChaosDamage','MapMonsterFireDamage','MapMonsterColdDamage','MapMonsterLightningDamage')
 tags.push('MapPlayerMaxResists','MapMonsterMultipleProjectiles','MapMonsterCriticalStrikesAndDamage')
 const entries=tags.map(tag=>pool.find(item=>item.row.tags===tag)).filter(Boolean)
 return {group,...selection(pool,entries,language)}
}
