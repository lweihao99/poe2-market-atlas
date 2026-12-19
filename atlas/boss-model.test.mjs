import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

const output=await build({entryPoints:['src/lib/engines.ts'],bundle:true,format:'esm',write:false})
const {evaluateUnidGamble:evaluate_unid,PINNACLE_BOSSES:bosses,evaluateBossingRoster:evaluate}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'))
const options={items:[],rates:{divineToExalted:200,chaosToExalted:5},baseCurrency:'exalted',difficulty:4,extraCostMultiplier:1.2,simRuns:50}
const boss={...bosses[0],id:'sample',exclusiveSlotChanceByTier:[1,1,1,1,1],drops:[
  {itemName:'Example',minDifficulty:0,poolType:'exclusive',dropRatePct:100,isJackpot:true,fallbackPriceEx:500}
]}
function simulate(scenario){
 return evaluate({...options,bosses:[boss],items:[{normalized_name:'example',name:'Example',avg_price:100,unit:'exalted'}],scenarios:{'sample:4':scenario}})[0]
}
test('failure pays the full entry cost and receives no jackpots',()=>{
 const row=simulate({total_cost:20,clear_pct:0})
 assert.deepEqual([row.expectedNet,row.simP10Net,row.simP90Net,row.dryStreakProbPct,row.runsFor90PctJackpot],[-20,-1000,-1000,100,null])
 assert.equal(row.simHistogram.length,1)
 assert.equal(row.simHistogram[0].isLoss,true)
})
test('sale haircut, clear probability and ticket override affect analytical and sampled returns',()=>{
 const row=simulate({total_cost:20,clear_pct:50,sale_pct:80})
 assert.deepEqual([row.expectedGross,row.expectedNet,row.break_even_clear,row.jackpotHitProbPct,row.floorNet],[40,20,0.25,50,-20])
 assert.ok(Math.abs(row.simP50Net-1000)<160)
 const free=simulate({total_cost:0,sale_pct:0})
 assert.equal(free.cost_verified,true)
 assert.equal(free.simP50Net,0)
 assert.equal(simulate({}).cost_verified,false)
})
test('Breachlord Sac pricing stays separate from Breachstone and missing tickets remain flagged',()=>{
 const items=['Breachstone','Breachlord Sac'].map((name,index)=>({name,normalized_name:name.toLowerCase(),avg_price:index?900:140,unit:'exalted'}))
 const target=bosses.find(row=>row.id==='xesht')
 const run=items=>evaluate({...options,items,bosses:[target]})[0]
 assert.equal(run(items).ticketCost,1080)
 assert.equal(run(items.slice(0,1)).cost_verified,false)
})
test('corrupted reference requires the correct jewel base and never overrides manual pricing',()=>{
 const jewel={name:'Prism of Belief [Corrupted]',base_type:'Diamond',normalized_name:'prism of belief [corrupted]',avg_price:12,unit:'exalted'}
 const find=items=>evaluate({...options,items,bosses:[bosses[0]]})[0].dropBreakdown.find(row=>row.itemName==='Prism of Belief')
 assert.equal(find([jewel]).effectivePrice,12)
 assert.equal(find([{...jewel,base_type:'Ruby'}]).effectivePrice,0)
 assert.equal(find([jewel,{...jewel,name:'Prism of Belief',normalized_name:'prism of belief',avg_price:85,price_source:'manual'}]).effectivePrice,85)
})

