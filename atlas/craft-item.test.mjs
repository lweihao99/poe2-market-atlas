import test from 'node:test'
import assert from 'node:assert/strict'
import {parse_craft_item,review_affixes,default_focus,next_targets,plan_craft_item} from './src/lib/craft_item.mjs'

const sword=`Item Class: Two Hand Swords
Rarity: Rare
Doom Edge
Tyrant Blade
--------
Quality: +10% (augmented)
Physical Damage: 300-520
Sockets: S S
--------
Requirements:
Level: 75
--------
Item Level: 82
--------
18% increased Physical Damage (rune)
--------
138% increased Physical Damage
+4 to Level of all Melee Skills
19% increased Attack Speed`
const boots=`物品種類：鞋子
稀 有 度：魔法
迅捷的皮靴
--------
物品等級：81
--------
移動速度提高 30%
+32% 火焰抗性`
const prices={
  'Greater Essence of the Body':0.6,'Essence of the Body':5,'Omen of Dextral Exaltation':15,
  'Omen of Sinistral Exaltation':8,'Greater Exalted Orb':12,'Perfect Exalted Orb':300,
  'Orb of Transmutation':0.1,'Greater Orb of Transmutation':2,'Perfect Orb of Transmutation':23
}
function get_plan(item,overrides={},index=0) {
  const focus=default_focus(item)
  return plan_craft_item(item,focus,next_targets(item,focus)[index],{items:[],prices,...overrides})
}

test('copy keeps metadata separate and uncertain counts unknown',()=>{
  const item=parse_craft_item(sword.replaceAll('\n','\r\n'))
  assert.equal(item.slot,'heavy')
  assert.equal(item.level,82)
  assert.equal(item.quality,10)
  assert.equal(item.holes,2)
  assert.equal(item.unknown,3)
  assert.equal(item.prefix,0)
  assert.equal(item.affixes.length,4)
  assert.equal(review_affixes(item,'physical').filter(row=>row.keep).length,3)
  assert.equal(next_targets(item,'physical')[0].id,'Abrasion')
  assert.equal(get_plan(item).locked,true)
  assert.equal(get_plan(item,{confirmed:true}).locked,false)
})
test('PoB2 names recognize a missing class, incompatible classes are blocked',()=>{
  assert.equal(parse_craft_item(sword.slice(sword.indexOf('Rarity'))).slot,'heavy')
  assert.ok(parse_craft_item(sword.replace('Two Hand Swords','Boots')).stop)
  assert.ok(parse_craft_item(sword.replace('Two Hand Swords','Jewels')).stop)
})
test('Chinese text, build direction and existing resistance',()=>{
  const item=parse_craft_item(boots)
  assert.equal(item.start,'magic')
  assert.equal(item.slot,'boots')
  assert.ok(review_affixes(item,'life').every(row=>row.keep))
  assert.equal(review_affixes(item,'spell')[1].keep,false)
  assert.equal(next_targets(item,'life').find(row=>row.id==='Insulation').exists,true)
  const plan=get_plan(item)
  assert.equal(plan.recommended.id,'greater')
  assert.equal(plan.options[0].cost,0.6)
  assert.ok(plan.options.find(row=>row.id==='follow').rows.some(row=>row.name==='Omen of Dextral Exaltation'))
})
test('advanced descriptions group multiline mods, ignore implicits, respect side caps',()=>{
  const item=parse_craft_item(sword.split('18%')[0]+`{ Implicit Modifier }
+10 to Strength
--------
{ Prefix Modifier "One" }
90% increased Physical Damage
+100 to Accuracy Rating
{ Prefix Modifier "Two" }
Adds 5 to 9 Cold Damage
{ Prefix Modifier "Three" }
Adds 5 to 10 Fire Damage`)
  assert.equal(item.prefix,3)
  assert.equal(item.unknown,0)
  assert.equal(item.affixes[1].lines.length,2)
  const choices=next_targets(item,'physical')
  assert.ok(choices.find(row=>row.id==='Abrasion').full)
  assert.equal(choices[0].id,'Haste')
  assert.ok(!get_plan(item).options.some(row=>row.id==='omen'))
})
test('unsafe items, unsupported rarity, multiple or truncated copies never give steps',()=>{
  for(const state of ['Mirrored','Corrupted','已腐化','已汙染','已鏡像','Unidentified','未鑑定']) {
    assert.ok(get_plan(parse_craft_item(sword+'\n--------\n'+state)).stop)
  }
  assert.ok(parse_craft_item(sword.replace('Rare','Unique')).stop)
  for(const raw of [sword+'\n'+boots,'hello',sword.replace('Item Level: 82',''),sword.repeat(80)]) assert.ok(parse_craft_item(raw).error)
})
test('funds constrain actual spend, inventory retains economic value, missing prices do not win',()=>{
  const item=parse_craft_item(sword)
  assert.equal(get_plan(item,{budget:0}).recommended,undefined)
  assert.equal(get_plan(item,{budget:2}).recommended.id,'ex')
  assert.equal(get_plan(item,{budget:9}).recommended.id,'omen')
  const owned=get_plan(item,{budget:1,inventory:{'Omen of Sinistral Exaltation':1}}).recommended
  assert.equal(owned.cash,1)
  assert.equal(owned.cost,9)
  const missing=get_plan(item,{prices:{}})
  assert.equal(missing.recommended.id,'ex')
  assert.ok(missing.options.filter(row=>row.id!=='ex').every(row=>row.cost===null))
})
test('white bases use only eligible transmutation tiers; recheck after random result',()=>{
  const item=parse_craft_item(boots.replace('魔法','普通').replace('81','45').split('移動')[0])
  const plan=get_plan(item)
  assert.equal(plan.options.length,2)
  assert.equal(plan.options[0].rows[0].name,'Orb of Transmutation')
  assert.equal(plan.options[0].cost,0.7)
  assert.ok(plan.options[0].steps[1].includes('停手'))
})
test('target and budget respond to change of attack focus',()=>{
  const item=parse_craft_item(sword.replace('138% increased Physical Damage','Adds 50 to 92 Lightning Damage'))
  assert.equal(default_focus(item),'elemental')
  assert.equal(next_targets(item,'elemental').find(row=>row.id==='Electricity').exists,true)
  assert.equal(next_targets(item,'physical')[0].id,'Abrasion')
})

test('value checks do not misread percentages as flat life, or assign invented tiers',()=>{
  const text=boots.replace('+32% 火焰抗性','+25 to maximum Life\n5% increased maximum Life')
  const rows=review_affixes(parse_craft_item(text),'life')
  assert.match(rows[1].reason,/低于其下限/)
  assert.doesNotMatch(rows[2].reason,/高阶精华参考/)
})
