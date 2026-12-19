import test from 'node:test'
import assert from 'node:assert/strict'
import {prepare_rows,find_rows,market_matches,check_requirements} from './public/database.js'
const rows=prepare_rows([
 {kind:'base',name:'Steel Sword',zh:'钢剑',group:'One_Hand_Swords',level:20,str:25,lines:['Parry']},
 {kind:'mod',name:'of Snow',pool:'normal',group:'One_Hand_Swords',side:'Suffix',ilvl:30,lines:['Cold Resistance'],cn:['冰霜抗性']},
 {kind:'mod',name:'of Snow',pool:'essence',group:'One_Hand_Swords',side:'Suffix',ilvl:1,lines:['Cold Resistance']},
 {kind:'base',name:'Gold Sword',group:'Two_Hand_Swords',lines:[]}
])
test('only eligible item-level tiers from the exact selected pool',()=>{
 const filters={kind:'mod',group:'One_Hand_Swords',side:'Suffix',pool:'normal',ilvl:30}
 assert.equal(find_rows(rows,{...filters,query:'冰霜'}).length,1)
 assert.equal(find_rows(rows,{...filters,query:'cold resistance'}).length,1)
 for(const change of [{side:'Prefix'},{group:'Bows'},{ilvl:29}])assert.equal(find_rows(rows,{...filters,...change}).length,0)
})
test('level and attribute requirements are separate from base item level',()=>{
 assert.equal(find_rows(rows,{kind:'base',level:20,ilvl:1}).length,1)
 assert.equal(find_rows(rows,{kind:'base',level:19}).length,0)
 assert.match(check_requirements(rows[0],{current_profile:{level:35},baseline:{Str:21}}),/力量差 4/)
 assert.match(check_requirements(rows[0],{}),/缺少/)
})
test('quotes exclude mismatched base, league and stale markets',()=>{
 const now=Date.now(),item={kind:'unique',name:'Gem',base:'Diamond'}
 const book={fetchedAt:new Date(now).toISOString(),data:{core:{primary:'exalted',rates:{divine:.01},league:'Season'},lines:[
  {name:'Gem',baseType:'Ruby',primaryValue:5},{name:'Gem',baseType:'Diamond',primaryValue:50}]}}
 assert.deepEqual(market_matches(book,item,'Season',now).map(row=>row.price),[.5])
 assert.equal(market_matches(book,item,'Other',now).length,0)
 assert.equal(market_matches(book,item,'Season',now+3600000).length,0)
})
import {lab_value} from './public/database.js'
test('lab refuses conflicts, defensive losses, old snapshots and unreliable prices',()=>{
 const now=Date.now(),at=new Date(now).toISOString()
 const result={before:{CombinedDPS:100,TotalEHP:200},synced_at:at}
 const trial={after:{CombinedDPS:110,TotalEHP:200},conflicts:[],warnings:[]}
 const quote={price:2,at,count:50,corrupted:false}
 const check=(prices=[quote],row=trial,profile=result)=>lab_value(profile,row,prices,now).ratio
 assert.ok(Math.abs(check()-2.5)<1e-6)
 for(const change of [{variant:'rare'},{price:0},{corrupted:true},{count:4},{at:new Date(now-3600001).toISOString()}])assert.equal(check([{...quote,...change}]),undefined)
 for(const prices of [[],[quote,quote]])assert.equal(check(prices),undefined)
 for(const change of [{warnings:['res']},{conflicts:['spirit']},{after:{CombinedDPS:150,TotalEHP:189}}])assert.equal(check(undefined,{...trial,...change}),undefined)
 assert.equal(check(undefined,trial,{...result,synced_at:'2020-01-01'}),undefined)
})

