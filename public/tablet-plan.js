import {direct_target} from './affix-value.js'

// Each route is a compatible core and an optional complementary suffix.
// Market evidence ranks targets, never infers a drop rate from a quote.
const baskets={
 logs:['探险日志','Expedition',['Expedition Logbook']],
 metal:['维金','Verisium',['Verisium']],
 splinters:['拟像裂片','Fragments',['Simulacrum Splinter']],
 liquids:['迷雾液态情感','Delirium',['Concentrated Liquid Isolation','Concentrated Liquid Suffering','Concentrated Liquid Fear']],
 breach:['裂隙裂片','Breach',['Breach Splinter']],
 blood:['虫巢之血','Breach',['Hiveblood']],
 gifts:['孕育赠礼','Breach',['Wombgift']],
 ritual:['祭坛预兆','Ritual',['Omen of Whittling','Omen of Sinistral Erasure','Omen of Dextral Erasure']],
 bones:['深渊骨材','Abyss',['Ancient Jawbone','Ancient Collarbone','Ancient Rib']],
 depths:['深渊预兆','Ritual',['Omen of Light','Omen of Abyssal Echoes']],
 essence:['普通精华','Essences',[]]
}
const routes={
 Expedition:[
  ['日志数量','ExpeditionLogbookIncrease','ExpeditionRunicMonsters','logs','先圈符文怪标记，再放大日志数量。标记数不等于掉落数。'],
  ['维金数量','ExpeditionIncreasedVerisium','ExpeditionChanceForVerisiumRemnant','metal','只加成维金遗物的怪物，爆破要覆盖遗物。']
 ],
 Breach:[
  ['裂隙怪群','BreachMonsterQuantity','BreachAdditionalRares','breach','优先清完裂隙，稳定后才有额外稀有怪。'],
  ['虫巢之血数量','BreachHivebloodQuantity','BreachMonsterQuantity','blood','只对虫巢之血计价，裂片价格无法替代。'],
  ['孕育赠礼数量','BreachWombgiftQuantity','BreachWombgiftLevelChance','gifts','数量配合升阶，升阶差价需单独核实。']
 ],
 Delirium:[
  ['裂片堆叠','DeliriumMonsterSplinterIncrease','DeliriumRareMonsterPause','splinters','先保裂片堆叠，击杀稀有怪暂停倒计时。'],
  ['迷雾怪群','DeliriumPackSizeIncrease','DeliriumFogDissipationDelay','liquids','怪群搭配延时，适合能清完的路线。液态情感仅反映玩法行情。']
 ],
 Abyss:[
  ['渎灵通货','AbyssExtraTickets','AbyssAdditionalChance','bones','先找通货几率，再加一条深渊。高档骨材只作行情参考。'],
  ['额外深渊','AbyssAdditionalChance','AbyssDepthsChance','depths','增加深渊和进入深处的机会，无法保证产出高价预兆。']
 ],
 Ritual:[
  ['预兆几率','RitualOmenChance','RitualAdditionalReroll','ritual','预兆几率配合额外刷新。贡品不够时改留降低重置消耗。'],
  ['重置减耗','RitualRerollCostIncrease','RitualTributeIncrease',null,'优先降低重置消耗，避免有刷新次数却没有贡品。']
 ],
 Overseer:[
  ['首领掉落数量','MapBossQuantity','MapBossRarity',null,'数量搭配稀有度，不为固定掉落额外加价。'],
  ['首领引路石','MapBossWaystoneChance','MapBossQuantity',null,'补图时优先首领引路石掉落。']
 ],
 Temple:[
  ['额外水晶','IncursionTokenChance','IncursionRareChestChance',null,'以额外水晶为主，补充稀有宝箱几率。'],
  ['信标怪群','IncursionPackSize','IncursionSecondaryEncounters',null,'稳定清群后再加怪物遭遇。']
 ],
 Irradiated:[
  ['引路石补给','MapDroppedMapsIncrease','MapAdditionalStrongbox',null,'增加引路石补给，保险箱作为额外遭遇。'],
  ['精华遭遇','MapAdditionalEssence','MapDroppedMapsIncrease','essence','提高精华出现几率，无法指定精华档位。']
 ]
}
const median=values=>{
 const sorted=values.slice().sort((a,b)=>a-b),mid=Math.floor(values.length/2)
 return sorted.length?(sorted[mid]+sorted[sorted.length-1-mid])/2:null
}
const limit=value=>Math.max(-1,Math.min(1,value))
const money=(price,rate)=>rate>0&&price>=rate?Number((price/rate).toPrecision(3))+' div':Number(price.toPrecision(3))+' EX'
// Compare each item with itself in chaos, using aligned points only.
// Sparkline data are percentage deltas from each series' own starting point.
function relative_price(item,chaos){
 const points=item.trend_points,fees=chaos?.trend_points
 if(!item.trend_unit||item.trend_unit!==chaos?.trend_unit||!Array.isArray(points)||!Array.isArray(fees)||points.length!==fees.length)return null
 const ratios=points.map((v,i)=>Number.isFinite(v)&&v>-100&&Number.isFinite(fees[i])&&fees[i]>-100?(100+v)/(100+fees[i]):null)
 const history=ratios.slice(0,-1).filter(Boolean)
 return ratios.at(-1)&&history.length>=3?ratios.at(-1)/median(history):null
}
function market_signal(id,market){
 if(!id)return {score:0,label:'仅看机制',items:[]}
 const [name,group,names]=baskets[id]
 const chaos=market?.quote('Currency','Chaos Orb')
 const candidates=id==='essence'?market?.essences||[]:names.map(key=>market?.quote(group,key))
 const items=candidates.filter(q=>q?.liquid&&q.volume>=market.chaos)
 if(!market?.stamp||!market.chaos||items.length<Math.max(1,Math.ceil(candidates.length*0.6))){
  return {score:0,label:name+'报价不足',items:[]}
 }
 const price=median(items.map(q=>q.price))
 const changes=items.map(q=>relative_price(q,chaos)).filter(Boolean)
 const ratio=changes.length>=Math.ceil(items.length*0.6)?median(changes):null
 const strength=ratio?limit(Math.log2(ratio)):0
 const cost=limit(Math.log10(price/market.chaos)/3)
 const change=ratio?Math.round((ratio-1)*100):null
 const trend=change===null?'走势不足':('较近期中位 '+(change>0?'+':'')+change+'%')
 const label=name+(items.length>1?' '+items.length+' 种中位':'')+' '+money(price,market.divine)+' · '+trend
 return {items,price,ratio,label,score:12+13*strength+10*cost}
}
export const tablet_help='按当季同物品相对混沌石的近期价格变化、单件价值与词缀作用排序。只用一小时内且成交额至少相当于 1 颗混沌石的报价。每组报价覆盖至少六成才取中位，近期对比至少需要 3 个历史点。直接增产和互补后缀加分，间接产出须走强才会标为优先洗。组合只计一次行情，缺价按机制筛选。不能推算每图利润或碑牌成交价。'

