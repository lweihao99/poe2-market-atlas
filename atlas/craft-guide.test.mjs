import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {craft_slots,craft_targets,craft_plan,craft_quote} from './src/lib/craft_guide.mjs'
import {parse_craft_exchange} from '../craft-exchange.js'

const name = 'Greater Essence of Abrasion'
const league = 'A'
const now = Date.UTC(2026,11,17,14)
const start = now/1000 - 3600
const quote = {name,league,price:4,units:100}
const digest = {league,start,quotes:[quote]}
const items = [{name,league,unit:'exalted',avg_price:5,updated_at:new Date(now).toISOString()}]
const data = {league,now,digest,items,slot:'heavy',target_id:'Abrasion',tier:1,start:'magic'}
test('only completed direct EX pairs count, regardless of order',()=>{
  const ex = 'Metadata/Items/Currency/CurrencyAddModToRare'
  const id = 'Metadata/Items/Currency/CurrencyGreaterEssencePhysical'
  const row = {league,market_pair:[ex,id],volume_traded:{[ex]:400,[id]:100}}
  const book = {next_change_id:start+3600,markets:[row,{...row,market_pair:[id,'other']},{...row,volume_traded:{[ex]:0,[id]:100}}]}
  assert.deepEqual(parse_craft_exchange(book,start),[quote])
  assert.deepEqual(parse_craft_exchange(book,start+3600),[])
  row.market_pair.reverse()
  assert.deepEqual(parse_craft_exchange(book,start),[quote])
})
test('league, stale, thin, conflicting and manual prices',()=>{
  assert.equal(craft_quote(name,data).price,4)
  assert.equal(craft_quote(name,{...data,league:'B'}).price,null)
  assert.equal(craft_quote(name,{...data,now:now+4*3600000}).price,null)
  assert.equal(craft_quote(name,{...data,digest:{...digest,quotes:[{...quote,units:49}]}}).price,5)
  assert.equal(craft_quote(name,{...data,items:[{...items[0],avg_price:9}]}).conflict,true)
  assert.equal(craft_quote(name,{...data,items:[{...items[0],price_source:'manual',unit:'divine'}],rates:{divineToExalted:200}}).price,1000)
  assert.equal(craft_quote(name,{...data,prices:{[name]:6}}).price,6)
})
test('slot-specific ranges and mutually exclusive starts',()=>{
  for(const slot of Object.keys(craft_slots)) {
    assert.ok(craft_targets(slot).length)
    for(const goal of craft_targets(slot)) assert.equal(goal.ranges.filter(Boolean).length,2)
  }
  assert.equal(craft_targets('bow').find(row=>row.id==='Haste').ranges[1],'14–16%')
  assert.equal(craft_targets('boots')[0].ranges[1],'+100–119')
  assert.equal(craft_targets('ring').some(row=>row.id==='the Body'),false)
  for(const patch of [{blocked:true},{conflict:true},{start:'rare'},{slot:'wand'}]) assert.ok(craft_plan({...data,...patch}).stop)
})
test('owned material still has opportunity cost, unknown base not free',()=>{
  assert.equal(craft_plan(data).mean,null)
  const plan=craft_plan({...data,base:3,inventory:{[name]:2}})
  assert.equal(plan.cash,0)
  assert.equal(plan.mean,7)
  const missing=craft_plan({...data,items:[],digest:null,base:3})
  assert.equal(missing.cash,null)
  assert.equal(missing.mean,null)
})
test('only preparation repeats, no implicit probability',()=>{
  const input={...data,start:'white',prices:{'Greater Orb of Transmutation':1},base:2}
  assert.equal(craft_plan(input).mean,null)
  const plan=craft_plan({...input,chance:50})
  assert.equal(plan.mean,10)
  assert.equal(plan.budget,16)
  assert.equal(plan.attempts,4)
  assert.equal(craft_plan({...input,chance:100}).budget,7)
})
test('existing sockets, quality and occupied runes are not bought again',()=>{
  const input={...data,start:'rare',finish:true,quality:15,gain:2,sockets:1,filled:1}
  assert.deepEqual(craft_plan(input).steps.map(row=>row.count),[3,1,1])
  assert.equal(craft_plan({...input,quality:22,sockets:2,filled:2}).steps.length,0)
  assert.ok(craft_plan({...input,filled:2}).stop)
})
test('capped unfinished trials cannot produce a craft verdict',async()=>{
  const output=await build({entryPoints:['src/lib/engines.ts'],bundle:true,format:'esm',write:false})
  const {evaluateCraftingPipeline:evaluate}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'))
  const stage={materials:[],successRatePct:1,onFailure:'brick_reset'}
  const result=evaluate({stages:[stage,stage,stage],finishedPrice:123,items:[],rates:{},baseCurrency:'exalted'})
  assert.ok(result.incomplete_trials>0)
  assert.equal(result.verdict,'neutral')
  assert.ok(Number.isNaN(result.expectedCost))
  assert.deepEqual(result.curve,[])
})

