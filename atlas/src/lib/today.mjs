import {build_fit,plan_routes} from './farm_plan.mjs'
import {normalize_quote} from './market_checks.mjs'
import {decision_guard,rerank_decisions,action_text,boss_change,sustain_options} from '../../../public/decisions.js'

export const categories=['Currency','PrecursorTablets','Fragments','Expedition','Breach','Delirium','Abyss','Ritual','Runes','UncutGems']
const hour=3600000
const fresh=(time,now,max=hour)=>Number.isFinite(time)&&time<=now+60000&&now-time<max

export function current_report(rows,league){
 return rows.filter(({value})=>value?.league===league&&value.analysis_mode==='live_character')
  .sort((a,b)=>(Date.parse(b.value.generated_at)||0)-(Date.parse(a.value.generated_at)||0))[0]
}

export function current_books(raw,league,now){
 const books={},items=[]
 for(const type of categories){
  const book=raw[type],data=book?.data
  if(!Array.isArray(data?.lines)||!data.lines.length||!fresh(Date.parse(book.fetchedAt),now)||
    !['divine','exalted','chaos'].includes(data.core?.primary)||[book,data,data.core].some(part=>part.league&&part.league!==league))continue
  books[type]=book
 }
 const core=books.Currency?.data.core
 const factor=core?.primary==='exalted'?1:core?.rates?.exalted
 const rate=unit=>factor/(core?.primary===unit?1:core?.rates?.[unit])
 const rates={divineToExalted:rate('divine'),chaosToExalted:rate('chaos')}
 for(const [type,book] of Object.entries(books)){
  const data=book.data
  const names=new Map([...(data.core.items||[]),...(data.items||[])].map(item=>[item.id,item.name]))
  for(const line of data.lines){
   const label=line.name||names.get(line.id)
   const tablet=type==='PrecursorTablets'
   if(!label||line.corrupted||(!tablet&&!(line.volumePrimaryValue>=10)))continue
   const quote=normalize_quote(type,line,data.core.primary,rates)
   if(!quote)continue
   items.push({name:label+(tablet&&line.variant?' ['+line.variant+']':''),league,unit:'exalted',avg_price:quote.price,market_group:type,
    updated_at:book.fetchedAt,volume_ex:quote.volume,sample_count:line.listingCount})
  }
 }
 return {books,items,rate:rates.divineToExalted,missing:categories.filter(key=>!books[key])}
}

export function upgrade_plan(report,league,books,now){
 if(!report)return {title:'同步当前角色',detail:'本赛季还没有官方角色的 PoB2 报告。',sync:true}
 const blocked=decision_guard(report,league,now)
 if(blocked)return {title:report.baseline?.SpiritUnreserved<0?'检查精魂预留':'重新核对角色',detail:blocked,sync:true}
 const fight=report.boss_rotation?.current
 const deficits=['normal','slow','long'].map(key=>fight?.[key]).filter(Boolean)
 const life=deficits.some(row=>row.life_net<0||row.blocked==='Life')
 const mana=deficits.some(row=>row.mana_net<0||row.blocked==='Mana')
 if(life||mana||fight?.stable===false||report.boss_rotation?.blocked){
  const target=[life&&'生命',mana&&'魔力'].filter(Boolean).join('与')
  const repair=report.boss_rotation.blocked?null:sustain_options(report.boss_rotation).options[0]?.row
  const result={title:target?'先补'+target+'续航':'先核对攻坚循环',detail:'攻坚循环未通过持续输出检查，先到报告查看资源消耗和辅助搭配，暂缓付费升级。'}
  if(repair&&fight?.normal&&fight.long){
   result.detail=boss_change(repair.choice)
   result.recovery={repair,fight}
   if(report.decisions&&Number.isFinite(report.budget_divine)){
    const ranked=rerank_decisions(report,league,books,report.budget_divine,'balanced',now)
    const next=ranked.paid?.find(row=>row.defence>=0&&row.damage>=0)
    if(next)result.preview={...next,label:action_text(next)}
   }
  }
  return result
 }
 if(!report.decisions||!Number.isFinite(report.budget_divine))return {title:'补充升级模拟',detail:'缺少可比较的升级方案或预算，请用 PoB2 重新模拟。',sync:true}
 const ranked=rerank_decisions(report,league,books,report.budget_divine,'balanced',now)
 if(ranked.blocked)return {title:'暂缓购买',detail:ranked.blocked}
 const top=ranked.paid.find(row=>row.defence>=0&&row.damage>=0)
 if(top)return {title:action_text(top),detail:top.inputs.map(item=>item.name+' × '+item.count).join(' · '),top,
  stamp:Math.min(...top.inputs.map(item=>Date.parse(item.at))),partial:ranked.errors.length>0}
 const roll=(report.growth_plan?.rolls||[]).filter(row=>row.checks_passed&&row.balanced_gain>0&&row.damage_gain>=0&&row.defence_gain>=0)
  .sort((a,b)=>b.balanced_gain-a.balanced_gain)[0]
 const reason=ranked.errors.length?'部分耗材缺少可靠行情。':'预算内暂无通过核价且伤害与生存均不下降的方案。'
 return roll?{title:roll.slot+' · '+roll.after,detail:reason+'可先找这条词缀，成品仍需模拟。',roll}:{title:'暂缓购买',detail:reason}
}

