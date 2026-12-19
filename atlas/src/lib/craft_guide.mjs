// PoE2 1.0, checked against poe2db.tw/us/Essence and PoB2 Data/Essence.lua.
// Restrict to reviewed classes. A magic-to-rare essence guarantees one modifier, never a full item.
const main_hand = '先找有高物理百分比或攻速的蓝底。不要与目标点伤同组。'
const armour = '先选防御类型和需求属性，再保留适合角色的抗性或防御词缀。'
export const craft_slots = {
  heavy:['双手剑 / 斧 / 锤', main_hand],
  light:['单手剑 / 斧 / 锤', main_hand],
  bow:['弓', main_hand], crossbow:['弩', main_hand],
  wand:['法杖','保留适合主技能的技能等级或暴击，检查法术标签。'],
  staff:['长杖','选择施法用长杖，排除近战长棍。先确认技能等级。'],
  boots:['鞋子','优先买已有足够移动速度的蓝鞋，再补生命或抗性。精华不会保证移速。'],
  gloves:['手套','优先保留攻速或构筑要求的属性，再补生命或抗性。'],
  helmet:['头盔',armour], body:['胸甲',armour],
  belt:['腰带','先检查护符槽与基底属性，再补生命或抗性。'],
  ring:['戒指','先看基底固有词缀和缺口，保留伤害或属性，再补抗性。'],
  amulet:['项链','先保留需要的技能等级或属性，确认更换后仍能装备。']
}
const resist_slots = 'boots gloves helmet body belt ring amulet'
const attack_slots = 'heavy light bow crossbow'
const goals = [
  ['Abrasion','物理点伤','前',attack_slots,'(10–15) 至 (18–26)','(16–24) 至 (28–42)','(13–20) 至 (23–34)','(21–32) 至 (36–54)'],
  ['Haste','攻击速度','后',attack_slots,'17–19%','23–25%','11–13%','14–16%','bow crossbow'],
  ['Flames','火焰点伤','前',attack_slots,'(20–24) 至 (32–37)','(35–44) 至 (56–71)','(27–34) 至 (41–52)','(51–64) 至 (77–98)'],
  ['Ice','冰霜点伤','前',attack_slots,'(17–20) 至 (26–32)','(31–38) 至 (47–59)','(23–28) 至 (35–43)','(42–53) 至 (64–81)'],
  ['Electricity','闪电点伤','前',attack_slots,'(1–3) 至 (55–60)','(1–6) 至 (85–107)','(1–4) 至 (73–81)','(1–8) 至 (117–149)'],
  ['Sorcery','法术伤害（更多）','前','wand staff','32–36%','42–46%','51–57%','67–76%','staff'],
  ['Alacrity','施法速度','后','wand staff','16–18%','22–24%','24–28%','34–37%','staff'],
  ['the Body','最大生命','前','belt helmet body boots gloves amulet','+80–99','+100–119','+100–119','+120–139','belt helmet body'],
  ['Insulation','火焰抗性','后',resist_slots,'+21–25%','+31–35%'],
  ['Thawing','冰霜抗性','后',resist_slots,'+21–25%','+31–35%'],
  ['Grounding','闪电抗性','后',resist_slots,'+21–25%','+31–35%'],
  ['Ruin','混沌抗性','后',resist_slots,'+8–11%','+16–19%'],
  ['Enhancement','护甲、闪避与能量护盾','前','helmet body boots gloves','56–67%','68–79%'],
  ['the Mind','最大魔力','前','boots gloves helmet ring amulet','+65–79','+80–89','+80–89','+90–104','ring amulet']
]
export function craft_targets(slot) {
  return goals.filter(row => row[3].split(' ').includes(slot)).map(row => {
    const [id, label, side] = row
    const alt = row[6] && (row[8] || 'heavy crossbow').split(' ').includes(slot)
    return {id, label, side, ranges:alt ? row.slice(6,8) : row.slice(4,6)}
  })
}