import {ticket_bounds,quote_summary,identify_risk} from './src/lib/season_sim.mjs'
test('ticket limits account for failure, sale discount and optional drops',()=>{
 const data={cost:32,clear:.5,sale:.8,other:4,main:[10,30,100].map(price=>({name:String(price),price})),extra:[{price:25,p:.2}]}
 const bounds=ticket_bounds(data)
 assert.equal(bounds.low,8)
 assert.equal(bounds.high,44)
 assert.equal(bounds.min,16/28)
 assert.equal(bounds.max,24/36)
 assert.equal(ticket_bounds({...data,cost:45}).max,null)
 assert.equal(ticket_bounds({...data,cost:8}).max,0)
 assert.deepEqual(ticket_bounds({...data,main:[...data.main,{name:'missing',price:null}]}).missing,['missing'])
})
test('unid quotes resist outliers and reject partial parses',()=>{
 assert.equal(quote_summary('2，3 200').median,3)
 assert.equal(quote_summary('2,3').median,2.5)
 for(const raw of ['','-1','1 0','2 div','1.2.3'])assert.equal(quote_summary(raw),null)
})
test('ties are not wins and disabled tiers do not affect break-even',()=>{
 const outcomes=[1,3,200].map((defaultPriceDiv,id)=>({id,defaultPriceDiv,probPct:[8,2,0][id]}))
 const result=evaluate_unid({...options,baseCurrency:'divine',unidPrice:1,outcomes,sellingFrictionPct:0,fromMarket:false})
 assert.equal(result.winProbPct,20)
 assert.equal(result.lossProbPct,0)
 assert.equal(result.jackpotPrice,3)
 assert.deepEqual(identify_risk(result.tiers,2),{baseline:1,needed:.5,chance:20})
 assert.equal(identify_risk(result.tiers,4).needed,null)
 assert.equal(identify_risk([],2),null)
})

import {jewel_catalog} from './src/lib/jewel_catalog.mjs'
test('jewel catalogue separates base, corruption, and future listings from roll assumptions',()=>{
 const row={market_group:'UniqueJewels',market_name:'Grand Spectrum',market_corrupted:false,base_type:'Ruby',avg_price:9}
 const catalog=jewel_catalog([row,{...row,market_name:'Voices',base_type:'Sapphire'},{...row,market_name:'New Jewel'}])
 assert.equal(catalog.filter(item=>!item.reference).length,13)
 assert.equal(new Set(catalog.map(item=>item.id)).size,catalog.length)
 assert.equal(catalog.find(item=>item.id==='voices').row,undefined)
 assert.deepEqual(catalog.find(item=>item.id==='voices').outcomes.map(item=>item.label),['2 孔','3 孔','4 孔'])
 assert.equal(catalog.filter(item=>item.itemName==='Grand Spectrum'&&item.row).length,1)
 assert.equal(catalog.find(item=>item.itemName==='New Jewel').reference,true)
 assert.ok(catalog.every(item=>item.outcomes.every(tier=>tier.probPct===0)))
})

import {jewel_quote} from './src/lib/jewel_catalog.mjs'
test('automatic unid needs a fresh matching book, base and 10 listings',()=>{
 const now=Date.parse('2026-12-17'),preset={itemName:'Voices',base:'Sapphire'}
 const row={name:'Voices',base:'Sapphire',variant:'unidentified',listings:10,latest:'2026-12-17'}
 const read=patch=>jewel_quote({league:'Test',variant:'unidentified',checked:now,rows:[row],...patch},preset,'Test','unidentified',now)
 assert.equal(read({}).usable,true)
 assert.equal(read({stale:true}).usable,false)
 assert.equal(read({rows:[{...row,listings:9}]}).usable,false)
 assert.equal(read({rows:[{...row,latest:'2026-12-14'}]}).usable,false)
 assert.equal(read({rows:[{...row,base:'Ruby'}]}),null)
 assert.equal(read({league:'Other'}),null)
})

import {map_projection,build_fit,plan_routes} from './src/lib/farm_plan.mjs'
import {identify_decision,sale_options} from './src/lib/identify.mjs'
test('map costs include both tablets, failures and selling discounts without inventing secondary drops',()=>{
 const route={price:10,unit:2,second:20}
 const settings={pair:true,uses:10,second_uses:5,stone:1,roll:2,minutes:3,clear:50,sale:80,count:100,other:50}
 const result=map_projection(route,settings)
 assert.equal(result.cost,8)
 assert.equal(result.net,2)
 assert.equal(result.hourly,40)
 assert.equal(result.needed,75)
 assert.equal(result.without_target,-6)
 assert.equal(map_projection(route,{...settings,clear:0}).net,-8)
 assert.ok(map_projection({...route,second:null},settings).error)
 assert.ok(map_projection(route,{...settings,uses:0}).error)
 assert.equal(map_projection({...route,unit:null},settings).net,null)
})