import {normalize_quote,market_identity,price_movement,lot_check,exchange_rows,history_points,chart_points,observed_market} from './src/lib/market_checks.mjs'
import {identify_decision} from './src/lib/identify.mjs'
const market_item={...items[0],price_source:'poe.ninja',volume_ex:55,market_group:'Essences',history_id:'k'}
test('an indicative price or incomplete path cannot create round trip profit',async()=>{
 const output=await build({entryPoints:['src/lib/engines.ts'],bundle:true,format:'esm',write:false})
 const module=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].contents).toString('base64'))
 const quotes=['Exalted Orb','Divine Orb','Chaos Orb'].map((name,i)=>({name,sample_count:99,unit:'exalted',avg_price:[1,222,10][i]}))
 const scan=pairs=>module.scanArbitrageOpportunities({items:quotes,capital:1000,goldMultiplier:1,minLiquidity:0,baseCurrency:'exalted',rates:{divineToExalted:222,chaosToExalted:10},pairs})
 assert.deepEqual(scan([]),[])
 quotes[1].bid_price=210
 quotes[1].ask_price=230
 assert.deepEqual(scan([{base_name:'Exalted Orb',quote_name:'Chaos Orb',rate:.1,reverse_rate:10,volume_ex:200}]),[])
})
test('completed EX digest supports comparison, not thin, stale or mismatched price signals',()=>{
 assert.equal(exchange_rows([market_item],digest,league,now)[0].gap.toFixed(1),'-20.0')
 assert.equal(exchange_rows([{...market_item,price_source:'manual'}],digest,league,now)[0].reference,null)
 assert.equal(exchange_rows([market_item],digest,'other',now).length,0)
 assert.equal(exchange_rows([market_item],digest,league,now+3*3600000).length,0)
 assert.equal(exchange_rows([market_item],digest,league,now-1).length,0)
 assert.equal(exchange_rows([market_item],{...digest,quotes:[{...quote,units:49}]},league,now)[0].thin,true)
 assert.equal(craft_quote(name,{...data,digest:null,now:now+3600000}).price,null)
})
test('round trip uses actual lot cost and optional third currency quantity',()=>{
 const lot={buy:100,fee:10,quantity:10,target:10,sale:''}
 assert.equal(lot_check(lot).even,11)
 assert.equal(lot_check(lot).net,null)
 assert.equal(lot_check({...lot,quantity:1.5}),null)
 assert.equal(lot_check({...lot,sale:9}).net,-20)
 assert.equal(lot_check({...lot,triangular:true,received:3,sale:40}).net,10)
})
test('all books share one FX, preserve corrupted variants and do not trigger on manual prices',()=>{
 const rates={divineToExalted:240,chaosToExalted:10}
 assert.equal(normalize_quote('PrecursorTablets',{primaryValue:2},'divine',rates).price,480)
 assert.equal(normalize_quote('Currency',{id:'exalted',primaryValue:.004},'divine',rates).price,1)
 assert.equal(normalize_quote('Currency',{primaryValue:10},'old',rates),null)
 assert.equal(market_identity('UniqueJewels',{id:4,detailsId:'a',baseType:'Ruby',corrupted:false},'divine',true),'["a","Ruby","",false,"divine"]')
 assert.equal(observed_market({...market_item,price_source:'manual'},league,now),false)
 assert.equal(observed_market(market_item,league,now+3600000),false)
})
test('cloud comparisons separate missing and zero changes, preserve tiny prices and chart gaps',()=>{
 const packet={league,time:now,rows:[[JSON.stringify(['Essences','k']),[[0,false],null,[50,true]],now]]}
 const result=price_movement([market_item],packet,league,now)[0]
 assert.deepEqual([result.change_1h,result.change_4h,result.change_24h],[0,null,50])
 assert.deepEqual(result.weak_periods,['24h'])
 const points={league,type:'Essences',identity:'k',rows:[{time:now-7200000,value:1},{time:now,value:.00032}]}
 assert.deepEqual(chart_points(history_points(points,market_item,league,now)).map(row=>row.price),[1,null,.00032])
 assert.deepEqual(history_points({...points,identity:'other'},market_item,league,now),[])
})
test('editing one jewel tier does not refresh stale evidence for the others',()=>{
 const draft={edited:now,measured:true,outcomes:[{id:'a',customPriceDiv:3},{id:'b',customPriceDiv:5}],counts:{a:28,b:2},price_times:{a:now,b:now-80*3600000}}
 assert.equal(identify_decision({usable:true,median:80},draft,200,now).label,'保留未鉴定')
})
