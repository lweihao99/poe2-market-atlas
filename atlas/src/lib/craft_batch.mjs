import {parse_craft_item} from './craft_item.mjs'
import base_groups from './craft_bases.json' with {type:'json'}
import {reviewed,weight_roll} from './weighted_craft.mjs'

const slots={ring:['Ring 1','Ring 2'],helmet:['Helmet'],body:['Body Armour'],amulet:['Amulet'],belt:['Belt'],gloves:['Gloves'],boots:['Boots']}
const translations={力量:'Strength',敏捷:'Dexterity',智慧:'Intelligence',智力:'Intelligence',最大生命:'maximum Life',最大魔力:'maximum Mana',火焰抗性:'Fire Resistance',冰冷抗性:'Cold Resistance',闪电抗性:'Lightning Resistance',混沌抗性:'Chaos Resistance',所有元素抗性:'all Elemental Resistances',全元素抗性:'all Elemental Resistances',移动速度:'Movement Speed',攻击速度:'Attack Speed',物理伤害:'Physical Damage',闪避值:'Evasion Rating',护甲:'Armour',能量护盾:'Energy Shield'}
function clean_line(line) {
  return line.normalize('NFKC').replace(/\((?:implicit|enchant|rune|fractured|augmented|固有|固定|附魔|符文|分裂|破裂|隐式|[\d.]+[-–][\d.]+)\)/ig,'').trim()
    .replace(/^(\+?[\d.]+%?)\s*([\u3400-\u9fff]+)$/u,(all,n,key)=>translations[key]?n+' to '+translations[key]:all)
    .replace(/^([\u3400-\u9fff]+?)提高\s*([\d.]+%)$/u,(all,key,n)=>translations[key]?n+' increased '+translations[key]:all)
    .replace(/^附加\s*(\d+)\s*至\s*(\d+)\s*物理伤害$/,'Adds $1 to $2 Physical Damage')
}
function signature(text) {
  return text.toLowerCase().replace(/\d+(?:\.\d+)?/g,'#').replace(/[\s+]/g,'')
}
function priority(name) {
  const tests=[/adds # to # physical/i,/level of all melee/i,/maximum life/i,/increased physical damage$/i,/attack speed/i,/movement speed/i,/as life/i,/critical hit chance/i,/chaos resistance/i,/strength/i,/level of all/i,/resistance/i,/increased (?:armour|energy shield|evasion|spell damage)/i]
  const index=tests.findIndex(rule=>rule.test(name))
  return index<0?100:index
}
function midpoint([name,,,tiers],level) {
  const tier=tiers.filter(([required])=>required<=level).at(-1)
  if(!tier)return null
  const values=tier[1].map(value=>Array.isArray(value)?Math.floor((value[0]+value[1])/2):value)
  if(values.length!==(name.match(/#/g)||[]).length||!values.every(Number.isFinite))return null
  return {line:name.replace(/#/g,()=>String(values.shift())),level:tier[0]}
}

export function craft_batch_plan(raw,weights=reviewed,preferred='',position='') {
  const item=parse_craft_item(raw)
  if(!item||item.error||item.stop||!item.slot)return {error:item?.stop||item?.error||'请确认物品类别'}
  const {items,mods,families}=weights.catalog
  const allowed=new Set(base_groups[item.slot])
  const names=Object.keys(items).filter(name=>allowed.has(name.toLowerCase()))
  const base=names.filter(name=>(' '+item.name.toLowerCase()+' ').includes(' '+name.toLowerCase()+' ')).sort((a,b)=>b.length-a.length)[0]||names.find(name=>name===preferred)
  const positions=slots[item.slot]||['Weapon 1','Weapon 2']
  const slot=positions.includes(position)?position:positions[0]
  const plan={base,names,positions,slot,rows:[]}
  if(!base)return {...plan,error:'未匹配英文底材。请选择对应底材，再生成试算。'}
  const [code,implicit_templates]=items[base]
  const options=families[code].map(id=>({id,mod:mods[id]}))
  const fixed=item.affixes.filter(row=>row.fixed).flatMap(row=>row.lines.map(clean_line))
  const explicit=item.affixes.filter(row=>!row.fixed)
  const lines=explicit.flatMap(row=>row.lines.map(clean_line))
  if([...fixed,...lines].some(text=>!/^[\x20-\x7e]+$/.test(text)||/[{}<>:]/.test(text))||item.quality>99)
    return {...plan,error:'有无法安全转换的文字。请复制英文版装备或去掉备注，避免漏算属性。'}
  if(!fixed.length&&implicit_templates.length&&implicit_templates.every(text=>typeof text==='string'&&!/[\d#{}:]/.test(text))){
    fixed.push(...implicit_templates)
    plan.implicit=true
  }
  if(!fixed.length&&implicit_templates.length)return {...plan,error:'底材缺少有数值的固有属性。请复制包含固有属性的完整文本。'}
  const occupied=new Set()
  const counts={prefix:0,suffix:0}
  let unknown=0
  for(const affix of explicit){
    const key=signature(affix.lines.map(clean_line).join(', '))
    const match=options.find(({mod})=>signature(mod[0])===key)
    if(match){
      for(const family of match.mod[2])occupied.add(family)
      counts[match.mod[1]]++
    }else{
      unknown++
      if(affix.side)counts[affix.side==='前'?'prefix':'suffix']++
    }
  }
  plan.unknown=unknown
  const build_raw=(additions,quality=item.quality)=>['Rarity: RARE','Atlas Trial',base,'Quality: '+quality,'Item Level: '+item.level,'Implicits: '+fixed.length,...fixed,...lines,...additions].join('\n')
  if(item.start==='rare')plan.rows.push({label:'粘贴原件',raw:build_raw([])})
  const can_quality=['heavy','light','bow','crossbow','gloves','boots','body','helmet'].includes(item.slot)
  if(item.start==='rare'&&can_quality&&item.quality<20)plan.rows.push({label:'只补至 20% 品质',raw:build_raw([],20)})
  const sorted=options.filter(({mod})=>!mod[0].includes(',')&&!mod[2].some(id=>occupied.has(id))&&
    !lines.some(line=>signature(line)===signature(mod[0]))&&counts[mod[1]]<3&&midpoint(mod,item.level))
    .sort((a,b)=>priority(a.mod[0])-priority(b.mod[0]))
  const starter=item.start==='white'?sorted.shift():null
  const first=starter?midpoint(starter.mod,item.level).line:null
  plan.start=first
  plan.materials=item.start==='white'?['Orb of Transmutation','Regal Orb']:item.start==='magic'?['Regal Orb']:['Exalted Orb']
  if(explicit.length<6)for(const {id,mod} of sorted){
    if(starter&&mod[2].some(key=>starter.mod[2].includes(key)))continue
    const {line,level}=midpoint(mod,item.level)
    const side=mod[1]
    const other=side==='prefix'?'suffix':'prefix'
    const pool=weights.pools[code]?.[side]
    const roll=!unknown&&item.start==='rare'&&counts[other]===3&&!/catalyst|desecrat|催化|亵渎/i.test(raw)
      ?weight_roll(pool,item.level,[...occupied],id,0,level):null
    plan.rows.push({label:line,side:side==='prefix'?'前缀':'后缀',level,roll,raw:build_raw(first?[first,line]:[line])})
    if(plan.rows.length>=9)break
  }
  if(!plan.rows.length)return {...plan,error:'找不到可用的目标档位，请检查物等和词缀。'}
  plan.batch=plan.rows.map(row=>({base,slot,raw:row.raw}))
  return plan
}
export async function batch_digest(batch) {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(batch)))
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')
}