export function daily_plan({league,report,raw,sessions,prefs,packet},now=Date.now()){
 const {books,items,rate,missing}=current_books(raw,league,now)
 const fit=build_fit(report&&!decision_guard(report,league,now)?{...report,main_skill:report.sync_check.skill}:null,league,now)
 const routes=plan_routes(items,league,sessions,fit,now,prefs,packet)
 const options=routes.filter(route=>route.viable&&route.suitable&&route.priority>=3&&!route.settings.manual)
 const route=options[0]
 let upgrade
 try{upgrade=upgrade_plan(report,league,books,now)}catch{upgrade={title:'重新核对升级模拟',detail:'这份报告缺少完整的模拟数据。',sync:true}}
 return {route,options,fit,rate,missing,upgrade}
}

export function daily_moves(packet,league,hours,favorites,plan,now=Date.now()){
 if(packet?.league!==league||!fresh(packet.time,now,1.5*hour)||!Array.isArray(packet.items))return null
 const index=packet.hours?.indexOf(hours)
 if(!(index>=0))return null
 const keys=new Set(favorites.filter(row=>row.league===league).map(row=>JSON.stringify([row.type,String(row.id),row.base||'',row.variant||'',row.corrupted??null])))
 const {route,upgrade}=plan
 const materials=new Set((upgrade.top||upgrade.preview)?.inputs.map(input=>input.name))
 const targets=new Set(route?[route.target,route.base+' Tablet',route.settings.pair&&route.addon+' Tablet']:[])
 const changes=[]
 let eligible=0
 for(const item of packet.items){
  const pair=item.changes?.[index]
  if(!pair||!fresh(item.time,now,1.5*hour))continue
  const [change,previous,start]=pair
  if(![change,previous,start,item.price].every(Number.isFinite)||previous<=0||item.price<=0||Math.abs(item.time-start-hours*hour)>1200000)continue
  eligible++
  if(!change)continue
  let parts
  try{parts=JSON.parse(item.identity)}catch{continue}
  if(!Array.isArray(parts))continue
  const [id,base,variant,corrupted]=parts
  const saved=keys.has(JSON.stringify([item.type,id,base,variant,corrupted]))
  const tag=saved?'已收藏':!corrupted&&['Currency','Runes','UncutGems'].includes(item.type)&&materials.has(item.name)?'升级耗材':!corrupted&&categories.includes(item.type)&&targets.has(item.name)?'刷图相关':''
  changes.push({...item,base,variant:[variant,corrupted?'腐化':''].filter(Boolean).join(' · '),change,previous,start,hours,tag})
 }
 changes.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))
 const relevant=changes.filter(item=>item.tag)
 const market=changes.filter(item=>!item.tag)
 const highlights=[...relevant.slice(0,4),...market.filter(item=>item.change>0).slice(0,2),...market.filter(item=>item.change<0).slice(0,2),...changes]
 return {eligible,changes,relevant,highlights:[...new Set(highlights)].slice(0,8)}
}