// Prefer a short unique fragment. Test against the entire pool, with numeric rolls filled.
const line_text=(row,language)=>language==='cn'?row.cn?.[0]:row.lines[0]
const rolled=(row,language)=>line_text(row,language)?.toLowerCase().replace(/\((\d+)[—–-]\d+\)/g,'$1')
const fragments={
 MapPackSizeIncrease:['pack size in','地图内怪物群'],MapRarePackIncrease:['number of rare','稀有怪物数量'],
 MapDroppedItemRarityIncrease:['items found','获取的物品稀'],MapDroppedMapsIncrease:['waystones','引路石'],
 MapAdditionalEssence:['contain esse','包含精华'], MapAdditionalStrongbox:['contain stro','包含保险箱'],
 ExpeditionLogbookIncrease:['logbook','秘藏日志'],ExpeditionRunicMonsters:['markers','怪物标记'],
 ExpeditionIncreasedVerisium:['increased veri','维金数量'],ExpeditionChanceForVerisiumRemnant:['nal verisium r','额外的维金残片'],
 BreachMonsterQuantity:['breaches in map','地图裂隙中'],BreachAdditionalRares:['stabilised','稳定裂隙'],
 BreachHivebloodQuantity:['hiveblood','虫巢之血'],BreachWombgiftQuantity:['of wombgifts','孕育赠礼数量'],
 BreachWombgiftLevelChance:['level higher','等级提高'],
 DeliriumMonsterSplinterIncrease:['simulacrum','拟像裂片'],DeliriumRareMonsterPause:['pauses','倒计时暂停'],
 DeliriumPackSizeIncrease:['delirium mons','迷雾怪物'],DeliriumFogDissipationDelay:['before diss','消散前'],
 AbyssAdditionalChance:['1 additional ab','包含 1 个深渊'],AbyssDepthsChance:['depths','深渊通'],
 AbyssExtraTickets:['desecrated','渎灵通货'],RitualOmenChance:['omens','预兆'],
 RitualAdditionalReroll:['allow rero','祭坛可以'],RitualRerollCostIncrease:['ling favours at','重置恩典消耗'],RitualTributeIncrease:['grant','祭坛献祭'],
 IncursionTokenChance:['crystal','水晶'],IncursionRareChestChance:['beacon chests','灯塔宝箱'],
 IncursionPackSize:['size for','灯塔附近'],IncursionSecondaryEncounters:['summon add','灯塔召唤'],
 MapBossQuantity:['quantity of i','物品数量'],MapBossRarity:['rarity of items d','物品稀有度'],
 MapBossWaystoneChance:['waystones drop','引路石数量']
}
function exact_fragment(entry,pool,language,compact_token){
 const source=rolled(entry.row,language)
 if(!source)return null
 const valid=token=>token&&!/["\r\n]/.test(token)&&entry.eligible.every(r=>rolled(r,language)?.includes(token))&&
  !pool.some(other=>other!==entry&&other.eligible.some(r=>rolled(r,language)?.includes(token)))
 if(entry.row.tags==='BreachMonsterQuantity'&&language==='us'&&source.match(/have \d+% increased pack size/))return 'have [0-9]+%.*pack'
 if(entry.row.tags==='MapAdditionalEssence'&&entry.row.side==='Prefix'&&valid(language==='cn'?'额外的精华':'onal ess'))return language==='cn'?'额外的精华':'onal ess'
 const hint=fragments[entry.row.tags]?.[language==='cn'?1:0]
 if(valid(hint))return hint
 const compact=compact_token(entry,pool,language)
 if(compact&&/^[a-z\u3400-\u9fff ]+$/.test(compact)&&compact.length<=14&&valid(compact))return compact
 const words=source.match(/[a-z\u3400-\u9fff ]+/g)||[]
 for(let size=language==='cn'?4:6;size<=20;size++){
  for(const word of words){
   for(let i=0;i+size<=word.length;i++){
    const token=word.slice(i,i+size)
    if(token.trim()===token&&valid(token))return token
   }
  }
 }
 return null
}
export function tablet_plan(pool,market,language,rare,compact_token){
 const normal=pool.filter(entry=>entry.row.pool==='normal')
 const group=normal[0]?.row.group
 const base=group?.split('_')[0]
 const find=(tag,side)=>normal.find(entry=>entry.row.group===group&&entry.row.tags===tag&&entry.row.side===side&&entry.status!=='danger')
 const essence=market_signal('essence',market)
 const prefix_tags=['MapPackSizeIncrease','MapRarePackIncrease','MapDroppedItemRarityIncrease']
 const options=[]
 const missing=[]
 for(const [title,first,second,id,note] of routes[base]||[]){
  const core=find(first,'Suffix')
  if(!core)continue
  const support=find(second,'Suffix')
  const signal=market_signal(id,market)
  if(id&&!signal.items.length)missing.push(signal.label)
  const is_direct=!!direct_target(core.row)
  const priced=signal.items.length>0
  // Keep relative price movement bounded. An expensive indirect reward alone
  // cannot qualify a combination for the highest recommendation.
  const score=(is_direct?6:0)+signal.score+(rare&&support?4:0)
  const preferred=first==='DeliriumMonsterSplinterIncrease'?'MapRarePackIncrease':base==='Overseer'||base==='Irradiated'?'MapDroppedItemRarityIncrease':'MapPackSizeIncrease'
  const extra=base==='Overseer'||first.includes('Essence')?null:find('MapAdditionalEssence','Prefix')
  const boost=extra&&essence.score>=20&&essence.ratio>1
  const prefix=(boost&&extra)||[preferred,...prefix_tags].map(tag=>find(tag,'Prefix')).find(Boolean)||extra
  const entries=[core,...(rare&&support?[support]:[]),...(prefix?[prefix]:[])]
  const reason=priced?(is_direct?'直接增产':'关联行情')+' · '+signal.label:signal.label
  const action=!priced?'顺带留':signal.score<5?'不追高':score>=19&&(is_direct||signal.ratio>1)?'优先洗':'值得留'
  const tags=entries.map(e=>e.row.tags)
  if(new Set(tags).size!==tags.length)continue
  const tokens=entries.map(entry=>exact_fragment(entry,normal,language,compact_token))
  const raw=tokens.every(Boolean)?tokens.map(token=>'"'+token+'"').join(' '):''
  const expression=raw.length<=50?raw:''
  options.push({title,entries,tokens,expression,action,score,reason,note,signal,priced,id,boost:boost?essence:null})
 }
 options.sort((a,b)=>Number(b.priced)-Number(a.priced)||b.score-a.score)
 const ranked=options.filter(option=>option.priced||!options[0]?.priced||!option.id)
 const picks=ranked.length?ranked:options
 const best=picks[0]
 const priorities=[...new Set(picks.flatMap(option=>option.entries))]
 const skip=normal.filter(entry=>['MapExperienceGainIncrease','MapDroppedGoldIncrease'].includes(entry.row.tags))
 const caution=[...(missing.length?[missing.join('、')+'，暂不追价']:[]),...(skip.length?['纯收益目标不特意洗金币或经验']:[])].join('。')
 return {best,options:picks,priorities,skip,missing,rare,caution}
}
export function tablet_verdict(plan,hits){
 if(!plan?.best||!hits.length)return ''
 const has=entry=>hits.some(hit=>hit.key===entry.key)
 const match=plan.options.find(option=>option.entries.every(has))
 const warning=hits.some(hit=>hit.status==='danger')?' · 另有高压词缀，先核对风险':''
 if(match)return '命中'+(match===plan.best?'首选':'备选')+'组合 · '+match.title+' · '+match.action+warning
 const hit=plan.options.find(option=>has(option.entries[0]))
 if(!hit)return '未识别到目标核心，先核对碑牌类型和词缀'+warning
 const lacks=hit.entries.filter(entry=>!has(entry)).map(entry=>entry.row.cn?.[0]||entry.row.lines[0])
 return '已留核心 · '+hit.title+'，还缺 '+lacks.join('、')+warning
}
