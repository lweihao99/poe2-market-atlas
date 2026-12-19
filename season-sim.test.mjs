import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync as read_file} from 'node:fs'
import {format_boss_price,reviewed_sample,simulate_season} from './atlas/src/lib/season_sim.mjs'
import {parse_boss_sheet,discover_boss_tabs,find_boss_tabs} from './boss-evidence.js'
const entry=JSON.parse(read_file('atlas/src/lib/boss_catalog.json')).find(row=>row.key==='sevira')
const league='Conquerors of Wraeclast'
const now=Date.now()
const csv=[...entry.main_pool,'Total runs','Total drops','Difficulty','Version'].join(',')+'\n100,80,60,60,300,300,Normal,1.0.0'
const evidence={names:entry.names,track_at:now,wiki_at:now,tracked:parse_boss_sheet(csv)}
test('discover only matching current regular worksheet',()=>{
 const rows=discover_boss_tabs(['0.3Sevira','1.0Sevira','Sevira Uber','Xesht'].map((name,i)=>'items.push({name: "'+name+'", pageUrl:"x", gid: "'+i+'"})').join(';'))
 assert.deepEqual(find_boss_tabs(rows,entry).map(row=>row.gid),['1'])
})
test('newest verified full kill cohort replaces older weights without pooling',()=>{
 const newer=parse_boss_sheet(csv.replace('100,80','40,140').replace('1.0.0','1.0.1'))
 assert.deepEqual(reviewed_sample(entry,league,evidence).weights,[100,80,60,60])
 assert.deepEqual(reviewed_sample(entry,league,{...evidence,tracked:[...evidence.tracked,...newer]}).weights,[40,140,60,60])
})
test('missing, old, partial and wrong-condition samples cannot activate',()=>{
 const original=evidence.tracked[0]
 for(const patch of [{runs:299},{runs:null},{total:299},{tier:'Uber'},{version:'0.3.0'},{counts:original.counts.slice(1)}])
  assert.equal(reviewed_sample(entry,league,{...evidence,tracked:[{...original,...patch}]}),null)
 for(const patch of [{wiki_at:0},{track_at:0},{names:[]},{missing:['社区分表']}])assert.equal(reviewed_sample(entry,league,{...evidence,...patch}),null)
 assert.equal(reviewed_sample(entry,'Standard',evidence),null)
})
const config={main:[{name:'a',price:100,p:.4},{name:'b',price:100,p:.6}],extra:[{price:50,p:1}],cost:90,clear:1,sale:.8,other:10,attempts:20,minutes:5}
test('exactly one primary plus extra and other income, zero clears still pay entry',()=>{
 const row=simulate_season(config)
 assert.deepEqual([row.net,row.hourly,row.p10,row.p90,row.loss,row.budget],[40,480,800,800,0,1800])
 const failed=simulate_season({...config,clear:0})
 assert.deepEqual([failed.net,failed.p50,failed.loss],[-90,-1800,1])
})
test('partial prices block a simulation, zero-weight unknowns do not',()=>{
 assert.ok(simulate_season({...config,extra:[{price:null,p:1}]}).error)
 assert.equal(simulate_season({...config,extra:[{price:null,p:0}]}).net,0)
 assert.ok(simulate_season({...config,attempts:201}).error)
})
test('dynamic div conversion for both gains and losses',()=>{
 assert.equal(format_boss_price(200,200),'1.00 div')
 assert.equal(format_boss_price(-1000,200),'-5.00 div')
 assert.equal(format_boss_price(200,300),'200 EX')
})

