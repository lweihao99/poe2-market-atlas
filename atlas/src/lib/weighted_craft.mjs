import data from './craft_weights.json' with {type:'json'}
export const reviewed = data
export const ring_families = {
  phys:['IncreasedLife','IncreasedAccuracy'],
  life:['PhysicalDamage','IncreasedAccuracy']
}
export const orb_choices = [
  ['Exalted Orb',0,'普通崇高石'],['Greater Exalted Orb',35,'高阶崇高石'],['Perfect Exalted Orb',50,'完美崇高石']
]

export function weight_roll(pool,level,blocked,target,minimum=0,threshold=0) {
  if (!pool?.groups || !Number.isInteger(level) || level<1 || level>100 || level<minimum) return null
  const deny=new Set(blocked)
  let hit=0,total=0
  const included=[]
  for (const group of pool.groups) {
    if (group.groups.some(id=>deny.has(id))) continue
    const eligible=group.tiers.filter(([required])=>required<=level)
    if (!eligible.length) continue
    // Keep the highest available tier when a minimum would remove a family entirely.
    const floor=Math.min(minimum,eligible.at(-1)[0])
    let sum=0
    for (const [required,weight] of eligible) {
      if (required<floor) continue
      if (!Number.isSafeInteger(weight)||weight<=1) return null
      total+=weight
      sum+=weight
      if (group.id===target&&required>=threshold) hit+=weight
    }
    included.push({name:group.name,weight:sum})
  }
  if (!(total>0&&hit>0&&hit<=total)) return null
  return {hit,total,p:hit/total,included}
}

export function retry_cost(p,materials,base,salvage=0,buy=null) {
  if (![p,materials,base,salvage].every(Number.isFinite)||p<=0||p>1||materials<=0||base<0||salvage<0||salvage>base+materials) return null
  const attempts=p===1?1:Math.ceil(Math.log(.1)/Math.log1p(-p))
  const spend=base+materials
  const mean=spend+(1/p-1)*(spend-salvage)
  const p90=spend+(attempts-1)*(spend-salvage)
  return {mean,attempts,p90,gross:attempts*spend,
    gap:Number.isFinite(buy)&&buy>0?buy-mean:null}
}

export function ring_roll(mode,minimum,weights=data) {
  const target=mode==='phys'?'5045':'5042'
  return weight_roll(weights.pools['1'].prefix,81,ring_families[mode],target,minimum,mode==='phys'?75:54)
}

export function input_ex(value,rate=1) {
  if (value==null||String(value).trim()===''||!Number.isFinite(rate)||rate<=0) return null
  const n=Number(value)
  return Number.isFinite(n)&&n>=0?n*rate:null
}

// Compare expected total spend including the repeated loss of the base.
export function crossover_ex(first,second) {
  if (!first?.cost||!second?.cost||second.roll.p<=first.roll.p) return null
  const value=(second.cost*first.roll.p-first.cost*second.roll.p)/(second.roll.p-first.roll.p)
  return value>0&&Number.isFinite(value)?value:null
}
