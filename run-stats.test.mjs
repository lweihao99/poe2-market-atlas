import test from 'node:test'
import assert from 'node:assert/strict'
import {runs_for_ninety,map_summary,drop_observation,settled_summary,run_amounts} from './atlas/src/lib/run_stats.mjs'
test('empty loot and free tickets stay zero',()=>{
 assert.deepEqual(run_amounts('0','1','','',0),{ticket:0,minutes:1,gross:0,basis:'estimate'})
 assert.equal(run_amounts('1','1','10','0',500).gross,0)
 assert.throws(()=>run_amounts('1','0','','',0))
})
test('observed rate counts kills not stack sizes',()=>{
 assert.match(drop_observation([{drops:[]},{loot_checked:true,drops:[]},{loot_checked:true,drops:[{itemName:'A',qty:4}]}],'A'),/^1\/2 · 50.0%/)
 assert.equal(drop_observation([],'A'),'无个人样本')
})
test('settled income excludes old and estimated records',()=>{
 const run={basis:'settled',duration_minutes:5,gross_return_ex:30,ticket_cost_ex:10}
 assert.deepEqual(settled_summary([run,{...run,duration_minutes:15},{...run,basis:'estimate'},{}]),{count:2,net:40,hourly:120,break_even:30})
})

test('ignore partial loot logs, keep confirmed zeroes',()=>{
 assert.equal(drop_observation([{drops:[]},{loot_checked:false,drops:[{itemName:'A',qty:1}]}],'A'),'无个人样本')
 assert.match(drop_observation([{loot_checked:true,drops:[]}],'A'),/^0.1 · 0.0%/)
})
test('very rare hits retain precision and zero chance has no horizon',()=>{
 assert.equal(runs_for_ninety(0),null)
 assert.equal(runs_for_ninety(1),1)
 assert.equal(runs_for_ninety(.1),22)
 assert.equal(runs_for_ninety(.00001),230258)
})
test('map ledger separates estimates and uses total time and cost',()=>{
 const row={maps_run:5,duration_minutes:10,investment_ex:20,gross_return_ex:50}
 const rows=[row,{...row,basis:'estimate'},{...row,basis:'settled'},{...row,basis:'settled',duration_minutes:50,gross_return_ex:0}]
 const report=map_summary(rows,'settled')
 assert.deepEqual([report.maps,report.hourly,report.net,report.per_map,report.roi],[10,10,10,1,25])
 assert.equal(map_summary(rows,'estimate').hourly,180)
 assert.equal(map_summary([],'settled').hourly,null)
})

import {route_comparison,market_targets} from './atlas/src/lib/run_stats.mjs'
test('route ranking excludes estimates, old and other leagues and resists jackpot rounds',()=>{
 const now=Date.now()
 const row=(strategy,gross_return_ex)=>({league:'L',strategy,gross_return_ex,recorded_at:new Date(now).toISOString(),basis:'settled',maps_run:10,investment_ex:10,duration_minutes:30})
 const rows=[row('breach',10000),row('breach',5),row('breach',6),row('essence',30),row('essence',40),row('essence',50)]
 const data=route_comparison([...rows,{...rows[0],basis:'estimate'},{...rows[0],league:'X'},{...rows[0],recorded_at:new Date(now-8*86400000).toISOString()}],'L',now)
 assert.equal(data[0].strategy,'essence')
 assert.equal(data[0].stress,50)
 assert.equal(data[1].losses,2)
 assert.equal(data[1].rounds,3)
 assert.equal(route_comparison(rows.slice(0,2),'L',now)[0].sufficient,false)
})
test('market ideas use fresh volume, not price level or manual overrides',()=>{
 const row={league:'L',updated_at:new Date().toISOString(),name:'Active',unit:'exalted',price_source:'poe.ninja',market_group:'Breach',avg_price:5,volume_ex:400}
 const targets=market_targets([row,{...row,volume_ex:1,avg_price:500},{...row,volume_ex:800,price_source:'manual'},{...row,volume_ex:900,updated_at:'2020-01-01'}],'L')
 assert.equal(targets.length,1)
 assert.equal(targets[0].volume_ex,400)
})

test('mixed Ritual market feed is not a drop table',()=>{
 const row={league:'Test',market_group:'Ritual',updated_at:new Date().toISOString(),unit:'exalted',avg_price:5,price_source:'poe.ninja'}
 const targets=market_targets(['Omen of Light','Omen of Whittling','Omen of Chaotic Quantity'].map((name,index)=>({...row,name,volume_ex:100+index})),'Test')
 assert.deepEqual(targets.map(item=>item.key),['ritual','abyss'])
})
