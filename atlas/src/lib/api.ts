import {normalizeItemName as normalize_name,convertPrice as convert_price} from '../shared/types'
import {normalize_quote,market_identity,observed_market,history_points,price_movement} from './market_checks.mjs'
export let league=new URLSearchParams(location.search).get('league')||localStorage.getItem('poe2-league')||''
const storage_key=(kind)=>'atlas:v1:'+encodeURIComponent(league)+':'+kind
const read_rows=(kind)=>JSON.parse(localStorage.getItem(storage_key(kind))||'[]')
const save_rows=(kind,rows)=>localStorage.setItem(storage_key(kind),JSON.stringify(rows))
const save_row=async(kind,input,match=()=>false)=>{
 const rows=read_rows(kind)
 const now=new Date().toISOString()
 const row={id:Date.now(),created_at:now,enabled:true,...rows.find(match),...input,league,updated_at:now,recorded_at:now}
 save_rows(kind,[row,...rows.filter(old=>!match(old))])
 return row
}
const remove_row=kind=>async id=>save_rows(kind,read_rows(kind).filter(row=>row.id!==id))
export const fetchBossRuns=async()=>read_rows('boss')
export const createBossRun=input=>save_row('boss',input)
export const deleteBossRun=remove_row('boss')
export const fetchMappingSessions=async()=>read_rows('maps')
export const createMappingSession=input=>save_row('maps',input)
export const deleteMappingSession=remove_row('maps')
export const fetchSavedConfigs=async kind=>read_rows('configs').filter(row=>row.kind===kind)
export const saveConfig=input=>save_row('configs',input,row=>row.kind===input.kind&&row.name===input.name)
export const deleteSavedConfig=remove_row('configs')
export const createAlert=input=>save_row('alerts',input)
export const updateAlert=(id,input)=>save_row('alerts',input,row=>row.id===id)
export const deleteAlert=remove_row('alerts')
export const fetchSettings=async()=>({settings:{autoSyncLeague:league,webhookUrl:''}})
export const saveSettings=test_disabled
export const testWebhook=test_disabled
async function test_disabled(){throw Error('当前仅支持站内提醒')}
export const overrideItemPrice=input=>save_row('prices',input,row=>normalize_name(row.name)===normalize_name(input.name))
export const clear_prices=(name='')=>save_rows('prices',name?read_rows('prices').filter(row=>normalize_name(row.name)!==normalize_name(name)):[])
export function get_alerts(items,rates){
 return read_rows('alerts').map(row=>{
  const item=items.find(entry=>entry.normalized_name===normalize_name(row.item_name))
  const value=observed_market(item,league)?convert_price(item.avg_price,item.unit,row.unit,rates):null
  return {...row,current_price:value,current_unit:value===null?null:row.unit,triggered:row.enabled&&value!==null&&(row.condition==='below'?value<=row.target_price:value>=row.target_price)}
 })
}
export const fetchItemHistory=async(current_league,item,limit,signal)=>{
 if(current_league!==league||item.league!==league||!item.history_id)return {points:[],source:'缺少可比物品'}
 let failed=false
 try{
  const path='/api/hourly/history?'+new URLSearchParams({league,type:item.market_group,identity:item.history_id,format:'ex'})
  const response=await fetch(path,{signal,cache:'no-store'})
  if(!response.ok)throw Error()
  const points=history_points(await response.json(),item,league)
  if(points.length)return {points:points.slice(-limit),source:'云端 · 每小时'}
 }catch{failed=true}
 const key=JSON.stringify([item.market_group,item.history_id])
 const points=read_rows('history_v3').filter(row=>row.values[key]>0&&Date.now()-Date.parse(row.time)<48*3600000).slice(-limit)
  .map(row=>({price:row.values[key],unit:'exalted',captured_at:row.time,item_name:item.name}))
 return {points,source:(failed?'云端暂不可用':'无对应云端记录')+' · 本机快照'}
}
export async function alert_market(items,current_league,signal){
 try{
  const response=await fetch('/api/hourly/windows?'+new URLSearchParams({league:current_league}),{signal,cache:'no-store'})
  if(response.ok)return price_movement(items,await response.json(),current_league)
 }catch{}
 return items
}
export function apply_prices(items){
 const merged=new Map(items.map(item=>[item.normalized_name,item]))
 for(const row of read_rows('prices')){
  const key=normalize_name(row.name)
  if(merged.get(key)?.price_source==='manual')continue
  merged.set(key,{...merged.get(key),...row,normalized_name:key,avg_price:row.price,plan_price_ex:null,history_id:null,price_source:'manual',change_1h:null,change_4h:null,change_24h:null})
 }
 return [...merged.values()]
}
export async function get_market(){
 const categories={Currency:'currency',Runes:'currency',Idols:'currency',UncutGems:'currency',LineageSupportGems:'currency',Verisium:'currency',Forgemarks:'currency',UniqueTablets:'unique',PrecursorTablets:'fragment',Fragments:'fragment',Essences:'essence',SoulCores:'soul_core',Ritual:'omen',Breach:'fragment',Delirium:'currency',Expedition:'currency',Abyss:'currency',UniqueWeapons:'unique',UniqueArmours:'unique',UniqueAccessories:'unique',UniqueFlasks:'unique',UniqueJewels:'unique',UniqueCharms:'unique',UniqueSanctumRelics:'unique'}
 let seasons=[]
 try{
  const response=await fetch('/api/leagues',{signal:AbortSignal.timeout(10000)})
  if(response.ok){
   const packet=await response.json()
   seasons=packet.data.map(row=>row.id).filter(Boolean)
   for(const kind of packet.market_categories||[]){
    if(/^[A-Z][A-Za-z0-9]{0,47}$/.test(kind)&&!categories[kind])categories[kind]=kind.startsWith('Unique')?'unique':'currency'
   }
  }
 }catch{}
 if(!league)league=seasons[0]
 if(!league)throw Error('无法确定赛季，请从市场行情选择赛季后进入。')
 if(seasons.length&&!seasons.includes(league)){
  // Reload all panels together so that old drafts and receipts never cross leagues.
  const next_url=new URL(location.href)
  const current=seasons[0]
  const next_league=league.startsWith('HC ')&&seasons.includes('HC '+current)?'HC '+current:current
  next_url.searchParams.set('league',next_league)
  next_url.searchParams.set('season_changed','1')
  location.replace(next_url.href)
  throw Error('上个赛季已结束，正在切换。旧账本已保留。')
 }
 const books=await Promise.all(Object.keys(categories).map(async type=>{
  try{
   const response=await fetch('/api/market?'+new URLSearchParams({league,type}),{signal:AbortSignal.timeout(18000),cache:'no-store'})
   if(response.ok){
    const book=await response.json()
    const age=Date.now()-Date.parse(book.fetchedAt)
    if(age>=-60000&&age<3600000&&[book,book.data,book.data?.core].every(entry=>!entry?.league||entry.league===league))return book
   }
  }catch{}
 }))
 const core=books[0]?.data?.core
 const factor=(book_core)=>book_core?.primary==='exalted'?1:Number(book_core?.rates?.exalted)
 const divine_rate=core?.primary==='divine'?factor(core):factor(core)/core?.rates?.divine
 const chaos_rate=core?.primary==='chaos'?factor(core):factor(core)/core?.rates?.chaos
 const rates={divineToExalted:Number.isFinite(divine_rate)&&divine_rate>0?divine_rate:null,chaosToExalted:Number.isFinite(chaos_rate)&&chaos_rate>0?chaos_rate:null}
 if(!rates.divineToExalted||!rates.chaosToExalted||!books[0]?.data?.lines?.length)throw Error('通货行情不完整或已过期，未使用固定汇率。请刷新重试。')
 const items=new Map()
 const variants=new Map()
 for(const book of books)for(const line of book?.data?.lines||[]){
  if(!line.name||!line.baseType||line.corrupted)continue
  const key=normalize_name(line.name)
  if(!variants.has(key))variants.set(key,new Set())
  variants.get(key).add(normalize_name(line.baseType))
 }
 const conflicts=new Set([...variants].filter(([,bases])=>bases.size>1).map(([name])=>name))
 const captured=[]
 const previous_key='history_v3'
 const missing=[]
 const history=read_rows(previous_key)
 const now=Date.now()
 const previous=[1,4,24].map(hours=>history.findLast(row=>Math.abs(now-Date.parse(row.time)-hours*3600000)<1800000))
 for(const [index,type] of Object.keys(categories).entries()){
  const book=books[index]
  const data=book?.data
  if(!data?.lines?.length||!['divine','exalted','chaos'].includes(data.core?.primary)){missing.push(type);continue}
  captured.push(Date.parse(book.fetchedAt))
  const metadata=new Map([...(data.core.items||[]),...(data.items||[])].map(item=>[item.id,item.name]))
  for(const line of data.lines){
   const item_name=line.name||metadata.get(line.id)
   const plain_name=item_name&&line.baseType&&conflicts.has(normalize_name(item_name))?item_name+' '+line.baseType:item_name
   if(!plain_name)continue
   const suffix=type==='PrecursorTablets'&&line.variant?' ['+line.variant+']':line.corrupted?' [Corrupted]':''
   const name=plain_name+suffix
   const quote=normalize_quote(type,line,data.core.primary,rates)
   if(!quote)continue
   const avg_price=quote.price,plan_price_ex=avg_price
   const listing=type.startsWith('Unique')||type==='PrecursorTablets'
   const history_id=market_identity(type,line,data.core.primary,listing)
   const history_key=JSON.stringify([type,history_id])
   const normalized_name=normalize_name(name)
   const existing=items.get(normalized_name)
   if(existing){
    if(existing.sample_count>=(line.listingCount||0))continue
   }
   const changes=previous.map(row=>history_id&&row?.values[history_key]?(avg_price/row.values[history_key]-1)*100:null)
   items.set(normalized_name,{id:existing?.id??(items.size+1),market_group:type,history_id,listing,trend_points:line.sparkline?.data,trend_unit:data.core?.primary,plan_price_ex,market_name:item_name,market_corrupted:!!line.corrupted,base_type:line.baseType,volume_ex:quote.volume,volume_primary:line.volumePrimaryValue,name,normalized_name,league,avg_price,category:categories[type],unit:'exalted',updated_at:new Date(Math.min(Date.parse(book.fetchedAt),Date.parse(books[0].fetchedAt))).toISOString(),sample_count:line.listingCount||0,price_source:'poe.ninja',change_1h:changes[0],change_4h:changes[1],change_24h:changes[2]})
  }
 }
 const list=[...items.values()]
 if(list.length&&(!history.length||now-Date.parse(history.at(-1).time)>3000000)){
  history.push({time:new Date().toISOString(),values:Object.fromEntries(list.filter(item=>item.history_id).map(item=>[JSON.stringify([item.market_group,item.history_id]),item.avg_price]))})
  // Keep a compact fallback if the browser shares its quota with build drafts.
  for(const size of [32,12,4,2]){
   try{save_rows(previous_key,history.slice(-size));break}
   catch{if(size===2)missing.push('本地历史存储已满')}
  }
 }
 return {items:list,rates,seasons,missing,oldest:Math.min(...captured),conflicts:conflicts.size,total:Object.keys(categories).length,covered:captured.length}
}
