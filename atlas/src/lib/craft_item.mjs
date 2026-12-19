import base_groups from './craft_bases.json' with {type:'json'}
import {craft_targets, craft_quote} from './craft_guide.mjs'

const base_slots = new Map()
for (const [slot, names] of Object.entries(base_groups)) {
  for (const name of names) base_slots.set(name, base_slots.has(name) ? null : slot)
}
const class_rules = {
  heavy:/^(?:two hand(?:ed)? (?:swords?|axes?|maces?)|双手[剑斧锤]|双手巨剑)$/,
  light:/^(?:one hand(?:ed)? (?:swords?|axes?|maces?)|单手[剑斧锤])$/,
  bow:/^(?:bows?|弓)$/, crossbow:/^(?:crossbows?|弩|十字弩)$/,
  wand:/^(?:wands?|法杖|魔杖)$/,staff:/^(?:staff|staves|长杖)$/,
  boots:/^(?:boots?|鞋子?|靴子?|短靴)$/,gloves:/^(?:gloves?|手套)$/,
  helmet:/^(?:helmets?|头盔|头部)$/,body:/^(?:body armou?rs?|胸甲|身体护甲)$/,
  ring:/^(?:rings?|戒指|指环)$/,belt:/^(?:belts?|腰带)$/,amulet:/^(?:amulets?|项链|护身符)$/
}
const translations = {'雙':'双','單':'单','劍':'剑','錘':'锤','長':'长','頭':'头','盔':'盔','環':'环','帶':'带','項':'项','鍊':'链','鏈':'链','護':'护','體':'体','傳':'传','類':'类','種':'种','級':'级','質':'质','詞':'词','綴':'缀','後':'后','隱':'隐','顯':'显','損':'损','汙':'污','鏡':'镜','複':'复','鑑':'鉴','識':'识','鑒':'鉴','無':'无','變':'变','傷':'伤','擊':'击','動':'动','閃':'闪','電':'电','點':'点','術':'术','與':'与','屬':'属','賦':'赋','數':'数','飾':'饰','擴':'扩','增':'增','稀':'稀','鍛':'锻','鍾':'钟','轉':'转','臨':'临','復':'复','藥':'药','獲':'获','凍':'冻','禦':'御','額':'额','為':'为','寶':'宝','獎':'奖','詛':'诅','詠':'咏','華':'华','結':'结','純':'纯'}
function normalize(line) {
  return line.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/[\u3400-\u9fff]/g,c=>translations[c]||c).replace(/(?<=[\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g,'').trim().toLowerCase()
}
const rarity_map = {normal:'white',普通:'white',一般:'white',magic:'magic',魔法:'magic',rare:'rare',稀有:'rare',unique:'unique',传奇:'unique',暗金:'unique'}
const tag_rules = [
  ['levels',/level[s]? of .*skills?|(?:技能|宝石).*等级|等级.*技能/],
  ['move',/movement speed|移动速度|移动速率/],
  ['Haste',/attack speed|攻击速度|攻击速率/],
  ['Alacrity',/cast speed|施法速度|施放速度/],
  ['physical',/increased physical damage|物理伤害(?:提高|增加|提升)|(?:提高|增加|提升).*物理伤害|%.*物理伤害/],
  ['Abrasion',/adds? .*physical damage|附加.*物理伤害|增加\s*\d+\s*(?:到|至|-).*物理伤害/],
  ['Flames',/adds? .*fire damage|附加.*火焰伤害/],
  ['Ice',/adds? .*cold damage|附加.*冰(?:冷|霜)伤害/],
  ['Electricity',/adds? .*lightning damage|附加.*闪电伤害/],
  ['Sorcery',/spell damage|法术伤害/],
  ['crit',/critical (?:hit|strike|damage)|暴击|爆击/],
  ['the Body',/maximum life|最大生命|生命上限/],
  ['the Mind',/maximum mana|最大魔力|魔力上限|最大法力/],
  ['Ruin',/chaos resistance|混沌抗性/],
  ['Insulation',/fire resistance|火焰抗性|火焰抗/],
  ['Thawing',/cold resistance|冰冷抗性|冰霜抗性/],
  ['Grounding',/lightning resistance|闪电抗性/],
  ['resist',/resistances?|抗性/],
  ['Enhancement',/energy shield|armour|evasion|能量护盾|护甲|闪避/],
  ['attribute',/strength|dexterity|intelligence|attributes|力量|敏捷|智慧|智力|全属性/],
  ['sustain',/leech|regenerate|on hit|on kill|偷取|回复|再生/],
  ['special',/spirit|rage|grants? skill|精魂|怒火|怒气|赋予.*技能/]
]
function tags_of(text) {
  const clean = normalize(text).replace(/\([^)]*\)/g,'')
  return tag_rules.filter(([,rule])=>rule.test(clean)).map(([tag])=>tag)
}
function class_slot(value) {
  return Object.keys(class_rules).find(key=>class_rules[key].test(value.replace(/-/g,' ')))
}
export function parse_craft_item(raw) {
  if (!raw?.trim()) return null
  if (raw.length>16000) return {error:'文本过长，请一次只粘贴一件装备。'}
  const lines=raw.split(/\r\n?|\n/).map(line=>line.trim()).filter(Boolean)
  const normalized=lines.map(normalize)
  const rarity_key=/^(?:rarity|稀有度|稀有性):\s*(.*)$/
  const class_key=/^(?:item class|物品(?:种类|类别|类型|分类|种类名称)):\s*(.*)$/
  const level_key=/^(?:item level|物品等级|物等):\s*(\d+)$/
  const values=pattern=>normalized.map(line=>line.match(pattern)?.[1]).filter(Boolean)
  const [rarity]=values(rarity_key)
  const [kind]=values(class_key)
  const [level]=values(level_key)
  if (values(rarity_key).length>1||values(class_key).length>1||values(level_key).length>1) return {error:'检测到多件装备，请一次粘贴一件。'}
  const start=rarity_map[rarity]
  if (!['white','magic','rare','unique'].includes(start)) return {error:'请复制普通、魔法或稀有装备的完整文本，需包含稀有度。'}
  const header_end=normalized.findIndex(line=>/^-{4,}$/.test(line))
  const names=lines.slice(normalized.findIndex(line=>rarity_key.test(line))+1,header_end).filter(line=>!class_key.test(normalize(line)))
  if (header_end<1 || !names.length || !level || +level<1 || +level>100) return {error:'缺少装备名、分隔线或有效物品等级，请在游戏中对准装备按 Ctrl+C。'}
  const name=names.at(-1)
  const base_slot=base_slots.get(normalize(name))
  const slot=kind ? class_slot(kind) : base_slot
  let stop=''
  if (start==='unique') stop='传奇装备不使用普通制作路线。请保留原物品。'
  if (normalized.some(line=>/^(?:unidentified|未鉴定|未辨识|尚未辨识|未鉴识)$/.test(line))) stop='未鉴定装备无法判断已有词缀。请先评估未鉴定价值。'
  if (normalized.some(line=>/^(?:corrupted|mirrored|unmodifiable|(?:已|被)?(?:腐化|污染|镜像|复制|镜像复制)|不可修改|无法修改)$/.test(line))) stop='检测到腐化、镜像或不可修改标记，停止加工。'
  if (base_slot && kind && slot && slot!==base_slot) stop='物品类别与底材名称冲突，请检查原文。'
  if (!slot && kind && !stop) stop='该物品类别暂未校验做装规则，请保留原物品。'
  const mods=[]
  let group=null
  for (let i=normalized.findIndex(line=>level_key.test(line))+1;i<lines.length;i++) {
    const line=normalized[i]
    if (/^-{4,}$/.test(line)) {group=null;continue}
    if (/^(?:note|备注|quality|品质|sockets|插槽|镶孔|需求|requirements|level|等级|physical damage|物理伤害|攻击速度|armour|energy shield|evasion rating|护甲|能量护盾|闪避值):|^(?:corrupted|mirrored|unidentified|已腐化|已污染|已镜像|未鉴定|未辨识|right click|shift click|you cannot use)/.test(line)) continue
    if (/^[{【]/.test(line)) {
      const prefix=/prefix|前缀/.test(line)
      const suffix=/suffix|后缀/.test(line)
      group={side:prefix?'前':suffix?'后':'',fixed:/implicit|enchant|rune|固有|基底|附魔|符文|隐式/.test(line), fractured:/fractured|分裂|破裂/.test(line),lines:[]}
      mods.push(group)
      continue
    }
    const fixed=/\((?:implicit|enchant|rune|augmented rune|soul core|固有|固定基底词缀|基底|固定|附魔|符文|隐式|灵魂核心)\)/.test(line)
    const fractured=/\((?:fractured|分裂|破裂)\)/.test(line)
    if (group) {
      group.lines.push(lines[i])
      group.fixed ||= fixed
      group.fractured ||= fractured
    } else mods.push({side:'',fixed,fractured,lines:[lines[i]]})
  }
  const affixes=mods.filter(row=>row.lines.length).map(row=>({...row,text:row.lines.join(' · '),tags:tags_of(row.lines.join(' '))}))
  const explicit=affixes.filter(row=>!row.fixed)
  if (!stop && start!=='white' && !explicit.length) stop='未读到可分析的显式词缀，请复制完整装备。'
  if (!stop && start==='white' && explicit.length) stop='普通底材出现未识别属性，请先核对物品稀有度与固有词缀。'
  const quality=Number(values(/^(?:quality|品质):\s*\+?(\d+)%/)[0]||0)
  const sockets=values(/^(?:sockets|插槽|镶孔):\s*(.*)/)[0]
  const holes=!sockets?0:/^[srgbw](?:[ -]+[srgbw])*$/i.test(sockets)?sockets.split(/[ -]+/).length:null
  return {name,kind,slot,start,level:+level,quality,holes,affixes,stop,
    prefix:explicit.filter(row=>row.side==='前').length,suffix:explicit.filter(row=>row.side==='后').length,
    unknown:explicit.filter(row=>!row.side).length}
}

export const focuses = {
  physical:['物理攻击',['physical','Abrasion','Haste','crit','levels'],['Abrasion','Haste']],
  elemental:['元素攻击',['Flames','Ice','Electricity','Haste','crit','levels'],['Haste','Electricity','Ice','Flames']],
  spell:['法术输出',['Sorcery','Alacrity','levels','crit','the Mind'],['Sorcery','Alacrity','the Mind']],
  life:['生命与抗性',['the Body','resist','move','levels'],['the Body','Ruin','Insulation','Thawing','Grounding']],
  shield:['能量护盾',['Enhancement','resist','move','the Mind','levels'],['Enhancement','Ruin','the Mind']]
}
export function default_focus(item) {
  if (['wand','staff'].includes(item.slot)) return 'spell'
  if (['heavy','light','bow','crossbow'].includes(item.slot)) {
    const tags=item.affixes.filter(row=>!row.fixed).flatMap(row=>row.tags)
    return tags.some(tag=>['Flames','Ice','Electricity'].includes(tag))&&!tags.includes('physical')&&!tags.includes('Abrasion')?'elemental':'physical'
  }
  return 'life'
}
// Compare simple single-stat lines to the reviewed essence range, not to an inferred mod tier.
function reference_range(item,row) {
  if (row.fixed||row.fractured||row.lines.length!==1) return
  const clean=normalize(row.text).replace(/\([^)]*\)/g,'')
  const numbers=clean.match(/\d+(?:\.\d+)?/g)
  if (numbers?.length!==1||/-\s*\d/.test(clean)) return
  const candidates=craft_targets(item.slot).filter(goal=>row.tags.includes(goal.id))
  if (candidates.length!==1) return
  const goal=candidates[0]
  if (!['Haste','Alacrity','Insulation','Thawing','Grounding','Ruin','the Body','the Mind'].includes(goal.id)) return
  if (/and |与|和|每|per |while |during |regen|recover|leech|回复|偷取|recently/.test(clean)) return
  if (goal.ranges[1].includes('%')!==clean.includes('%')) return
  const floor=Number(goal.ranges[1].match(/\d+/)[0])
  return {weak:Number(numbers[0])<floor,range:goal.ranges[1]}
}
export function review_affixes(item,focus) {
  return item.affixes.map(row=>{
    const has=tag=>row.tags.includes(tag)
    let reason='用途依赖技能和其他装备，先核对后再投入。'
    let keep=false
    if (row.fixed) reason='固有、附魔或镶嵌效果，单独展示，不占显式词缀计数。'
    else if (row.fractured) {keep=true;reason='带破裂标记，请先核对该物品可用的工艺。'}
    else if (has('move')&&item.slot==='boots') {keep=true;reason='鞋子的移动速度影响走位，后续精华不保证补回。'}
    else if (has('levels')||has('special')) {keep=true;reason='可能影响技能等级、精魂或技能循环，需与主技能核对。'}
    else if (focuses[focus][1].some(has)) {
      keep=true
      reason=has('resist')?'影响抗性缺口，替换前核对角色面板。':has('physical')||has('Abrasion')?'物理百分比与点伤可以互补。':has('Haste')||has('Alacrity')?'提高出手频率，也要检查资源消耗。':'符合「'+focuses[focus][0]+'」方向，数值档位仍需核对。'
    } else if (has('attribute')||has('sustain')) reason='可能维持穿戴需求或续航，不能仅按伤害判断。'
    const benchmark=reference_range(item,row)
    if (benchmark) {
      reason+=' 高阶精华参考 '+benchmark.range+'，当前'+(benchmark.weak?'低于其下限。':'已达到其下限。')
      if (benchmark.weak && keep) reason+=' 保留方向，勿为追数值直接洗掉。'
    }
    return {...row,keep,reason}
  })
}
export function next_targets(item,focus) {
  const tags=new Set(item.affixes.filter(row=>!row.fixed).flatMap(row=>row.tags))
  const order=focuses[focus][2]
  return craft_targets(item.slot).map(row=>({...row,exists:tags.has(row.id),
    full:(row.side==='前'?item.prefix:item.suffix)>=3, priority:order.includes(row.id)?order.indexOf(row.id):99
  })).sort((a,b)=>Number(a.exists||a.full)-Number(b.exists||b.full)||a.priority-b.priority)
}