test('league, report completeness, stale prices and new cost can change the plan',()=>{
 const now=Date.now(),date=new Date(now).toISOString()
 const profile={generated_at:date,league:'L',import_gaps:{skills:['Slicing Winds']}}
 const fit=build_fit(profile,'L',now)
 assert.ok(fit.fast&&!fit.safe)
 assert.ok(!build_fit(profile,'Other',now).fast)
 const items=['Breach Tablet [Normal]','Breach Splinter','Expedition Tablet [Normal]','Expedition Logbook'].map((name,index)=>({name,league:'L',unit:'exalted',avg_price:[40,1,7,50][index],updated_at:date}))
 const sessions=[1,2,3].map(()=>({strategy:'breach',setup:'Breach',league:'L',recorded_at:date,maps_run:10,basis:'settled',duration_minutes:30,gross_return_ex:90,investment_ex:40}))
 assert.equal(plan_routes(items,'L',[],fit,now)[0].key,'expedition')
 const best=plan_routes(items,'L',sessions,fit,now)[0]
 assert.equal(best.key,'breach')
 assert.equal(best.stress,100)
 assert.equal(plan_routes(items,'L',sessions,fit,now,{breach:{roll:6}})[0].key,'expedition')
 assert.equal(plan_routes(items,'L',sessions,fit,now+86400000)[0].priority,0)
})
test('unidentified decisions never infer identification EV from finished prices or a single jackpot',()=>{
 const now=Date.now(),unid={usable:true,median:100}
 const draft={measured:true,edited:now,outcomes:[{id:'a',customPriceDiv:0.1},{id:'b',customPriceDiv:100}],counts:{a:29,b:1}}
 assert.equal(identify_decision(unid,draft,200,now).label,'卖未鉴定')
 draft.outcomes[0].customPriceDiv=1
 assert.equal(identify_decision(unid,draft,200,now).label,'可考虑自鉴')
 assert.equal(identify_decision(unid,draft,200,now+4*86400000).label,'保留未鉴定')
 assert.equal(identify_decision(null,draft,200,now).label,'先核价')
 const rows=['A','B'].map(base=>({base,name:'Same',variant:'unidentified'}))
 assert.equal(sale_options({unidentified:{league:'L',rows,variant:'unidentified'}},'L','Same',null,[]).unid,null)
})

import {ticket_choice} from './src/lib/tickets.mjs'
import {encounter} from './src/lib/encounter.mjs'
import {readFileSync as read_file} from 'node:fs'

test('buy versus farm accounts for time, other expenses, and selling owned tickets',()=>{
 const row={ticket:100,cost:120,gross:160,minutes:6,stress:-10}
 const prefs={time:15,income:240,expense:20}
 const pick=ticket_choice(row,prefs)
 assert.deepEqual([pick.net,pick.hourly,pick.limit,pick.own,pick.saved],[40,400,20,60,20])
 assert.match(pick.title,/自刷/)
 assert.match(ticket_choice(row,{...prefs,time:21}).title,/买票/)
 assert.equal(ticket_choice(row,{...prefs,expense:-10}).own,90)
 assert.equal(ticket_choice({...row,ticket:null},prefs).own,undefined)
 assert.equal(ticket_choice({...row,gross:null},prefs).own,null)
 assert.match(ticket_choice({...row,gross:115},prefs).title,/卖/)
 assert.match(ticket_choice({...row,thin:true},prefs).title,/核价/)
 assert.equal(ticket_choice(row,{...prefs,time:NaN}).farm,undefined)
})
test('all catalog entries can be previewed even when missing evidence or a fixed pool',()=>{
 const list=JSON.parse(read_file(new URL('./src/lib/boss_catalog.json',import.meta.url)))
 for(const entry of list){
  const sim=encounter({entry,league:'Test',evidence:null,quote:()=>({value:20}),cost:5,rate:200,config:{mode:'equal'},trials:1})
  if(!entry.names.length)assert.equal(sim.extras.length,4)
  if(entry.main_pool?.length>1){
   assert.ok(Math.abs(sim.results.gross-20)<1e-6)
   assert.ok(Math.abs(sim.stress-15)<1e-6)
  }
 }
})

