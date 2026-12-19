import test from 'node:test';
import assert from 'node:assert/strict';
import {render_tool_result} from './public/brain-tools.js';

const base_report={league:'Test',version:'0.2.6',generated_at:'2026-12-03T19:00:00Z'};
test('empty season index stays empty and untrusted links never become navigation',()=>{
 const empty_html=render_tool_result({...base_report,task:'sleeper',data:{corpus_total_builds:0,builds:[]}});
 assert.match(empty_html,/不会用其他赛季补齐/);
 const result_html=render_tool_result({...base_report,task:'sleeper',data:{builds:[{character:'<img onerror=x>',ninja_url:'javascript:alert(1)'}]}});
 assert.doesNotMatch(result_html,/<img|href="javascript/);
});
test('long regex cannot be copied and negative safety assumptions stay explicit',()=>{
 const result_html=render_tool_result({...base_report,task:'regex',data:{safe_runnable_regex:{regex:'x'.repeat(51),within_client_limit:true,char_length:51}}});
 assert.match(result_html,/禁止复制/);
 assert.match(result_html,/disabled/);
 assert.match(result_html,/不代表地图一定安全/);
});
test('filter download needs validation and actual build binding',()=>{
 const result_html=render_tool_result({...base_report,task:'filter',data:{validation:{valid:true},build_context:null,filter_text:'Show'}});
 assert.match(result_html,/data-download-filter disabled/);
 assert.match(result_html,/不等于当前游戏已加载成功/);
});
test('craft P80 budget warning never claims live prices or guaranteed success',()=>{
 const result_html=render_tool_result({...base_report,task:'craft',data:{p80_cost_exalted:500,budget_exalted:300,simulation_count:1000}});
 assert.match(result_html,/P80 超出你的预算/);
 assert.match(result_html,/不是成功率或花费上限/);
 assert.match(result_html,/不是实时市场结论/);
});

import {affix_families,compact_token,inspect_text,priced_items,rank_affix,search_token,split_search} from './public/affix-search.js'
const mod=(line,ilvl=1,group='Rings',pool='normal')=>({kind:'mod',group,lines:[line],ilvl,pool,side:'Suffix'})
const sample=[mod('+(41—45)% to Fire Resistance',82),mod('+(36—40)% to Fire Resistance',72),
 mod('+(31—35)% to Fire Resistance',62),mod('+(41—45)% to Fire Resistance',1,'Rings','essence'),
 mod('+(31—35)% to Cold Resistance',62),mod('+(31—35)% to Cold Resistance',62,'Boots')]
test('rank respects item level and source without relabeling lower rolls as top',()=>{
 const list=affix_families(sample,'Rings',65,'defence')
 assert.equal(list.length,3)
 const hit=inspect_text('Item Level: 65\n+33% to Fire Resistance',list)
 assert.equal(hit.length,1)
 assert.equal(hit[0].rank,3)
 assert.equal(hit[0].status,'neutral')
 assert.equal(inspect_text('+42% to Cold Resistance',list).length,0)
})
test('real numeric ranges, literal escaping, full OR grouping and Chinese rolls',()=>{
 const exact=search_token('+(41—45)% to Fire Resistance',true)
 const re=new RegExp(exact,'i')
 assert.ok(re.test('+41% to Fire Resistance'))
 assert.ok(!re.test('+46% to Fire Resistance'))
 const zh=new RegExp(search_token('火焰抗性 +(41—45)%',true))
 assert.ok(zh.test('火焰抗性 +42%'))
 assert.ok(!zh.test('火焰抗性 +39%'))
 assert.equal(search_token('(1.5—1.9)% increased Damage',true),null)
 const tokens=Array.from({length:20},(_,index)=>('word '+index+' target'))
 const groups=split_search(tokens)
 assert.ok(groups.length>1&&groups.every(group=>group.length<=50))
 assert.deepEqual(groups.flatMap(group=>group.slice(1,-1).split('|')).sort(),tokens.sort())
 const list=affix_families(sample,'Rings',82,'defence').filter(item=>item.row.pool==='normal')
 const token=compact_token(list.find(item=>item.row.lines[0].includes('Fire')),list,'us')
 assert.ok(new RegExp(token,'i').test('+45% to Fire Resistance'))
 assert.ok(!new RegExp(token,'i').test('+34% to Cold Resistance'))
})
test('user strategy, PoB deficits and map warnings have separate meanings',()=>{
 assert.equal(rank_affix(mod('20% increased Cast Speed'),'attack').status,'low')
 assert.equal(rank_affix(mod('20% increased Cast Speed'),'spell').status,'keep')
 assert.equal(rank_affix(sample[0],'auto',{baseline:{FireResist:58}}).status,'strategy')
 assert.equal(rank_affix(mod('Players have 40% less Recovery Rate of Life',1,'Waystones_top_tier'),'risk').status,'danger')
 const boss=mod('35% increased Rarity of Items dropped by Map Bosses',1,'Overseer_Tablet')
 assert.equal(rank_affix(boss,'boss').status,'strategy')
 assert.equal(rank_affix(boss,'density').status,'low')
})
test('stash prices require a fresh matching league, rate and non-variant line',()=>{
 const now=Date.now(),book={league:'Test',fetchedAt:new Date(now).toISOString(),data:{core:{primary:'divine'},items:[{id:'one',name:'Orb'}],lines:[{id:'one',primaryValue:2},{name:'Other',primaryValue:3,variant:'legacy'}]}}
 assert.equal(priced_items(book,'Test',now)[0].price,2)
 assert.deepEqual(priced_items(book,'Test',now+3600001),[])
 assert.deepEqual(priced_items(book,'Old',now),[])
})
import {affix_value,affix_market,bonus_math,affix_exchange,essence_index,value_options} from './public/affix-value.js'
const value_now=Date.now(),value_stamp=new Date(value_now).toISOString()
const price_row=(name,market_group,plan_price_ex)=>({league:'L',unit:'exalted',price_source:'poe.ninja',updated_at:value_stamp,volume_ex:30,name,market_group,plan_price_ex})
const value_items=[price_row('Divine Orb','Currency',200),price_row('Chaos Orb','Currency',10),price_row('Expedition Logbook','Expedition',40)]
const value_set=(more=[])=>affix_market([...value_items,...more],'L',value_now)
const log_mod={group:'Expedition_Tablet',tags:'ExpeditionLogbookIncrease',kind:'mod',pool:'normal',side:'Suffix',ilvl:1,lines:['(15—25)% increased Quantity of Expedition Logbooks dropped by Runic Monsters in Map'],cn:['地图内的符文怪物掉落的先祖秘藏日志数量提高 (15—25)%']}
test('affix roll premium responds to the actual roll, fee, additional increases, sale and uses',()=>{
 const market=value_set()
 const empty=affix_value(log_mod,market)
 assert.equal(empty.kind,'direct')
 assert.match(empty.detail,/1.12 件/)
 const settings=value_options({ExpeditionLogbookIncrease:'4',uses:'5',sale:'80',added:'100'},market)
 const rated=affix_value(log_mod,market,settings)
 assert.equal(rated.kind,'estimate')
 assert.match(rated.label,/4.8 EX – 8 EX/)
 assert.match(rated.label,/暂不加价/)
 const fresh=affix_market([...value_items.slice(0,2),price_row('Expedition Logbook','Expedition',100)],'L',value_now)
 assert.match(affix_value(log_mod,fresh,settings).label,/可覆盖/)
 assert.equal(bonus_math({price:20,fee:10,low:20,high:20,uses:0,sale:90}),null)
})
test('actual bilingual rolls use the pasted value instead of the upper bound',()=>{
 const families=affix_families([log_mod],log_mod.group,0,'special',{})
 for(const text of ['20% increased Quantity of Expedition Logbooks dropped by Runic Monsters in Map','地图内的符文怪物掉落的先祖秘藏日志数量提高 20%']){
  const [hit]=inspect_text(text,families)
  assert.equal(hit.roll,20)
  assert.match(affix_value(log_mod,value_set(),{bases:{ExpeditionLogbookIncrease:1},roll:hit.roll}).label,/7.2 EX/)
 }
})
test('different reward types, stale data and thin trades cannot supply a premium',()=>{
 const other={...log_mod,tags:'ExpeditionRunicMonsters',lines:['Map contains (15—25)% increased number of Runic Monster Markers']}
 assert.equal(affix_value(other,value_set(),{bases:{ExpeditionRunicMonsters:20}}).kind,'related')
 for(const patch of [{league:'HC L'},{volume_ex:0},{price_source:'manual'},{updated_at:new Date(value_now-3600001).toISOString()}]){
  const market=affix_market([...value_items.slice(0,2),{...value_items[2],...patch}],'L',value_now)
  assert.equal(affix_value(log_mod,market).kind,'missing')
 }
 assert.equal(affix_value(log_mod,value_set([value_items[2]])).kind,'missing')
})
test('exchange books use same-league FX and exclude unconfirmed variants',()=>{
 const book={type:'Currency',requested_league:'L',fetchedAt:value_stamp,data:{core:{primary:'divine',rates:{exalted:200}},items:[{name:'Divine Orb',id:'divine'}],lines:[{id:'divine',primaryValue:1,volumePrimaryValue:500}]}}
 const other={...book,type:'Expedition',data:{core:{primary:'divine',rates:{exalted:199}},lines:[{name:'Expedition Logbook',primaryValue:.25,volumePrimaryValue:10},{name:'Expedition Logbook',variant:'XX',primaryValue:.5}]}}
 assert.equal(affix_exchange([book,other],'L',value_now)[1].plan_price_ex,50)
 assert.equal(affix_exchange([book,{...other,data:{...other.data,league:'Old'}}],'L',value_now).length,1)
 assert.equal(affix_exchange([book,other],'Other',value_now).length,0)
})
test('craft costs respect item group, source, effect, season and base type',()=>{
 const market=value_set([price_row('Protective Alloy','Verisium',30),price_row('Bloodvial of Rithva','Forgemarks',60),price_row('Bloodvial of Sevira','Forgemarks',90)])
 const mod={kind:'mod',name:'Protective Alloy',pool:'perfect_essence',group:'Daggers',lines:['+(51—74) to maximum Runic Ward'],side:'Suffix',ilvl:25}
 assert.equal(affix_value(mod,market).quote.price,30)
 const normal={...mod,name:'Other',pool:'normal',lines:['+(30—40) to maximum Runic Ward']}
 assert.equal(affix_value(normal,market,{essences:essence_index([mod],'Daggers',24)}),null)
 assert.equal(affix_value(normal,market,{essences:essence_index([mod],'Daggers',26)}).quote.price,30)
 assert.equal(affix_value({...mod,pool:'bloodmark',group:'Rings'},market).quote.price,60)
 assert.equal(affix_value({...mod,pool:'bloodmark',group:'Belts'},market).quote.price,90)
})
test('material price rank is category-local and ties do not inflate high price group',()=>{
 const group=costs=>value_set(costs.map((price,i)=>price_row('Essence '+i,'Essences',price))).quote('Essences','Essence 0')
 assert.equal(group([4,3,2,1]).expensive,true)
 assert.equal(group([4,4,2,1]).expensive,false)
 assert.equal(group([1,4,2,3]).rank,4)
})
test('bloodmarks distinguish enemy debuffs, conditional skills and the active skill',()=>{
 const rank=line=>rank_affix(mod(line,65,'Rings','bloodmark'),'auto',{skill_tags:'Attack, Melee, Strike, Physical',baseline:{SpiritUnreserved:0}})
 assert.equal(rank('Enemies in your Storms have (-25—-15)% to all Elemental Resistances').status,'low')
 assert.equal(rank('+1 to Level of all Wind Skill Gems').status,'low')
 assert.equal(rank('Strikes deal Splash Damage').status,'strategy')
 assert.equal(rank('(5—10)% increased Reservation Efficiency of Skills').status,'strategy')
 assert.equal(rank('Trigger Skittering Stone on Slam').status,'low')
})

import {tablet_plan,tablet_verdict} from './public/tablet-plan.js'
const tablet_row=(tags,en,cn,side='Suffix')=>({...log_mod,tags,lines:[en],cn:[cn],side})
const tablet_pool=affix_families([
 log_mod,
 tablet_row('ExpeditionRunicMonsters','Map contains (15—25)% increased number of Runic Monster Markers','地图内符文怪物标记的数量提高 (15—25)%'),
 tablet_row('ExpeditionIncreasedVerisium','Monsters from Verisium Remnants drop (15—25)% increased Verisium','维金残片生成的怪物掉落的维金数量提高 (15—25)%'),
 tablet_row('ExpeditionChanceForVerisiumRemnant','Expeditions have +(30—40)% Surpassing chance to contain an additional Verisium Remnant','先祖秘藏有 +(30—40)% 的溢出几率包含一个额外的维金残片'),
 tablet_row('MapPackSizeIncrease','(5—7)% increased Pack Size in Map','地图内怪物群规模提高 (5—7)%','Prefix'),
 tablet_row('MapMonsterEffectiveness','Monsters have (10—15)% increased Effectiveness','怪物效能提高 (10—15)%','Prefix')
],'Expedition_Tablet',0,'special',{})
const plan_for=(market,rare=true,lang='us')=>tablet_plan(tablet_pool,market,lang,rare,compact_token)
test('automatic tablet choice reacts to season quotes and ignores expired, thin and foreign prices',()=>{
 const metal=price_row('Verisium','Verisium',600)
 assert.equal(plan_for(value_set([metal])).best.id,'metal')
 for(const changes of [{volume_ex:1},{plan_price_ex:0.01},{league:'Other'},{updated_at:new Date(value_now-3600001).toISOString()}]){
  assert.equal(plan_for(value_set([{...metal,...changes}])).best.id,'logs')
 }
 const empty=plan_for(affix_market(value_items,'Other',value_now))
 assert.equal(empty.best.priced,false)
 assert.equal(empty.best.action,'顺带留')
})
test('tablet momentum uses aligned history relative to chaos, missing trend points are not zeroes',()=>{
 const trend_market=(fee,log)=>affix_market([...value_items,price_row('Verisium','Verisium',40)].map(q=>({
  ...q,trend_unit:'divine',trend_points:[null,0,0,0,q.name==='Chaos Orb'?fee:q.name==='Verisium'?0:log]
 })),'L',value_now)
 assert.equal(plan_for(trend_market(0,-60)).best.id,'metal')
 assert.equal(plan_for(trend_market(100,100)).best.signal.ratio,1)
 assert.equal(plan_for(trend_market(null,100)).best.signal.ratio,null)
})
test('tablet combination requires every selected mod, respects slots and checks pasted text in both languages',()=>{
 for(const lang of ['cn','us'])for(const rare of [true,false]){
  const plan=plan_for(value_set(),rare,lang)
  const {entries,expression}=plan.best
  assert.equal(entries.filter(entry=>entry.row.side==='Suffix').length,rare?2:1)
  assert.equal(entries.filter(entry=>entry.row.side==='Prefix').length,1)
  assert.equal(entries.some(entry=>entry.status==='danger'),false)
  const tests=[...expression.matchAll(/"([^"]+)"/g)].map(match=>new RegExp(match[1],'i'))
  assert.ok(expression.length<=50)
  assert.equal(tests.length,entries.length)
  const lines=entries.map(({row})=>(lang==='us'?row.lines:row.cn)[0].replace(/\((\d+)—\d+\)/g,'$1'))
  assert.ok(tests.every(re=>re.test(lines.join('\n'))))
  assert.ok(!tests.every(re=>re.test(lines[0])))
  assert.match(tablet_verdict(plan,inspect_text(lines.join('\n'),tablet_pool)),/命中首选/)
  assert.match(tablet_verdict(plan,inspect_text(lines[0],tablet_pool)),/还缺/)
 }
})
test('incomplete language never silently widens the combo regex',()=>{
 const no_cn=tablet_pool.map(entry=>({...entry,row:{...entry.row,cn:[]}}))
 assert.equal(tablet_plan(no_cn,value_set(),'cn',true,compact_token).best.expression,'')
})