import {boss_record,boss_csv,read_boss_csv,drop_interval,community_reason} from './atlas/src/lib/boss_records.mjs'
import {encounter} from './atlas/src/lib/encounter.mjs'
const private_row={key:entry.key,league,tier:'normal',patch:'1.0.0',pool:entry.main_pool,runs:4,failed:1,weights:[3,1,0,0]}
test('personal CSV validates boss, league, pool, patch and complete exclusive kill counts',()=>{
 const csv_text=boss_csv(entry,private_row)
 assert.deepEqual(read_boss_csv(entry,league,csv_text),private_row)
 assert.deepEqual(read_boss_csv(entry,league,csv_text.replaceAll(',','\t')),private_row)
 for(const patch of [{runs:3},{weights:[3,1,1,-1]},{weights:[3,1,0]},{weights:[2.5,1.5,0,0]},{patch:'unknown'},{tier:'Uber'},{key:'xesht'},{league:'Other'},{pool:entry.main_pool.slice().reverse()}]){
  assert.throws(()=>boss_record(entry,league,{...private_row,...patch}))
 }
 assert.throws(()=>read_boss_csv(entry,league,csv_text.replace(',3,1,0,0',',3,1,,0')))
 assert.throws(()=>read_boss_csv(entry,league,csv_text+'\n'+csv_text))
})
test('unknown rates show a break-even interval instead of a default equal expected value',()=>{
 const setup={entry,league,quote:name=>({value:name===entry.main_pool[0]?100:20}),cost:40,rate:300,trials:3,evidence:{personal:private_row}}
 const auto=encounter({...setup,config:{}})
 assert.ok(auto.results.error)
 assert.deepEqual([auto.bounds.low,auto.bounds.high],[20,100])
 assert.equal(encounter({...setup,config:{mode:'equal'}}).results.net,0)
 const personal=encounter({...setup,config:{mode:'personal',clear:100}})
 assert.equal(personal.clear,.8)
 assert.equal(personal.results.gross,64)
 assert.equal(personal.results.net,24)
 assert.ok(!personal.measured)
 assert.ok(encounter({...setup,league:'Other',config:{mode:'personal'}}).results.error)
 assert.ok(encounter({...setup,config:{mode:'custom'}}).results.error)
 assert.equal(encounter({...setup,config:{},evidence:{...evidence,personal:private_row}}).measured.runs,300)
})
test('zero observed drops keep nonzero uncertainty and tied inconsistent cohorts are quarantined',()=>{
 assert.equal(drop_interval(1,0),null)
 const range=drop_interval(0,10)
 assert.ok(range[0]<1e-10&&range[1]>.27&&range[1]<.28)
 const alternate=parse_boss_sheet(csv.replace('100,80','40,140'))
 const conflicting={...evidence,tracked:[...evidence.tracked,...alternate]}
 assert.equal(reviewed_sample(entry,league,conflicting),null)
 assert.match(community_reason(entry,league,conflicting,null),/冲突/)
 assert.match(community_reason(entry,league,{matched_tabs:0},null),/未发现匹配/)
})
test('source headings, title rows and item descriptors normalize without accepting unrelated worksheets',()=>{
 const raw='summary table\n'+csv.replace(entry.main_pool[0],'Weapon ('+entry.main_pool[0]+')')
 assert.equal(parse_boss_sheet(raw)[0].counts[0].label,entry.main_pool[0])
 const tabs=['1.0 Sevira, Sovereign of Silas','Sevira normal','NotSevira','1.0Sevira Uber','0.3Sevira'].map(title=>({title}))
 assert.deepEqual(find_boss_tabs(tabs,entry),tabs.slice(0,2))
})

test('break-even combines every positive primary outcome and honors sale and clear rates',()=>{
 const setup={entry,league,quote:name=>({value:[11,1,3,23][entry.main_pool.indexOf(name)]}),cost:7,rate:300,trials:1,config:{}}
 const {bounds}=encounter(setup)
 assert.equal(bounds.min,0)
 assert.deepEqual(bounds.profitable.names,[entry.main_pool[3],entry.main_pool[0]])
 assert.equal(bounds.profitable.min,.2)
 assert.equal(bounds.profitable.max,.6)
 const lower=encounter({...setup,config:{clear:50}}).bounds
 assert.deepEqual(lower.profitable.names,[entry.main_pool[3]])
 assert.equal(encounter({...setup,config:{sale:20}}).bounds.profitable,null)
 assert.equal(encounter({...setup,cost:1}).bounds.profitable,null)
})
