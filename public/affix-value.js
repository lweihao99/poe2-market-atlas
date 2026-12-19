// Prices refer to rewards and crafting inputs, never to listings for a particular roll.
const direct_effects={
 ExpeditionLogbookIncrease:['Expedition','Expedition Logbook','符文怪日志',/quantity of expedition logbooks dropped by runic monsters/i],
 ExpeditionIncreasedVerisium:['Verisium','Verisium','残片怪物的维金',/from Verisium Remnants drop .*increased Verisium/i],
 DeliriumMonsterSplinterIncrease:['Fragments','Simulacrum Splinter','拟像裂片',/stack size of simulacrum splinters/i],
 BreachHivebloodQuantity:['Breach','Hiveblood','虫巢之血',/quantity of hiveblood/i],
 BreachWombgiftQuantity:['Breach','Wombgift','孕育赠礼',/quantity of wombgifts/i]
}
const related_effects=[
 [/^Ritual(?:OmenChance|AdditionalReroll|RerollCostIncrease|TributeIncrease|ChanceForNoCost|Defer)/,'Ritual',['Omen of Whittling','Omen of Sinistral Erasure','Omen of Dextral Erasure'],'预兆候选池与贡品消耗未知'],
 [/^Abyss(?:DepthsChance|AdditionalChance|4AdditionalChance|IncreasedRewards|ExtraModifiers|MonsterIncrease|RareMonsterIncrease)/,'Ritual',['Omen of Light','Omen of Abyssal Echoes'],'额外深渊不保证掉落预兆'],
 [/^AbyssExtraTickets$/,'Abyss',['Ancient Jawbone','Ancient Collarbone','Ancient Rib'],'未公布各档通货的占比'],
 [/^Expedition(?:RunicMonsters|ExplosionRadius|ChanceForTwinnedElites|UnearthedRares)/,'Expedition',['Expedition Logbook'],'标记、覆盖范围与日志数量不等比'],
 [/^Expedition(?:AdditionalSentinels|ChanceForVerisiumRemnant|2RunicModPassoverChance)/,'Verisium',['Verisium'],'遭遇与材料数量不等比'],
 [/^Delirium(?:Monster|Fog|Doodads|Rare|Additional|Pack)/,'Fragments',['Simulacrum Splinter'],'延时和怪群不直接等于裂片'],
 [/^Breach(?:MonsterQuantity|BossChance|AdditionalRares)/,'Breach',['Breach Splinter'],'怪群和首领不保证掉落裂片']
]
const groups_for={Expedition:['Expedition','Verisium'],Breach:['Breach'],Delirium:['Fragments','Delirium'],Abyss:['Abyss','Ritual'],Ritual:['Ritual']}
export function valuation_groups(group,pool){
 if(group.startsWith('Waystones_')||group.endsWith('_Relic'))return []
 if(group.endsWith('_Tablet'))return ['Currency','Essences',...(groups_for[group.split('_')[0]]||[])]
 if(pool==='bloodmark'||pool==='desecrated')return ['Currency',pool==='bloodmark'?'Forgemarks':'Abyss']
 return ['Currency','Essences','Verisium']
}
const number_text=value=>String(Number(value.toPrecision(4)))
const money=(value,rate)=>rate>0&&value>=rate?number_text(value/rate)+' div':number_text(value)+' EX'
const fresh=(stamp,now)=>{const age=now-Date.parse(stamp);return age>=-120000&&age<3600000}
export function affix_exchange(books,league,now=Date.now()){
 const usable=book=>league&&book?.requested_league===league&&fresh(book.fetchedAt,now)&&[book,book.data,book.data?.core].every(row=>!row?.league||row.league===league)
 const currency=books.find(book=>book.type==='Currency'&&usable(book))
 const core=currency?.data?.core
 const rate=core?.primary==='divine'?core.rates?.exalted:core?.primary==='exalted'?1/core.rates?.divine:null
 if(!Number.isFinite(rate)||rate<=0)return []
 const items=[]
 for(const book of books){
  if(!usable(book))continue
  const data=book.data,primary=data?.core?.primary
  const scale=primary==='divine'?rate:primary==='exalted'?1:null
  if(!scale||!Array.isArray(data.lines))continue
  const names=new Map([...(data.core.items||[]),...(data.items||[])].map(item=>[item.id,item.name]))
  for(const row of data.lines){
   const name=row.name||names.get(row.id)
   if(!name||row.corrupted||row.variant||!(row.primaryValue>0))continue
   items.push({name,league,unit:'exalted',market_group:book.type,price_source:'poe.ninja',plan_price_ex:scale*row.primaryValue,
    trend_points:row.sparkline?.data,trend_unit:primary,volume_ex:scale*row.volumePrimaryValue,updated_at:new Date(Math.min(Date.parse(book.fetchedAt),Date.parse(currency.fetchedAt))).toISOString()})
  }
 }
 return items
}
export function affix_market(items,league,now=Date.now()){
 const index=new Map()
 for(const item of items){
  if(!league||item.league!==league||item.unit!=='exalted'||item.price_source!=='poe.ninja'||item.market_corrupted||!fresh(item.updated_at,now))continue
  const price=item.plan_price_ex??item.avg_price
  if(!Number.isFinite(price)||price<=0)continue
  const key=item.market_group+'|'+item.name
  index.set(key,index.has(key)?null:{price,name:item.name,group:item.market_group,stamp:item.updated_at,trend_points:item.trend_points,trend_unit:item.trend_unit,volume:item.volume_ex,liquid:Number.isFinite(item.volume_ex)&&item.volume_ex>0})
 }
 // Rank inputs only against other quoted materials in the same league and feed.
 for(const group of ['Essences','Forgemarks','Abyss','Verisium']){
  const priced=[...index.values()].filter(item=>item?.group===group&&item.liquid&&(group!=='Verisium'||item.name.endsWith(' Alloy'))&&(group!=='Abyss'||/ (?:Jawbone|Collarbone|Rib)$/.test(item.name))&&(group!=='Forgemarks'||item.name.startsWith('Bloodvial of ')))
  if(priced.length<4)continue
  for(const entry of priced){
   entry.rank=priced.filter(item=>item.price>entry.price).length+1
   entry.total=priced.length
   entry.expensive=priced.filter(item=>item.price>=entry.price).length<=Math.floor(priced.length/4)
  }
 }
 const quote=(group,name)=>index.get(group+'|'+name)
 const divine=quote('Currency','Divine Orb'),chaos=quote('Currency','Chaos Orb')
 const essences=[...index.values()].filter(item=>item?.group==='Essences'&&item.name.startsWith('Essence of '))
 return {league,quote,essences,divine:divine?.price,chaos:chaos?.liquid?chaos.price:null,stamp:divine?.stamp}
}
export function value_range(text){
 const hit=text.match(/\((\d+(?:\.\d+)?)\s*[—–-]\s*(\d+(?:\.\d+)?)\)%|(\d+(?:\.\d+)?)%/)
 if(!hit)return []
 const a=Number(hit[1]??hit[3]),b=Number(hit[2]??hit[3])
 return [Math.min(a,b),Math.max(a,b)]
}
export function direct_target(row){
 const effect=direct_effects[row.tags]
 return effect&&effect[3].test(row.lines[0])&&row.pool==='normal'&&row.group.endsWith('_Tablet')?effect:null
}
export function bonus_math({price,low,high,uses,fee,sale,base,added=0}){
 if(![price,low,high,uses,fee,sale,added].every(Number.isFinite)||price<=0||low<=0||high<low||fee<0||added<0||sale<=0||sale>100||!Number.isInteger(uses)||uses<1||uses>10)return null
 // Baseline is the observed yield per 10 maps WITHOUT this mod, including other increases.
 const scale=uses/10*price*(sale/100)/(100+added)
 const needed=fee/(high*scale)
 const valid=Number.isFinite(base)&&base>=0
 return {needed,low:valid?base*scale*low:null,high:valid?base*scale*high:null}
}
function valuation(kind,label,detail,quote=null,boost=0){
 return {kind,label,detail,quote,boost}
}
const missing=name=>valuation('missing','暂无单独报价',name+' · 不套用相近物品价格')
function table_value(row,market,options){
 const direct=direct_target(row)
 const related=related_effects.find(([pattern])=>pattern.test(row.tags))
 if(!direct&&!related)return null
 const group=direct?.[0]||related[1],names=direct?[direct[1]]:related[2]
 const all=names.map(name=>market.quote(group,name)).filter(Boolean)
 const match=all.filter(q=>q.liquid&&(!market.chaos||q.volume>=market.chaos)).sort((a,b)=>b.price-a.price)[0]
 if(!match)return all.length?valuation('missing','成交量待核',all[0].name+' · 暂不折算'):missing(names[0])
 const price=match.price,fmt=value=>money(value,market.divine)
 const title=match.name+' · '+fmt(price)+' / 件'
 const {fee=market.chaos,sale=90,uses=10}=options
 const each=price*sale/100
 if(!direct){
  const count=Number.isFinite(fee)&&fee>0&&each>0&&sale<=100?'若多出 '+Math.ceil(fee/each)+' 件可抵投入。':''
  return valuation('related','相关行情 · '+title,count+related[3]+'，不折算词缀溢价。',match)
 }
 const [low,high]=options.roll>0?[options.roll,options.roll]:value_range(row.lines[0])
 const math=bonus_math({price,low,high,uses,fee,sale,base:options.bases?.[row.tags],added:options.added})
 if(!math||options.bases?.[row.tags]<0)return valuation('direct',title,'缺洗牌报价或参数无效，暂不估算。',match)
 if(math.low===null){
  const need=Math.ceil(math.needed*100)/100
  const contribution=each*high/(100+(options.added||0))
  return valuation('direct','直接产出 · '+title,'按 '+high+'% 计算，每 1 件基础产出增值 '+fmt(contribution)+'。原本每 10 图需产 '+need+' 件才抵投入。',match,0)
 }
 const band=fmt(math.low)+(math.low===math.high?'':' – '+fmt(math.high))
 const verdict=math.low>=fee?'可覆盖投入':math.high>=fee?'看数值决定':'暂不加价'
 return valuation('estimate',verdict+' · '+band+' / 块',title+'，按剩余 '+uses+' 次估算可承受溢价。',match,math.low>=fee?32:math.high>=fee?14:-26)
}
const gear_type=group=>/^(?:Amulets|Rings|Belts)$/.test(group)?'jewel':/^(?:Body_Armours|Shields|Boots|Gloves|Helmets)(_|$)/.test(group)?'armour':/^(?:Wands|Staves|Quarterstaves|Bows|Crossbows|Spears|Daggers|Traps|Talismans|Sceptres|(?:One|Two)_Hand_(?:Swords|Maces|Axes))$/.test(group)?'weapon':null
function essence_signature(row){
 return [row.group,row.side,row.lines.join(' ').replace(/\(-?\d+(?:\.\d+)?\s*[—–-]\s*-?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?/g,'#').toLowerCase()].join('|')
}
export function essence_index(rows,group,level){
 const index=new Map()
 for(const row of rows){
  if(row.group!==group||row.kind!=='mod'||!['essence','perfect_essence'].includes(row.pool)||level&&row.ilvl>level)continue
  const key=essence_signature(row)
  if(!index.has(key))index.set(key,[])
  index.get(key).push(row)
 }
 return index
}
function gear_value(row,market,options){
 const type=gear_type(row.group)
 let group,names,note
 if(row.pool==='bloodmark'&&type){
  group='Forgemarks'
  const vials=type==='weapon'?['Komaki']:type==='armour'?['Eldra']:row.group==='Rings'?['Rithva']:row.group==='Belts'?['Sevira']:['Rithva','Sevira']
  names=vials.map(name=>'Bloodvial of '+name)
  note='仅计上血印材料，重铸结果随机'
 }else if(row.pool==='desecrated'&&type){
  group='Abyss'
  names=['Ancient '+({weapon:'Jawbone',armour:'Rib',jewel:'Collarbone'})[type]]
  note='同部位远古材料参考，不保证命中'
 }else if(['essence','perfect_essence','normal'].includes(row.pool)){
  const source=entry=>entry.name.endsWith(' Alloy')?'Verisium':'Essences'
  const choices=row.pool==='normal'?options.essences?.get(essence_signature(row))||[]:[row]
  const chosen=choices.filter(entry=>market.quote(source(entry),entry.name)?.liquid).sort((a,b)=>b.ilvl-a.ilvl)[0]||choices[0]
  if(!chosen)return null
  group=source(chosen)
  names=[chosen.name]
  note=row.pool==='normal'?'同效果参考 '+(chosen.cn?.[0]||chosen.lines[0])+'，数值以材料档位为准':group==='Verisium'?'仅计一次合金材料':'仅计一次精华材料'
 }else return null
 const prices=names.map(name=>market.quote(group,name)).filter(entry=>entry?.liquid)
 if(!prices.length)return missing(names.join(' / '))
 const quote=prices[0]
 const ranking=quote.rank&&prices.length===1?' · 同类材料价第 '+quote.rank+'/'+quote.total+' 位':''
 return valuation('material',prices.map(entry=>entry.name+' · '+money(entry.price,market.divine)).join(' / '),note+ranking,quote)
}
export function affix_value(row,market,options={}){
 if(!row||!market)return null
 if(row.group.startsWith('Waystones_')){
  const parts=row.lines[0].split(' · '),local=row.cn?.[0]?.split(' · ')
  const rewards=parts.map((line,i)=>/more (?:Waystones|Pack size|Magic and Rare Monsters|Rarity of Items)/i.test(line)?(local?.length===parts.length?local[i]:line):null).filter(Boolean)
  return rewards.length?valuation('map','附带收益',rewards.join(' · ')):null
 }
 if(!market.stamp)return null
 return row.group.endsWith('_Tablet')?table_value(row,market,options):gear_value(row,market,options)
}
export function market_href(quote){
 return '/?'+new URLSearchParams({market_query:quote.name,market_type:quote.group})+'#market'
}
export function valuation_fields(group,rows){
 const fields=[['fee','额外投入 EX / 块'],['uses','剩余次数'],['sale','变现率 %']]
 const tags=new Set(rows.filter(row=>row.group===group&&row.kind==='mod'&&direct_target(row)).map(row=>row.tags))
 if(tags.size)fields.push(['added','已有同类增幅 %'])
 for(const tag of tags)fields.push([tag,direct_effects[tag][2]+' / 10 图'])
 return fields
}
export function read_value_draft(league,group){
 try{return JSON.parse(localStorage.getItem('affix-value:1:'+league+':'+group))||{}}catch{return {}}
}
export function save_value_draft(league,group,draft){
 try{localStorage.setItem('affix-value:1:'+league+':'+group,JSON.stringify(draft))}catch{}
}
export function value_options(draft,market){
 const num=(key,fallback)=>draft[key]==null||draft[key]===''?fallback:Number(draft[key])
 const bases=Object.fromEntries(Object.keys(direct_effects).map(key=>[key,num(key,null)]))
 return {fee:num('fee',market.chaos),uses:num('uses',10),sale:num('sale',90),added:num('added',0),bases}
}
export function fee_label(options,market){
 const {fee,sale,uses,added,bases}=options
 if(!Number.isFinite(fee))return '缺混沌石报价，可手填额外投入'
 if(!bonus_math({price:1,low:1,high:1,fee,sale,uses,added})||Object.values(bases).some(value=>value!=null&&(!Number.isFinite(value)||value<0)))return '请核对非负投入与产量、剩余次数（1–10）和变现率（大于 0 至 100）'
 return '额外投入 '+money(fee,market.divine)+' / 块 · '+uses+' 次 · 变现 '+sale+'%'
}
export const value_help='投入默认为 1 颗混沌石的现价，可改填洗牌成本或买入差价。只填未带该词缀时每 10 图实际受影响的产量，留空只看回本线。按同类增幅相加估算，不含取整、失败和其他联动。相关行情仅举同玩法高价物品作参考。'