function omen_for(side) {
  return side==='前'?'Omen of Sinistral Exaltation':'Omen of Dextral Exaltation'
}

// A route is one pass from the supplied item. Never charge old costs again or
// present a stochastic roll as the guaranteed price of obtaining the target.
export function plan_craft_item(item,focus,target,context) {
  if (item.stop || !item.slot || !target) return {stop:item.stop||'请选择已核对的装备类别和目标。'}
  if (target.exists || target.full) return {stop:target.exists?'已有同类效果，避免重复投资。请改选其他目标。':'已识别三个同侧词缀，先保留原装备。'}
  if (item.prefix+item.suffix>=6) return {stop:'已识别六条显式词缀，停止追加。'}
  const {inventory={},budget,confirmed=false}=context
  const limit=budget==null||budget===''?Infinity:Math.max(0,Number(budget)||0)
  const quotes=new Map()
  function price_of(name) {
    if (!quotes.has(name)) {
      const row=craft_quote(name,context)
      const owned=Number(inventory[name])
      if (name==='Exalted Orb') Object.assign(row,{price:1,source:'计价单位',conflict:false})
      quotes.set(name,{...row,need:Number.isFinite(owned)&&owned>=1?0:1})
    }
    return quotes.get(name)
  }
  const options=[]
  function route(id,label,description,steps,names,controlled=false) {
    const rows=names.map(price_of)
    const miss=rows.some(row=>!row.price)
    const conflict=rows.some(row=>row.conflict && row.source==='GGG')
    const cost=miss?null:rows.reduce((sum,row)=>sum+row.price,0)
    const cash=rows.some(row=>row.need&&!row.price)?null:rows.reduce((sum,row)=>sum+row.need*row.price,0)
    const status=miss?'待补价':conflict?'请核价':cash>limit?'超预算':''
    options.push({id,label,description,steps,rows,cost,cash,status,controlled})
  }
  const side=target.side+'缀'
  const omen=omen_for(target.side)
  const random_stop='只追加一次，结果随机。完成后重新复制，先核对空位再决定是否继续。'
  const directed='激活 '+omen+'，确认生效后使用 1 个 Exalted Orb。只能限定'+side+'，不能指定具体词缀。'
  let check=''
  if (item.start==='rare') {
    check='已在游戏确认可修改、'+side+'有空位，且目标无同组冲突'
    if ((target.side==='前'?item.suffix:item.prefix)>=3) {
      route('ex','直接追加','另一侧已有三条，请核对上限后再决定是否需要预兆。',['确认没有激活额外预兆，使用 1 个 Exalted Orb。',random_stop],['Exalted Orb'])
    } else {
      route('ex','随机追加','可能消耗另一侧的空位。',['确认两侧都能接受新词缀，使用 1 个 Exalted Orb。',random_stop],['Exalted Orb'])
      route('omen','限定'+side,'保护另一侧空位，结果仍随机。',[directed,random_stop],[omen,'Exalted Orb'],true)
    }
    for (const [name,min] of [['Greater Exalted Orb',35],['Perfect Exalted Orb',50]]) {
      if (item.level>=min) route(name,'最低词缀等级 '+min,'不限定前后缀，也不保证高阶或目标词缀。',['确认底材支持且两侧结果都可接受，使用 1 个 '+name+'。',random_stop],[name])
    }
  } else {
    const normal=price_of('Essence of '+target.id)
    const greater=price_of('Greater Essence of '+target.id)
    const best=greater.price && (!normal.price||greater.price<=normal.price)?1:0
    const essence=index=>[normal,greater][index].name
    const upgrade=index=>'确认蓝底合格、没有同组冲突后，用 1 个 '+essence(index)+' 升黄，增加'+target.label+' '+target.ranges[index]+'。'
    if (item.start==='white') {
      for (const [name,min] of [['Orb of Transmutation',0],['Greater Orb of Transmutation',44],['Perfect Orb of Transmutation',70]]) {
        if(item.level && item.level<min) continue
        const tier=min?1:best
        route(name,min?'首词等级 ≥ '+min:'普通蜕变','仅计一次合格的材料，失败要另备白底。',[
          '先用 1 个 '+name+' 随机生成一条词缀。'+(item.slot==='boots'?'优先找移动速度。':''),
          '重新粘贴蓝装检查。若词缀无用、与目标冲突或已达目标，先停手。',upgrade(tier)
        ],[name,essence(tier)])
      }
    } else {
      check='已确认蓝底值得保留，游戏允许添加目标'+side+'且无同组冲突'
      for (const index of [0,1]) {
        route(index?'greater':'normal',index?'高阶精华':'普通精华',target.label+' '+target.ranges[index],
          [upgrade(index),'先停在这一步，检查新黄装。无需再用富豪石。'],[essence(index)],true)
      }
      const next=next_targets(item,focus).find(row=>!row.exists&&!row.full&&row.id!==target.id&&row.priority<99)
      if (next) {
        const second=omen_for(next.side)
        route('follow','高阶精华 + 定向追加','第二步只限定'+next.side+'缀，可尝试追求'+next.label+'。',[
          upgrade(1),'先重新复制黄装并检查空位。仅在仍缺'+next.label+'、可接受其他'+next.side+'缀时继续。',
          '确认存在空位后，激活 '+second+'，使用 1 个 Exalted Orb。'+random_stop
        ],[greater.name,second,'Exalted Orb'])
      } else {
        route('follow','高阶精华 + 随机追加','额外一次随机结果，不保证提高价值。',[
          upgrade(1),'重新复制黄装；仅在确认有空位且接受随机结果时，再使用 1 个 Exalted Orb。',random_stop
        ],[greater.name,'Exalted Orb'])
      }
    }
  }
  options.sort((a,b)=>(a.cost??Infinity)-(b.cost??Infinity))
  const possible=options.filter(row=>!row.status)
  const recommended=item.start==='rare'?possible.find(row=>row.id==='omen')||possible.find(row=>row.id==='ex')
    :item.start==='magic'?possible.find(row=>row.controlled):possible[0]
  return {options,quotes:[...quotes.values()],check,locked:!!check&&!confirmed,recommended,limit}
}
