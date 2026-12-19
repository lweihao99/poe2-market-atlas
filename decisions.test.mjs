import test from 'node:test'
import assert from 'node:assert/strict'
import {render_decisions} from './public/decisions.js'
import {render_boss} from './public/decisions.js'
test('boss scenarios only render for a verified live report',()=>{
 const rotation={normal:{dps:200},fast:{dps:260},slow:{dps:110},long:{dps:240},choice:{},stable:true}
 const data={analysis_mode:'live_character',boss_rotation:{best:rotation,current:rotation,limits:[4,3],rows:[rotation],paths:[],no_leech:{blocked:'Mana',stop:12},cold:{},full:{}}}
 const html=render_boss(data)
 assert.match(html,/12 秒后魔力不足/)
 assert.match(html,/持续 90 秒/)
 assert.match(html,/260 DPS/)
 assert.doesNotMatch(render_boss({...data,import_gaps:{skills:['x']}}),/260 DPS/)
 assert.equal(render_boss({...data,analysis_mode:'latest_save'}),'')
})
const at='2026-12-17T15:00:00Z'
const report={analysis_mode:'live_character',league:'Test',budget_divine:3,growth_plan:{rolls:[],simulated_paths:5},decisions:{
 paid:[{kind:'socket',slot:'Weapon 2',base:'<svg>',count:2,damage:5,defence:0,cost:.08,dps:33000,inputs:[{at,name:'Rune',count:2,unit:.04}],notes:[]}],
 skills:[],swaps:[],review:[],paths:[],protected:[],counts:{swap:0,support:0},errors:[]}}
