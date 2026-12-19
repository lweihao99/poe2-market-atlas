import test from 'node:test'
import assert from 'node:assert/strict'
import {farm_parse,farm_index,farm_evidence} from './farm-evidence.js'
import {plan_routes} from './atlas/src/lib/farm_plan.mjs'
const now=Date.now(),league='Current'
const stream=data=>'<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify(data)])+')</script>'
const path='/poe2/strategy/test-12345678'
const index_html='<a href="'+path+'"></a>'+stream({initialStrategies:[{strategyId:'12345678-100',slug:'test',league,forLeague:'Old',mechanicSlugs:['ritual']}]})
const entry=farm_index(index_html,'kalandra')[0]
const data={strategy:{name:'Ritual test',enabled:true,status:'published',verified:true,forLeague:league,leagueVersion:'1.0'},game:'poe2',calculated:false,mechanics:[{mechanic:{name:'Ritual',realmType:'atlas'}}],
 items:[{itemId:'a',itemName:'Divine Orb'},{itemId:'b',itemName:'Chaos Orb'}],catalog:[{id:'one',kind:'precursor_tablet',name:'Ritual Tablet'}],consumables:[],
 presets:[{name:'Map',map:{tier:15},measuredRuns:50,measured:{fixed:true,runs:50,modifiers:[{modifierId:'one',quantity:1}],baseline:{unit:'run',runs:50,drops:[{itemId:'a',perEncounter:0.1},{itemId:'b',perEncounter:2}]}}}]}
const parse=initial=>farm_parse(stream({initial}),entry,'kalandra',league)
const sample={...parse(data)[0],checked:now}
test('league of measured runs is separate from the current market, non-map units and incomplete counts stay out',()=>{
 assert.equal(entry.league,'Old')
 assert.equal(sample.setup,'Ritual')
 assert.deepEqual(sample.drops.map(row=>row.total),[5,100])
 assert.equal(parse({...data,calculated:true}).length,0)
 const copy=structuredClone(data)
 copy.presets[0].measured.baseline.unit='encounter'
 assert.equal(parse(copy).length,0)
 copy.presets[0].measured.baseline.unit='run'
 copy.presets[0].measured.baseline.drops[0].perEncounter=null
 assert.equal(parse(copy).length,0)
 assert.equal(parse({...data,consumables:[{quantity:1} ]})[0].comparable,false)
})
test('Farm of Exile separates batch loot from expenses per map, rejects archives and mismatched denominators',()=>{
 const table=(name,n)=>'<table><tr><th>Item</th><th>Count</th></tr><tr><td>'+name+'</td><td>'+n+'</td></tr></table>'
 const html='Ritual Current 1.0 Based on 50 maps Expenses for one map '+table('Ritual Tablet',0.1)+' Profits '+table('Chaos Orb',30)+' Basis: 50 observed maps'
 const read=text=>farm_parse(text,entry,'exile',league)
 assert.equal(read(html)[0].drops[0].total,30)
 assert.equal(read(html)[0].comparable,false)
 assert.equal(read('Archived strategy '+html).length,0)
 assert.equal(read(html.replace('50 observed','51 observed')).length,0)
 assert.equal(read(html.replace('Current','Old')).length,0)
})
const quotes=[['Ritual Tablet [Magic]',10],['Omen of Whittling',100],['Divine Orb',200],['Chaos Orb',5]].map(([name,avg_price])=>({name,avg_price,league,updated_at:new Date(now).toISOString(),unit:'exalted'}))
const select=(record=sample,items=quotes,draft={},sessions=[])=>plan_routes(items,league,sessions,{safe:true,fast:true,reliable:true},now,{ritual:draft},{league,sources:[{records:[record,record]}]}).find(row=>row.base==='Ritual')
test('one setup, no duplicate sample, fresh market basket revalues dynamically and removes top item in stress test',()=>{
 const row=select()
 assert.equal(row.samples.length,1)
 assert.equal(row.priority,5)
 assert.equal(row.result.gross,27)
 assert.equal(row.result.net,26)
 assert.equal(row.stress,96)
 assert.equal(select(sample,quotes.map(item=>item.name==='Chaos Orb'?{...item,avg_price:10}:item)).result.net,35)
 assert.equal(select(sample,quotes.map(item=>item.name==='Chaos Orb'?{...item,avg_price:.1}:item)).priority,2)
})
test('incomplete samples, stale quotes, cross-league, custom and unlabelled personal records never drive recommendation',()=>{
 for(const patch of [{stale:true},{maps:29},{comparable:false},{setup:'Ritual+Irradiated'},{league:'Old'},{checked:now-86400001}]){
  assert.equal(select({...sample,...patch}).result.net,null)
 }
 assert.equal(select(sample,quotes.slice(0,3)).result.net,null)
 assert.equal(select(sample,quotes.map(row=>row.name==='Chaos Orb'?{...row,updated_at:new Date(now-3600001)}:row)).result.net,null)
 const custom=select(sample,quotes,{manual:true,count:100})
 assert.ok(custom.result.net>100)
 assert.ok(custom.priority<5)
 const sessions=Array.from({length:3},()=>({strategy:'ritual',league,recorded_at:new Date(now),maps_run:10,basis:'settled',duration_minutes:30,gross_return_ex:90,investment_ex:40}))
 assert.equal(select(sample,quotes,{},sessions).priority,5)
 assert.equal(select(sample,quotes,{},sessions.map(row=>({...row,setup:'Ritual'}))).priority,6)
})
test('collector refreshes without a browser, caches per league, filters old data and retries failed feeds',async t=>{
 let value=null
 const db={prepare:()=>({bind:(...args)=>({first:async()=>value?{value}:null,run:async()=>{value=args[3]}})})}
 const fetch_mock=t.mock.method(globalThis,'fetch',async url=>new Response(url.includes('kalandra')?index_html:stream({strategies:[]})))
 const first=await farm_evidence({DB:db},league,now)
 assert.equal(first.sources[0].older.length,1)
 assert.equal(first.sources[0].records.length,0)
 assert.equal(first.next,now+21600000)
 await farm_evidence({DB:db},league,now+3600000)
 assert.equal(fetch_mock.mock.calls.length,2)
 fetch_mock.mock.mockImplementation(async url=>new Response(url.includes('kalandra')?(url.endsWith('strategies')?index_html.replace('Old',league):stream({initial:data})):stream({strategies:[]})))
 const next=await farm_evidence({DB:db},league,first.next)
 assert.equal(next.sources[0].records[0].maps,50)
 fetch_mock.mock.mockImplementation(async()=>new Response('',{status:500}))
 const failed=await farm_evidence({DB:db},league,next.next)
 assert.equal(failed.sources[0].records[0].stale,true)
 assert.equal(failed.next,next.next+3600000)
})
