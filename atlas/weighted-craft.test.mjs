import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewed,weight_roll,retry_cost,ring_roll,input_ex,crossover_ex} from './src/lib/weighted_craft.mjs'

test('two-source comparison rejects placeholders and mismatched sides',()=>{
  const pools=reviewed.pools
  assert.ok(pools['22'].prefix.blocked)
  assert.ok(pools['1'].suffix.blocked)
  assert.equal(pools['1'].prefix.count,100)
  assert.equal(weight_roll(pools['22'].prefix,82,[],'5120'),null)
  for(const pool of Object.values(pools)) for(const side of ['prefix','suffix']) {
    const groups=pool[side].groups||[]
    assert.equal(new Set(groups.map(row=>row.id)).size,groups.length)
    for (const row of groups) {
      assert.equal(row.groups.length,1)
      assert.ok(row.tiers.every(([,w])=>w>1))
    }
  }
  const boots=pools['40'].suffix
  for (const id of ['5320','5321','5319']) assert.equal(weight_roll(boots,81,['ReducedAilmentDuration'],id),null)
})
test('ring targets exclude both existing families and respect minimum levels',()=>{
  assert.equal(ring_roll('phys',0).total,55500)
  assert.equal(ring_roll('phys',0).hit,400)
  assert.equal(ring_roll('life',0).total,55700)
  assert.equal(ring_roll('life',0).hit,1000)
  assert.equal(ring_roll('life',50).total,18200)
  assert.equal(ring_roll('phys',50).total,20000)
  assert.ok(ring_roll('phys',50).included.some(row=>row.name.includes('Rarity')&&row.weight===1000))
  const pool=reviewed.pools['1'].prefix
  assert.equal(weight_roll(pool,74,[],'5045',0,75),null)
  assert.equal(weight_roll(pool,81,['PhysicalDamage'],'5045'),null)
  assert.equal(weight_roll(pool,40,[],'5045',50),null)
})
test('repeat fresh bases; salvage only failures; exact quantile; unknown prices block',()=>{
  const p=ring_roll('phys',0).p
  const cost=retry_cost(p,1,10,5,1000)
  assert.equal(cost.attempts,319)
  assert.ok(1-(1-p)**319>=.9&&1-(1-p)**318<.9)
  assert.equal(cost.p90,319*6+5)
  assert.equal(cost.gross,319*11)
  assert.equal(cost.mean,138.75*6+5)
  assert.equal(cost.gap,1000-cost.mean)
  assert.equal(retry_cost(1,1,100,10).mean,101)
  assert.equal(retry_cost(0,1,0),null)
  assert.equal(retry_cost(p,1,null),null)
  assert.equal(retry_cost(p,1,2,4),null)
  assert.equal(input_ex(''),null)
  assert.equal(input_ex('0'),0)
  assert.equal(input_ex('2',220),440)
})

test('comparison includes cost of losing each semi-finished base',()=>{
  const cost=crossover_ex({cost:1,roll:ring_roll('phys',0)},{cost:14.7153,roll:ring_roll('phys',35)})
  assert.ok(Math.abs((cost+1)*138.75-(cost+14.7153)*68.75)<1e-8)
  assert.equal(crossover_ex({cost:1,roll:ring_roll('phys',0)},null),null)
})

import {craft_batch_plan,batch_digest} from './src/lib/craft_batch.mjs'
const sword_text='Item Class: Two Hand Swords\nRarity: Rare\nDoom Edge\nTyrant Blade\n--------\nQuality: +12%\n--------\nItem Level: 82\n--------\n138% increased Physical Damage\n+32 to Strength\n19% increased Attack Speed'
test('batch compares independent eligible rolls with original and quality, without false odds',async()=>{
  const plan=craft_batch_plan(sword_text)
  assert.ok(plan.rows.some(row=>row.label.includes('Melee Skills')))
  assert.ok(plan.rows.every(row=>!row.roll&&!row.label.includes('Attack Speed')))
  assert.match(plan.rows[1].raw,/Quality: 20/)
  assert.equal(plan.rows[0].raw.split('\n').length,10)
  assert.notEqual(await batch_digest(plan.batch),await batch_digest(craft_batch_plan(sword_text,reviewed,'','Weapon 2').batch))
  assert.equal(craft_batch_plan(sword_text+'\nCorrupted').batch,undefined)
  assert.equal(craft_batch_plan(sword_text+'\nOther: fake').batch,undefined)
  assert.ok(craft_batch_plan(sword_text.replace('82','10')).rows.every(row=>!row.level||row.level<=10))
})
test('white and magic bases require an explicit base match and respect occupied groups',()=>{
  const item='物品类别：鞋子\n稀有度：魔法\n迅捷的皮靴\n--------\n物品等级：81\n--------\n移动速度提高 30%\n+32% 火焰抗性'
  assert.equal(craft_batch_plan(item).batch,undefined)
  const magic=craft_batch_plan(item,reviewed,'Featherweight Boots')
  assert.ok(magic.rows.length&&magic.rows.every(row=>!row.label.includes('Movement Speed')&&!row.label.includes('Fire Resistance')))
  const white=craft_batch_plan('Item Class: Boots\nRarity: Normal\nFeatherweight Boots\n--------\nItem Level: 80')
  assert.ok(white.start&&white.rows.every(row=>row.raw.includes(white.start)&&row.label!==white.start))
})