export function craft_quote(name, {items, league, digest, prices={}, rates={}, now=Date.now()}) {
  const local = items.find(row => row.name === name && (!row.league || row.league === league) && (row.unit === 'exalted' || row.price_source === 'manual') && row.avg_price > 0 && Number.isFinite(row.avg_price))
  const factor = {exalted:1,chaos:rates.chaosToExalted,divine:rates.divineToExalted}[local?.unit]
  const manual = local?.price_source === 'manual' && Number.isFinite(factor) && factor > 0
  const fresh = time => time <= now + 60000 && time >= now - 3 * 3600000
  const market = local?.price_source !== 'manual' && fresh(Date.parse(local?.updated_at)) && now-Date.parse(local.updated_at)<3600000 && local.volume_ex!==0 ? local.avg_price : null
  const pair = league && digest?.league === league && fresh(digest.start * 1000) && (digest.start+3600)*1000<=now
    ? digest.quotes?.find(row => row.name === name && row.league === league && row.price > 0 && Number.isFinite(row.price) && row.units > 0) : null
  const official = pair?.units >= 50 ? pair.price : null
  const custom = Number(prices[name])
  const price = custom > 0 && Number.isFinite(custom) ? custom : manual ? local.avg_price * factor : official ?? market
  const source = custom > 0 && Number.isFinite(custom) ? '本次填写' : manual ? '站内手动价' : official ? 'GGG' : market ? 'poe.ninja' : '待补价'
  return {name, price, source, market, pair, conflict:!!(market && official && Math.abs(official / market - 1) >= 0.25)}
}

export function craft_plan(input) {
  const {slot, target_id, tier, start, blocked, finish, quality=0, gain=1, sockets=0, filled=0, inventory={}} = input
  const target = craft_targets(slot).find(row => row.id === target_id)
  if (blocked) return {stop:'已腐化、镜像或不可修改的物品请停手，换可加工的底材。'}
  if (!target || ![0,1].includes(tier) || !['white','magic','rare'].includes(start)) return {stop:'请重新选择适用的底材和目标。'}
  if (start === 'rare' && !finish) return {stop:'普通和高阶精华都要求蓝装。保留现有黄装，另找合格蓝底再做。'}
  if (start !== 'rare' && input.conflict) return {stop:'目标词缀可能冲突或没有位置。换底或改选目标，先别消耗精华。'}
  const steps = []
  function step(name, count, title, detail) {
    if (!count) return
    const quote = craft_quote(name,input)
    const owned = Math.max(0, Math.floor(Number(inventory[name]) || 0))
    steps.push({...quote, count, title, detail, need:Math.max(0,count-owned)})
  }
  if (start === 'white') {
    step('Greater Orb of Transmutation',1,'白装升蓝','只生成一条随机词缀，最低词缀等级 44。先核对底材能否使用，不合格就停，换新白底。')
  }
  const prep = steps.length
  if (start !== 'rare') {
    step((tier ? 'Greater ' : '') + 'Essence of ' + target.id,1,'蓝装升黄 · '+target.label+' '+target.ranges[tier],
      '确认已有词缀值得保留、没有同组冲突，且可新增该'+target.side+'缀。精华会直接升黄，无需富豪石。若要双词缀蓝底，请提前备好。')
  }
  if (finish) {
    if (slot !== 'heavy' || ![quality,gain,sockets,filled].every(Number.isInteger) || quality < 0 || quality > 30 || gain < 1 || gain > 20 || sockets < 0 || sockets > 2 || filled < 0 || filled > sockets) return {stop:'请检查双手武器的品质、单次增量和孔位。已占孔不能超过总孔数。'}
    step("Blacksmith's Whetstone",Math.max(0,Math.ceil((20-quality)/gain)),'补至 20% 品质','先在游戏确认单次增量，达到目标就停。只为物理伤害准备。')
    step("Artificer's Orb",2-sockets,'补至两孔','仅适用可开两孔的普通规格双手武器。开孔前确认上限。')
    step('Greater Iron Rune',2-filled,'空孔装铁符文','每枚提供 18% 武器物理伤害提高。保留已占孔，先确认没有其他符文需求。')
  }
  const missing = steps.filter(row => !row.price).length
  const subtotal = steps.reduce((sum,row) => sum + row.count * row.price,0)
  const cash = steps.some(row => row.need && !row.price) ? null : steps.reduce((sum,row) => sum + row.need * row.price,0)
  const base = input.base
  const has_base = base != null && String(base).trim() !== '' && Number(base) >= 0 && Number.isFinite(Number(base))
  const p = start === 'white' ? Number(input.chance)/100 : 1
  const ready = !missing && has_base && p > 0 && p <= 1
  const attempt = Number(base) + (prep ? steps[0].price : 0)
  const once = subtotal - (prep ? steps[0].price : 0)
  const attempts = ready ? (p === 1 ? 1 : Math.ceil(Math.log(0.1)/Math.log1p(-p))) : null
  const mean = ready ? once + attempt / p : null
  const budget = ready ? once + attempt * attempts : null
  return {steps, missing, subtotal, cash, mean, budget, attempts, conflict:steps.some(row => row.conflict && row.source === 'GGG')}
}