import {effect_index,render_effects} from './public/db-effects.js'
test('effect links follow each localized modifier and resolve alternate terms without guessing from substrings',()=>{
 const rows=prepare_rows([
  {kind:'keyword',name:'Blood Magic',slug:'Blood_Magic',zh:'祭血术',lines:['No Mana'],cn:['没有魔力']},
  {kind:'keyword',name:'Presence',slug:'Presence',zh:'在场',lines:['Aura range'],cn:['范围效果']},
  {kind:'keyword',name:'Blood-Soaked',slug:'Blood-Soaked',zh:'鲜血浸染',lines:['Stance'],cn:['姿态效果']},
  {kind:'skill',slug:'Test_Skill',name:'Granted',zh:'附带技能',lines:['<script>'],cn:['<svg onload="">']},
  {kind:'keyword',name:'Fire Resistant',slug:'Fire_Resistant',zh:'火焰抗性',lines:['Monster buff']},
  {kind:'keyword',name:'Resistances',slug:'Resistances',zh:'抗性',lines:['Damage reduction']}
 ])
 const item={kind:'unique',lines:['Blood Magic','Presence','Blood-Soaked','Grants Skill: Granted'],cn:['在场提高','祭血术','浸血','获得技能: 附带技能'],
  refs:[['Blood Magic'],['Presence'],['Blood-Soaked'],['@Test_Skill']],cn_refs:[['在场'],['祭血术'],['浸血'],['@Test_Skill']],mutations:{lines:['extra']}}
 const annotate=effect_index(rows)
 assert.deepEqual(annotate(item).map(row=>row.entries[0].slug),['Presence','Blood_Magic','Blood-Soaked','Test_Skill'])
 assert.equal(annotate({lines:['火焰抗性'],refs:[['火焰抗性']]})[0].entries[0].slug,'Resistances')
 assert.equal(annotate({lines:['Presenceful']})[0].entries.length,0)
 const html=render_effects(item,annotate)
 assert.match(html,/没有魔力/)
 assert.match(html,/姿态效果/)
 assert.match(html,/变异词缀/)
 assert.doesNotMatch(html,/<svg/)
 assert.match(html,/&lt;svg/)
 assert.match(render_effects({kind:'unique',lines:['Grants Skill: Missing']},annotate),/暂未收录/)
})

test('community effects are searchable and rendered against the translated stat, never by position',()=>{
 const [item]=prepare_rows([{kind:'unique',name:'Flight',lines:['Divine Flight','Guard'],cn:['防卫','神圣斗魄','base is floating [1]'],wiki_rev:128759,
  mechanics:[{term:'Divine Flight',zh:'神圣斗魄',body:'悬浮 <img>',translated:true,mod:'UniqueDivineFlight1'}]}])
 assert.equal(find_rows([item],{kind:'unique',query:'悬浮'}).length,1)
 const html=render_effects(item,effect_index([]))
 assert.match(html,/神圣斗魄<\/div><details class="effect-definition community" open>/)
 assert.match(html,/oldid=128759/)
 assert.match(html,/悬浮 &lt;img&gt;/)
 assert.doesNotMatch(html,/base is floating|<img>|神圣斗魄<\/div><small>/)
 assert.doesNotMatch(render_effects({...item,wiki_rev:'javascript:1'},effect_index([])),/悬浮|javascript:/)
})
test('localized aliases support marked terms and exact standalone effects',()=>{
 const annotate=effect_index([{kind:'keyword',name:'Feral',slug:'Feral',zh:'野性',lines:['description']}])
 const item={kind:'unique',lines:['Feral'],cn:['狂野','狂野外观','处于狂野状态'],cn_refs:[[],[],['狂野']]}
 assert.deepEqual(annotate(item).map(r=>r.entries.length),[1,0,1])
})

test('wiki explanations appear inline with optional English and safe original-only fallback',()=>{
 const [row]=prepare_rows([{kind:'unique',name:'One',wiki_rev:55,lines:['Special'],wiki_details:[
  {source:'machine',en:'<b>Gain Rage</b>',zh:'获得怒火'},{source:'original',en:'<script>Unknown</script>',zh:''}]}])
 const html=render_effects(row,effect_index([]))
 assert.match(html,/自动翻译/)
 assert.ok(html.indexOf('获得怒火')<html.indexOf('对照英文原文'))
 assert.match(html,/&lt;b&gt;Gain Rage/)
 assert.match(html,/保留英文/)
 assert.doesNotMatch(html,/<script>/)
 assert.equal(find_rows([row],{kind:'unique',query:'获得怒火'}).length,1)
})
