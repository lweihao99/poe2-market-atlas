const hour_ms=3600000
const positive=value=>Number.isFinite(value)&&value>0
const valid_time=(stamp,now,max_age=hour_ms)=>Number.isFinite(stamp)&&stamp<=now+60000&&now-stamp<max_age

export function exchange_rows(items,digest,league,now=Date.now()){
 if(!league||digest?.league!==league||!Array.isArray(digest.quotes)||!valid_time(digest.start*1000,now,3*hour_ms)||digest.start*1000+hour_ms>now)return []
 const current=new Map()
 for(const item of items){
  if(item.league!==league||item.price_source!=='poe.ninja'||item.unit!=='exalted'||!positive(item.avg_price)||!valid_time(Date.parse(item.updated_at),now))continue
  current.set(item.name,current.has(item.name)?null:item)
 }
 return digest.quotes.flatMap(row=>{
  if(row.league!==league||!Number.isSafeInteger(row.units)||row.units<=0||!positive(row.price))return []
  const item=current.get(row.name)
  const reference=item?.avg_price??null
  const gap=reference?100*(row.price/reference-1):null
  const thin=row.units<50||!positive(item?.volume_ex)
  const label=!reference?'缺参考价':thin?'成交偏少':Math.abs(gap)>=25?'价差较大，先核价':'可对照'
  return [{...row,reference,gap,thin,label,stamp:item?.updated_at}]
 }).sort((a,b)=>Number(!a.reference)-Number(!b.reference)||Number(a.thin)-Number(b.thin)||Math.abs(b.gap)-Math.abs(a.gap)||b.units-a.units)
}

// All entered amounts are actual lot sizes, not an assumed spread on the mean.
export function lot_check({buy,quantity,fee,target,sale,received,triangular}){
 const count=Number(quantity),out=triangular?Number(received):count
 if(![count,out].every(value=>Number.isSafeInteger(value)&&value>0&&value<=1e9)||
 ![buy,fee,target].every(value=>String(value??'').trim()!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=1e9)||!(Number(buy)>0))return null
 const cost=Number(buy)+Number(fee)
 const result={basis:Number(buy)/count,even:cost/out,needed:cost*(1+Number(target)/100)/out,net:null,roi:null}
 if(String(sale??'').trim()===''||!positive(Number(sale))||Number(sale)>1e9)return result
 result.net=Number(sale)*out-cost
 result.roi=result.net/cost*100
 return result
}

export function market_identity(type,line,unit,listing){
 const id=String((listing?line.detailsId??line.itemId??line.id:line.id)??'')
 if(!id||!unit)return null
 return JSON.stringify([id,line.baseType||'',line.variant||'',line.corrupted??null,unit])
}
export function normalize_quote(type,line,unit,rates){
 const multiplier={exalted:1,divine:rates.divineToExalted,chaos:rates.chaosToExalted}[unit]
 if(!positive(multiplier)||!positive(line.primaryValue))return null
 const anchor=type==='Currency'?{exalted:1,divine:rates.divineToExalted,chaos:rates.chaosToExalted}[line.id]:null
 const price=anchor??line.primaryValue*multiplier
 return positive(price)?{price,volume:Number.isFinite(line.volumePrimaryValue)?line.volumePrimaryValue*multiplier:null}:null
}
export function observed_market(item,league,now=Date.now()){
 return item?.league===league&&item.price_source==='poe.ninja'&&positive(item.avg_price)&&valid_time(Date.parse(item.updated_at),now)
}
export function history_points(packet,item,league,now=Date.now()){
 if(!item?.history_id||item.league!==league||packet?.league!==league||packet.type!==item.market_group||packet.identity!==item.history_id||!Array.isArray(packet.rows))return []
 const points=new Map()
 for(const point of packet.rows){
  if(!positive(point?.value)||!valid_time(point.time,now,48*hour_ms))continue
  points.set(Math.floor(point.time/hour_ms),{price:point.value,unit:'exalted',captured_at:new Date(point.time).toISOString(),item_name:item.name})
 }
 return [...points.values()].sort((a,b)=>a.captured_at.localeCompare(b.captured_at))
}
export function chart_points(points){
 const result=[]
 let previous
 for(const point of points){
  const time=Date.parse(point.captured_at)
  if(previous&&time-previous>hour_ms*1.5)result.push({time:previous+hour_ms,price:null})
  result.push({time,price:point.price})
  previous=time
 }
 return result
}
export function price_movement(items,packet,league,now=Date.now()){
 if(packet?.league!==league||!valid_time(packet.time,now,1.5*hour_ms)||!Array.isArray(packet.rows)||!packet.rows.length)return items
 const index=new Map(packet.rows.map(([key,changes,time])=>[key,{changes,time}]))
 return items.map(item=>{
  const series=index.get(JSON.stringify([item.market_group,item.history_id]))
  const changes=observed_market(item,league,now)&&valid_time(series?.time,now,1.5*hour_ms)?series.changes:[]
  const change=i=>Number.isFinite(changes?.[i]?.[0])?changes[i][0]:null
  return {...item,change_1h:change(0),change_4h:change(1),change_24h:change(2),weak_periods:['1h','4h','24h'].filter((_,i)=>changes?.[i]?.[1]),cloud_stamp:packet.time}
 })
}