test('live decision input details and escaped label',()=>{
 const html=render_decisions(report,Date.parse(at))
 assert.match(html,/优先升级/)
 assert.match(html,/Rune × 2/)
 assert.doesNotMatch(html,/<svg>/)
})
test('old reports and failed sync cannot imply an active recommendation',()=>{
 assert.doesNotMatch(render_decisions(report,Date.parse(at)+3600000),/优先升级/)
 assert.doesNotMatch(render_decisions({...report,import_gaps:{items:['x']}},Date.parse(at)),/优先升级/)
 assert.equal(render_decisions({}),'')
})
import {render_directions} from './public/decisions.js'
test('upgrade directions filter failed checks and only suggest sword jewels for matching builds',()=>{
 const report={sync_check:{consistent:true,tree_verified:true,skill:'Eviscerate'},boss_rotation:{current:{normal:{life_net:-5}}},equipped:{'Weapon 1':{base:'Greatsword'}},growth_plan:{rolls:[{before:'10% increased Physical Damage',after:'11% increased Physical Damage',damage_gain:2,defence_gain:0,checks_passed:true},{after:'blocked',damage_gain:90,defence_gain:0,checks_passed:false}]}}
 const html=render_directions(report)
 assert.match(html,/Ruby/)
 assert.match(html,/生命续航/)
 assert.match(html,/#% increased Physical Damage/)
 assert.doesNotMatch(html,/blocked/)
 assert.doesNotMatch(render_directions({...report,equipped:{}}),/Ruby/)
 assert.equal(render_directions({...report,import_gaps:true}),'')
})
import {ruby_search,rank_routes,route_description} from './public/jewel-guide.js'
test('ruby searches are league scoped instant buyout with explicit filters and disclosed omissions',()=>{
 const terms=[['攻击','10% increased Attack Damage','2843214518'],['剑伤','10% increased Damage with Swords',null]]
 const search=ruby_search('Conquerors of Wraeclast',terms,.85)
 const url=new URL(search.url)
 assert.equal(decodeURIComponent(url.pathname),'/trade2/search/poe2/Conquerors of Wraeclast')
 const {query}=JSON.parse(url.searchParams.get('q'))
 assert.equal(query.status.option,'securable')
 assert.equal(query.type,'Ruby')
 assert.equal(query.filters.type_filters.filters.rarity.option,'rare')
 assert.deepEqual(query.stats[0].filters,[{id:'explicit.stat_2843214518',value:{min:8}}])
 assert.deepEqual(search.manual,['剑伤'])
})
test('point budgets change rankings and never combine separate paths',()=>{
 const profile={base:{dps:100,ehp:500},paths:[{score:3,dps:110,ehp:500,route:{root:1,ids:[2]}},{score:5,dps:100,ehp:650,route:{root:1,ids:[3,4]}}]}
 assert.equal(rank_routes(profile,0,'balanced').length,0)
 assert.equal(rank_routes(profile,1,'balanced')[0].dps,110)
 assert.equal(rank_routes(profile,2,'balanced')[0].ehp,650)
 assert.equal(rank_routes(profile,2,'damage')[0].dps,110)
 assert.equal(route_description(profile.paths[0].route,new Map([[1,{name:'Start'}],[2,{name:'Hit'}]])),'Start #1 → Hit #2')
})

import {rerank_decisions,decision_guard} from './public/decisions.js'
const tick=Date.parse(at)
const candidate=(name,damage,defence,count=1,notes=[])=>({...report.decisions.paid[0],base:name,damage,defence,gain:(damage+defence)/2,inputs:[{name,count}],notes})
const current_report={...report,generated_at:at,sync_check:{consistent:true,tree_verified:true},decisions:{...report.decisions,
 paid:[candidate('Artificer',2,2),candidate('Artificer',1,1,2)],
 review:[candidate('greater-iron-rune',6,0,1,['缺少报价']),candidate('scrap',3,4,1,['超过预算']),candidate('scrap',30,4,1,['消耗上升，先确认续航'])]}}
const market_book=(lines,stamp=at)=>({fetchedAt:stamp,data:{items:[{id:'artificers',name:'Artificer'}],core:{primary:'exalted',rates:{divine:.01},league:'Test'},lines:lines.map(([id,primaryValue,volumePrimaryValue=5000])=>({id,primaryValue,volumePrimaryValue}))}})
const markets={Currency:market_book([['artificers',10],['scrap',100]]),Runes:market_book([['greater-iron-rune',80]]),UncutGems:market_book([])}
test('current material prices reprioritize PoB2 deltas by budget and exclude dominated and risky alternatives',()=>{
 const rank=(goal,budget=2)=>rerank_decisions(current_report,'Test',markets,budget,goal,tick)
 const result=rank('balanced')
 assert.equal(result.paid[0].cost,.1)
 assert.equal(result.paid.length,3)
 assert.equal(rank('damage').paid[0].damage,6)
 assert.equal(rank('defence').paid[0].defence,4)
 assert.equal(rank('damage',.2).paid.length,1)
 assert.equal(rank('balanced',0).paid.length,0)
 assert.ok(result.review.some(row=>row.notes.includes('消耗上升，先确认续航')))
 assert.equal(current_report.decisions.review[0].notes[0],'缺少报价')
 assert.match(render_decisions({...current_report,decisions:result},tick),/已重估耗材/)
})
test('unavailable, stale, thin or ambiguous materials cannot poison remaining rows or reuse old prices',()=>{
 for(const bad of [null,market_book([['greater-iron-rune',80,1]]),market_book([['greater-iron-rune',80]],new Date(tick-3600000).toISOString()),market_book([['greater-iron-rune',80],['greater-iron-rune',60]]),{...markets.Runes,league:'Other'}]){
  const result=rerank_decisions(current_report,'Test',{...markets,Runes:bad},2,'damage',tick)
  assert.equal(result.paid[0].damage,3)
  assert.equal(result.paid.length,2)
 }
})
test('stale character, wrong season, failed verification and reservation block purchase ranking',()=>{
 assert.ok(decision_guard(current_report,'Other',tick))
 assert.ok(decision_guard(current_report,'Test',tick+72*3600000))
 for(const fields of [{baseline:{SpiritUnreserved:-1}},{sync_check:{consistent:false}}]){
  assert.ok(rerank_decisions({...current_report,...fields},'Test',markets,2,'balanced',tick).blocked)
 }
})

test('sustain warning retains price comparisons but never promotes a purchase',()=>{
 const source={...current_report,boss_rotation:{current:{normal:{life_net:-17.8}}}}
 const decisions=rerank_decisions(source,'Test',markets,2,'balanced',tick)
 const html=render_decisions({...source,decisions},tick)
 assert.match(html,/净生命 -17.8/)
 assert.match(html,/只比价 · 暂缓购买/)
 assert.match(html,/0.1 div/)
 assert.doesNotMatch(html,/优先升级/)
})

import {sustain_options,render_recovery} from './public/decisions.js'
const scenario=(id,choice,dps,low,net=5)=>{
 const scene={dps,low,life_net:net,mana_net:10}
 return {id,choice,stable:true,normal:scene,long:scene,slow:scene}
}
test('repair paths prioritize minimal changes, 90 second damage and worst life independently',()=>{
 const rows=[scenario(1,{},80,80,-17.8),scenario(2,{engage:'Efficiency II'},100,60),
  scenario(3,{engage:'Efficiency II',add:'Heft',remove:'Momentum'},120,62),
  scenario(4,{add:'Life Leech III',remove:'Momentum'},90,99),
  scenario(5,{add:'Heft',remove:'Heightened Charges'},300,120)]
 const data={rows,current:rows[0],best:rows[2],no_leech:{blocked:'Mana',stop:25}}
 const plan=sustain_options(data)
 assert.equal(plan.passed,3)
 assert.deepEqual(plan.options.map(entry=>entry.row.id),[2,3,4])
 const report_data={...current_report,boss_rotation:data}
 const html=render_recovery(report_data,tick)
 assert.match(html,/生命 -17.8/)
 assert.match(html,/25 秒后魔力不足/)
 assert.equal(render_recovery(report_data,tick+72*3600000),'')
 assert.equal(render_recovery({...report_data,import_gaps:{}},tick),'')
})
test('no false repair from an interrupted, unverified or incomplete rotation',()=>{
 const choice=scenario(1,{},100,60)
 const result=sustain_options({rows:[{...choice,stable:false},{...choice,slow:null},{...choice,long:{...choice.long,blocked:'Life'}}]})
 assert.equal(result.passed,0)
 assert.equal(sustain_options({rows:[choice]}).options[0].labels.length,3)
})
