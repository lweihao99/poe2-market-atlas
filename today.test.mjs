import test from 'node:test'
import assert from 'node:assert/strict'
import {daily_plan,current_report,daily_moves,upgrade_plan} from './atlas/src/lib/today.mjs'
import {route_html,upgrade_html} from './atlas/src/today.mjs'

const now=Date.now(),league='Example'
const ago=hours=>new Date(now-hours*3600000).toISOString()
const line=(name,value,id=name)=>({name,id,primaryValue:value,volumePrimaryValue:150})
const book=(...lines)=>({league,fetchedAt:ago(.1),data:{core:{primary:'divine',rates:{exalted:200,chaos:20}},lines}})
const raw={Currency:book(line('Orb of Alchemy',.005)),PrecursorTablets:book(
 ...['Expedition','Breach'].map(name=>({...line(name+' Tablet',.1),variant:'Normal',listingCount:100}))),
 Expedition:book(line('Expedition Logbook',1)),Breach:book(line('Breach Splinter',.01)),
 Runes:book(line('Greater Iron Rune',.05,'greater-iron-rune'))}
const row={kind:'socket',slot:'Weapon 1',base:'<axe>',count:1,damage:5,defence:0,gain:2,inputs:[{name:'Greater Iron Rune',count:1}],notes:[]}
const report={league,analysis_mode:'live_character',budget_divine:1,generated_at:ago(2),sync_check:{skill:'Lightning Arrow',consistent:true,tree_verified:true},
 baseline:{CombinedDPS:100,SpiritUnreserved:4,FireResist:75,ColdResist:75,LightningResist:75},
 decisions:{paid:[row],review:[],skills:[]}}
const input={league,raw,sessions:[],report,prefs:{}}
test('only latest official same-season report, no stale upgrade advice',()=>{
 const rows=[report,{...report,league:'Other',generated_at:ago(1)},{...report,analysis_mode:'reference_only',generated_at:ago(.5)}].map(value=>({value}))
 assert.equal(current_report(rows,league).value,report)
 const stale=daily_plan({...input,report:{...report,generated_at:ago(73)}},now)
 assert.equal(stale.fit.reliable,false)
 assert.equal(stale.upgrade.sync,true)
 assert.equal(stale.route.key,'expedition')
})
test('trial shows cost and break-even without invented profit, bad prices stay excluded',()=>{
 const trial=daily_plan(input,now)
 assert.equal(trial.route.key,'breach')
 assert.equal(trial.route.cost,3)
 assert.equal(trial.route.result.net,null)
 assert.match(route_html(trial,league),/10 张回本需/)
 assert.doesNotMatch(route_html(trial,league),/预计净利/)
 for(const override of [{league:'Other'},{fetchedAt:ago(1.1)},{data:{...raw.PrecursorTablets.data,lines:raw.PrecursorTablets.data.lines.map(item=>({...item,listingCount:1}))}}]){
  assert.equal(daily_plan({...input,raw:{...raw,PrecursorTablets:{...raw.PrecursorTablets,...override}}},now).route,undefined)
 }
})
test('same tablet settled sessions support profit, different setups do not',()=>{
 const sessions=Array.from({length:3},()=>({league,recorded_at:ago(10),basis:'settled',strategy:'expedition',setup:'Expedition',maps_run:10,duration_minutes:60,investment_ex:40,gross_return_ex:100}))
 const plan=daily_plan({...input,sessions},now)
 assert.equal(plan.route.priority,6)
 assert.equal(plan.route.result.net,7)
 assert.match(route_html(plan,league),/预计净利/)
 assert.notEqual(daily_plan({...input,sessions:sessions.map(item=>({...item,setup:'Expedition+Irradiated'}))},now).route.priority,6)
})
test('reprice eligible upgrades only, block sustain, budget, missing and stale quotes',()=>{
 const plan=daily_plan(input,now)
 assert.equal(plan.upgrade.top.cost,.05)
 assert.match(upgrade_html(plan,report,false,false),/&lt;axe&gt;/)
 assert.equal(upgrade_plan({...report,budget_divine:0},league,raw,now).top,undefined)
 assert.equal(upgrade_plan(report,league,{},now).top,undefined)
 assert.equal(upgrade_plan(report,league,raw,now+3600000).top,undefined)
 assert.match(upgrade_plan({...report,boss_rotation:{current:{long:{mana_net:-1}}}},league,raw,now).title,/魔力/)
})
test('personal market prioritizes exact variants and rejects missing and wrong endpoints',()=>{
 const price={type:'Test',name:'Unique',identity:JSON.stringify(['1','Ring','Rare',false,'divine']),changes:[[10,100,now-3600000],null,null],time:now,price:110}
 const other={...price,identity:JSON.stringify(['1','Ring','Magic',false,'divine'])}
 const packet={time:now,league,hours:[1,4,24],items:[other,price,{...price,time:now-2000000}]}
 const favorites=[{league,type:'Test',id:'1',base:'Ring',variant:'Rare',corrupted:false}]
 const plan=daily_plan(input,now)
 const moves=daily_moves(packet,league,1,favorites,plan,now)
 assert.equal(moves.eligible,2)
 assert.equal(moves.relevant.length,1)
 assert.equal(moves.highlights[0].variant,'Rare')
 assert.equal(daily_moves(packet,league,4,favorites,plan,now).eligible,0)
 assert.equal(daily_moves(packet,'Else',1,favorites,plan,now),null)
 assert.equal(daily_moves(packet,league,1,favorites,plan,now+5400000),null)
})

test('sustain repair leads the report and material prices remain a conditional preview',()=>{
 const scene={life_net:12,mana_net:10,low:450,dps:80000}
 const repair={normal:scene,long:scene,slow:scene,stable:true,choice:{engage:'Efficiency II'}}
 const current={...repair,normal:{...scene,life_net:-10},stable:false}
 const live={...report,boss_rotation:{current,rows:[repair]}}
 const plan=daily_plan({...input,report:live},now)
 assert.equal(plan.upgrade.top,undefined)
 assert.equal(plan.upgrade.preview.cost,.05)
 const html=upgrade_html(plan,live,false,false)
 assert.match(html,/Lifetap → Efficiency II/)
 assert.match(html,/续航稳定后再看/)
 assert.doesNotMatch(html,/<axe>/)
})