import {tablet_search,waystone_search} from './src/lib/farm_mods.mjs'
test('map projection uses the same FX rate, optional tablets, fresh currency and explicit material fees',()=>{
 const now=Date.now(),date=new Date(now).toISOString()
 const rows=['Expedition Tablet [Normal]','Expedition Tablet [Magic]','Irradiated Tablet [Normal]','Expedition Logbook','Orb of Alchemy','Chaos Orb'].map((name,index)=>({
  name,league:'L',unit:'exalted',avg_price:999,plan_price_ex:[8,3,7,50,1,2][index],updated_at:date,price_source:'poe.ninja',sample_count:40,market_group:index<3?'PrecursorTablets':'Currency'
 }))
 const fit=build_fit({league:'L',generated_at:date,baseline:{FireResist:58,ColdResist:75,LightningResist:75,SpiritUnreserved:0,CombinedDPS:50}},'L',now)
 const choose=(draft={},items=rows)=>plan_routes(items,'L',[],fit,now,{expedition:draft}).find(plan=>plan.key==='expedition')
 const first=choose()
 assert.equal(first.main.variant,'Magic')
 assert.equal(first.cost,1.3)
 assert.equal(first.result.net,null)
 assert.equal(choose({manual:true,count:1}).result.net,3.2)
 assert.equal(first.result.needed,1)
 const pair=choose({pair:true,chaos:.5,stone:2,roll:1,uses:5})
 assert.equal(pair.cost,6.3)
 assert.equal(pair.result.extra,.7)
 assert.ok(pair.priority<3)
 assert.equal(choose({variant:'Normal'}).cost,1.8)
 assert.equal(choose({},rows.map(row=>({...row,updated_at:new Date(now-3601000).toISOString()}))).priority,0)
 assert.equal(choose({},rows.map(row=>({...row,league:'X'}))).priority,0)
 assert.equal(choose({},rows.map(row=>({...row,sample_count:1}))).priority,0)
 assert.ok(choose({uses:11}).result.error)
 assert.ok(choose({chaos:2},rows.slice(0,-1)).result.error)
})
test('actual returns never mix labelled single and paired sessions or estimated records',()=>{
 const now=Date.now(),date=new Date(now).toISOString()
 const sessions=['Expedition','Expedition+Irradiated'].flatMap((setup,index)=>[1,2,3].map(()=>({strategy:'expedition',setup,league:'L',recorded_at:date,maps_run:10,basis:'settled',duration_minutes:30,gross_return_ex:index?200:90,investment_ex:20})))
 sessions.push({...sessions[0],basis:'estimate',gross_return_ex:20000})
 const items=['Expedition Tablet [Normal]','Irradiated Tablet [Normal]','Expedition Logbook'].map(name=>({name,league:'L',unit:'exalted',avg_price:10,updated_at:date}))
 const result=pair=>plan_routes(items,'L',sessions,{safe:true,fast:true,reliable:true},now,{expedition:{pair}})[0].result
 assert.equal(result(false).net,8)
 assert.equal(result(true).net,18)
})
test('search plans use current translated database effects, no hardcoded pool fallback, no old Ritual assignment',()=>{
 const mod=(group,tags,en,cn)=>({group,tags,kind:'mod',pool:'normal',side:'Prefix',ilvl:1,lines:[en],cn:[cn]})
 const rows=[mod('Expedition_Tablet','log','Quantity of Expedition Logbooks','先祖秘藏日志数量提高'),
  mod('Expedition_Tablet','risk','Map has 1 additional random Modifiers','地图拥有额外的随机词缀'),
  mod('Waystones_top_tier','MapMonsterChaosDamage','Monsters deal 10% of Damage as Extra Chaos','额外混沌伤害')]
 const tab=tablet_search(rows,'Expedition','us')
 assert.deepEqual(tab.good.expressions,['"logbook"'])
 assert.deepEqual(tab.bad.expressions,['"random mod"'])
 assert.deepEqual(tablet_search(rows,'Ritual','cn').good.expressions,[])
 const map=waystone_search(rows,{reliable:true,deficits:[{id:'Chaos'}],stats:{}},'cn','Waystones_top_tier')
 assert.deepEqual(map.expressions,['"额外混沌"'])
 assert.equal(plan_routes([],'L',[],{}).find(row=>row.key==='ritual').target,'Omen of Whittling')
})

import {ticket_limits,price_issue} from './src/lib/tickets.mjs'
test('ticket limits deduct battle time and non-ticket expenses with separate stress scenario',()=>{
 const row={ticket:100,cost:120,gross:160,minutes:6,stress:-10}
 assert.deepEqual(ticket_limits(row,240),{even:140,target:116,defensive:66,margin:-34})
 assert.equal(ticket_limits({...row,stress:null},240).defensive,null)
 assert.equal(ticket_limits({...row,ticket:null},240),null)
 assert.equal(ticket_limits({...row,minutes:0},240),null)
 assert.equal(ticket_limits({...row,stress:-90},240).defensive,-14)
})
test('ticket evidence distinguishes listings, traded volume and overrides',()=>{
 const row={updated_at:new Date().toISOString(),listing:true,sample_count:4}
 assert.equal(price_issue({value:50,row}),'挂单不足')
 assert.equal(price_issue({value:50,row:{...row,listing:false,volume_ex:250}}),'')
 assert.equal(price_issue({value:50,row:{...row,market_corrupted:true}}),'腐化替代')
 assert.equal(price_issue({value:50,row},Date.now()+3600000),'报价过期')
})

import {ticket_screen} from './src/lib/tickets.mjs'
test('batch capital, missing stress, target pace and verified sample are independent constraints',()=>{
 const rows=[{cost:20,hourly:12,stress_hourly:null},{cost:10,hourly:18,stress_hourly:11,verified:true},{cost:10,hourly:11,stress_hourly:9},{cost:null,hourly:null}]
 const screen=options=>ticket_screen(rows,{budget:100,runs:10,income:10,rule:'all',...options})
 assert.equal(screen({}).matches.length,2)
 assert.equal(screen({rule:'target',budget:null}).matches.length,3)
 assert.deepEqual(screen({rule:'safe',budget:null}).matches,[rows[1]])
 assert.equal(screen({verified:true,budget:99}).matches.length,0)
 assert.equal(screen({budget:0}).matches.length,0)
 assert.ok(screen({runs:1.1}).error)
})

import {boss_location,boss_pages,boss_path} from './src/lib/boss_navigation.mjs'
test('boss links preserve league, match exact pages and prefer explicit selections',()=>{
 const entries=[{key:'test'},{key:'sevira'}]
 for(const page of Object.keys(boss_pages)){
  const url=new URL(boss_path('https://example.test/atlas.html?league=HC+Test&boss=test#boss',page,entries[1]),'https://example.test')
  assert.equal(url.searchParams.get('league'),'HC Test')
  assert.equal(url.hash,'#boss')
  assert.deepEqual(boss_location(url.search,entries,'test',0),{page,index:1})
 }
 assert.deepEqual(boss_location('?boss_page=records',entries,'sevira',0),{page:'records',index:1})
 assert.deepEqual(boss_location('?boss_page=constructor&boss=bad',entries,'sevira',0),{page:'overview',index:0})
})
