import {affix_value,affix_exchange,affix_market,direct_target,essence_index,market_href,valuation_groups} from './affix-value.js'
import {tablet_help,tablet_plan,tablet_verdict} from './tablet-plan.js'
import {read_database} from './db-reader.js'

const strategies={
 gear:{title:'装备与商店',default_group:'Rings',goals:{auto:'跟随我的 BD',attack:'攻击武器',spell:'法术输出',minion:'召唤物',defence:'抗性与生存',loot:'掉宝稀有度',levelling:'练级过渡'}},
 tablet:{title:'洗碑牌',default_group:'Breach_Tablet',goals:{special:'玩法专属产出',density:'怪群与稀有怪',boss:'首领掉落',loot:'物品数量与稀有度',essence:'精华与保险箱'}},
 map:{title:'地图排雷',default_group:'Waystones_top_tier',goals:{risk:'高风险地图',recovery:'回复与续航',attack:'攻击与暴击受限',density:'怪群与稀有怪',abyss:'深渊收益'}},
 relic:{title:'试炼圣物',default_group:'Amphora_Relic',goals:{honour:'荣誉与回复',merchant:'商人与圣水',boss:'首领与伤害',speed:'加速通关'}},
}
const labels={Waystones_top_tier:'高阶地图',Waystones_mid_tier:'中阶地图',Waystones_low_tier:'低阶地图',Breach_Tablet:'裂隙碑牌',Abyss_Tablet:'深渊碑牌',Overseer_Tablet:'首领碑牌',Delirium_Tablet:'谵妄碑牌',Expedition_Tablet:'探险碑牌',Ritual_Tablet:'祭坛碑牌',Temple_Tablet:'神庙碑牌',Irradiated_Tablet:'辐照碑牌',Rings:'戒指',Amulets:'项链',Belts:'腰带',One_Hand_Swords:'单手剑',Two_Hand_Swords:'双手剑',Wands:'法杖',Bows:'弓',Crossbows:'十字弩',Boots:'鞋',Body_Armours:'胸甲',Helmets:'头盔',Gloves:'手套',Shields:'盾牌',Spears:'长矛',Daggers:'匕首',Quarterstaves:'长棍',Staves:'长杖',Sceptres:'权杖',Talismans:'护符'}
const group_title=key=>[labels[key]||labels[key.replace(/(_(?:dex|str|int))+$/,'')],key.replaceAll('_',' ')].filter(Boolean).join(' · ')
const scene_of=key=>key.startsWith('Waystones_')?'map':key.endsWith('_Tablet')?'tablet':key.endsWith('_Relic')?'relic':'gear'
const statuses={keep:'高档留意',strategy:'策略有用',danger:'风险排查',low:'当前低优先',neutral:'条件待核'}
const range_pattern=/\((-?\d+(?:\.\d+)?)\s*[—–-]\s*(-?\d+(?:\.\d+)?)\)|-?\d+(?:\.\d+)?/g
const line_of=(row,lang)=>lang==='cn'?row.cn?.[0]:row.lines[0]
const signature=text=>text.replace(range_pattern,'#').toLowerCase().replace(/\s+/g,' ')
const escape_re=value=>value.replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')
const esc=value=>String(value??'').replace(/[<>"'&]/g,key=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[key]))
const strip=text=>text.toLowerCase().replace(/\s+/g,'')
const first_line=text=>text.split(' · ')[0]
const score_for={keep:85,strategy:70,danger:90,low:10,neutral:35}
export function rank_affix(row,goal,profile={}){
 const scene=scene_of(row.group),text=row.lines[0],primary=first_line(text),stats=profile.baseline||{}
 const mark=(status,reason,bonus=0)=>({status,reason,score:score_for[status]+bonus})
 const neutral=()=>mark('neutral','依赖其他词缀或机制，需结合完整物品判断')
 const low=reason=>mark('low',reason||'与当前策略关联较弱，切换目标后重新判断')
 const hit=reason=>mark('strategy',reason)
 if(scene==='map'){
  const recovery=/less Recovery|Flask Charges|Mana Siphon|Cooldown Recovery|regenerat/i.test(primary)
  const threat=/maximum Player Resist|Penetrates|no damage|as Extra|additional Projectiles|Marked for Death|Critical Hit Chance|Poison|Bleeding|Break Armour|Shocked Ground|less Movement/i.test(primary)
  if(goal==='risk'&&(recovery||threat)){
   const element=primary.match(/as Extra (Fire|Cold|Lightning|Chaos)/i)?.[1]
   const res=stats[element+'Resist']
   return mark('danger',recovery?'压低回复或资源循环，持续作战前核对':Number.isFinite(res)?'额外元素或混沌伤害，报告中对应抗性 '+res+'%':'会削弱输出窗口或增加承伤，开图前复核',res<75?12:0)
  }
  if(goal==='recovery'&&recovery)return mark('danger','检查药剂、回复与技能循环')
  if(goal==='attack'&&/Critical Hits|Armour|less Movement|no damage|Ailment Threshold/i.test(primary))return mark('danger','影响攻击、暴击或异常状态收益')
  if(goal==='abyss'&&/abyss/i.test(primary))return hit('深渊相关，留意额外怪物与伴随风险')
  if(goal==='density'&&/pack size|increased (?:Rare |Magic )?Monsters|additional (?:Rare |Magic )?Monsters/i.test(primary))return hit('增加怪物密度，需能稳定清场')
  return threat||recovery?mark('neutral','含风险，未命中所选目标也需要复核'):low()
 }
 if(scene==='tablet'){
  const special={Breach:/breach|wombgift|hiveblood|vruun/i,Expedition:/expedition|logbook|runic|verisium|remnant|artifact/i,Delirium:/delirium|simulacrum|splinter|distilled/i,Ritual:/ritual|omen|tribute|favour/i,Temple:/vaal|temple|beacon/i,Abyss:/abyss|abysses|desecrat/i,Overseer:/map boss/i,Irradiated:/irradiat|pack size|rarity of items/i}
  if(/additional random Modifiers|Unique Monsters have|increased Effectiveness|increased Deliriousness/i.test(primary))return mark('danger','怪物或地图强度上升，先确认清图能力')
  if(goal==='special'&&special[row.group.split('_')[0]]?.test(primary))return hit('与本碑牌玩法直接相关，优先按目标产出挑选')
  if(goal==='density'&&/pack size|(?:Rare|Magic) Monsters/i.test(primary))return hit('增加怪群或稀有怪，适合高效清图')
  if(goal==='boss'&&/dropped by Map Bosses/i.test(primary))return hit('首领掉落加成，适合速刷首领')
  if(goal==='loot'&&/Rarity of Items|Quantity of Items/i.test(primary))return hit('直接影响掉落数量或稀有度')
  if(goal==='essence'&&/essence|strongbox/i.test(primary))return hit('补充精华或保险箱遭遇')
  return low()
 }
 if(scene==='relic'){
  const rule={honour:/honour|maximum life|resolve/i,merchant:/merchant|sacred water|fountain/i,boss:/boss|damage/i,speed:/movement speed|room|trap/i}
  return rule[goal]?.test(primary)?hit('用于'+strategies.relic.goals[goal]+'，按试炼阶段搭配'):low()
 }
 const skill_tags=profile.skill_tags||''
 const target=goal==='auto'?(/Minion/i.test(skill_tags)?'minion':/Attack/i.test(skill_tags)?'attack':/Spell/i.test(skill_tags)?'spell':'general'):goal
 const requires=(tag,reason)=>{
  const present=skill_tags.toLowerCase().split(/[^a-z]+/).includes(tag.toLowerCase())
  if(goal==='auto'&&skill_tags&&!present)return low('主技能不含 '+tag+' 标签，先核对辅助技能能否触发。'+reason)
  return goal==='auto'&&present?mark('strategy','主技能匹配 '+tag+' 标签。'+reason,28):mark('neutral',reason)
 }
 if(/Enemies in your Storms have .*Elemental Resistances/i.test(primary))return requires('Storm','只降低风暴内敌人的元素抗性，需有元素伤害。')
 if(/\b(?:Enemies|Enemy|Minions)\b.*\bResistances?\b/i.test(primary))return mark('neutral','作用于敌人或召唤物，不能补角色自身抗性。')
 if(row.pool==='bloodmark'){
  if(/while in Storm Skills/i.test(primary))return requires('Storm','需站在自己施放的风暴中。')
  if(/Strikes deal Splash/i.test(primary))return requires('Strike','强化打击清群，单体收益另行核对。')
  if(/\bSlam\b/i.test(primary))return requires('Slam','需要猛击，触发消耗也要能维持。')
  if(/Warcr(?:y|ies)/i.test(primary))return requires('Warcry','仅对战吼循环有用。')
  if(/Wind Skill Gems/i.test(primary))return requires('Wind','仅提高风系技能等级。')
  if(/with Chaos Skills/i.test(primary))return requires('Chaos','需要混沌技能击中。')
  if(/Physical Spell Hits/i.test(primary))return requires('Spell','需要物理法术击中。')
  if(/Break .*Armour on Heavy Stunning/i.test(primary))return requires('Physical','需要稳定重晕，破甲收益取决于物理伤害占比。')
  if(/Reservation Efficiency/i.test(primary))return stats.SpiritUnreserved===0?mark('strategy','精魂余量为零，核对增加效率能否多开一项预留。',26):hit('预留效率只有跨过技能需求门槛才有实际收益。')
  if(/Cannot be Frozen|Immune to Chill|Corrupted Blood cannot be inflicted|reduced Armour Break taken/i.test(primary))return mark('keep','防御机制，检查护符和天赋是否已有相同保护。',target==='defence'?24:0)
  if(/grant.*Skill:|Trigger |when (?:you|your)|on Hit|Repeatable|while |can be Consumed/i.test(primary))return mark('neutral','条件血印，先核对触发方式、技能循环和覆盖率。')
 }
 const resist=text.match(/to (Fire|Cold|Lightning|Chaos) Resistance/i)
 const attr=text.match(/to (Strength|Intelligence|Dexterity)$/i)
 if(attr){
  const key=attr[1].slice(0,3)
  const margin=stats[key]-stats['Req'+key]
  if(margin<15)return mark('strategy','报告中'+({Str:'力量',Dex:'敏捷',Int:'智慧'})[key]+'余量 '+margin+' 点，换装时优先保留',35)
 }
 if(resist&&stats[resist[1]+'Resist']<75)return mark('strategy','报告抗性 '+stats[resist[1]+'Resist']+'%，优先补足防御',Math.min(50,30+(75-stats[resist[1]+'Resist'])/2))
 if(/to Spirit/i.test(text))return mark('keep',stats.SpiritUnreserved===0?'精魂余量为零，换装前复核预留':'为额外光环与持续技能提供预留空间',20)
 if(/Rarity of Items/i.test(text))return target==='loot'?mark('strategy','刷宝目标，先满足生存和清图效率',45):low('适合刷宝，无法直接提高输出或抗性')
 if(/movement speed/i.test(text))return mark('keep','跑图与练级都能受益，优先留意高移速',20)
 if(/level of all/i.test(primary)){
  const type=primary.match(/all (\w+) Skill(?:s| Gems)/i)?.[1]
  if(goal==='auto'&&skill_tags&&type&&!skill_tags.toLowerCase().includes(type.toLowerCase()))return low('当前主技能标签未匹配该技能类别，仍可能影响副技能')
  if((target==='attack'&&/spell|minion/i.test(primary))||(target==='spell'&&/melee|attack|minion|projectile attack/i.test(primary))||(target==='minion'&&!/minion/i.test(primary)))return low()
  return mark('keep','适用技能等级可直接提升技能基础数值，需匹配宝石标签',24)
 }
 if(/to maximum Life|to maximum Energy Shield|elemental Resistances|to Chaos Resistance/i.test(primary)||resist)
  return mark('keep','防御补强，优先看高档与其他有效词缀组合',target==='defence'?28:0)
 if(/minion/i.test(primary))return target==='minion'?mark('strategy','召唤物专用加成',38):low('只影响召唤物，普通自身攻击不直接受益')
 if(/cast speed|spell damage|to spells/i.test(primary))return target==='attack'?low('主要作用于施法，攻击技能通常不受益'):target==='spell'?mark('keep','法术输出核心候选',22):neutral()
 if(/attack speed|to attacks|accuracy rating|physical damage|adds .*damage/i.test(primary)&&!/lee[ch]+|taken|reduction/i.test(primary)){
  if(target==='spell')return low('局部武器伤害和攻击属性通常不提高法术面板')
  if(target==='attack')return mark('keep','攻击输出候选，结合武器 DPS 与伤害转化核对',15)
 }
 if(target==='levelling'&&/mana|life|strength|dexterity|intelligence/i.test(primary))return mark('strategy','用于练级资源与属性过渡',35)
 if(/Light Radius|per enemy killed|on kill/i.test(primary))return low('偏向清图或便利性，单体战中收益有限')
 if(/critical/i.test(primary))return hit('暴击流派需同步检查暴击率和暴击伤害')
 return neutral()
}

export function affix_families(rows,group,level,goal,profile){
 const grouped=new Map()
 for(const row of rows){
  if(row.kind!=='mod'||row.group!==group||!row.lines[0])continue
  const key=[row.pool,row.side,signature(row.lines[0])].join('|')
  if(!grouped.has(key))grouped.set(key,[])
  grouped.get(key).push(row)
 }
 const list=[]
 for(const [key,tiers] of grouped){
  tiers.sort((a,b)=>b.ilvl-a.ilvl)
  const eligible=tiers.filter(r=>!level||r.ilvl>0&&r.ilvl<=level)
  if(!eligible.length)continue
  const row=eligible[0]
  const rating=rank_affix(row,goal,profile)
  const levels=[...new Set(tiers.map(entry=>entry.ilvl))]
  const position=levels.indexOf(row.ilvl)+1
  if(rating.status==='keep'&&position>2)Object.assign(rating,{score:40,status:'neutral',reason:'物等限制了可出现的档位，高档需物等 '+tiers[0].ilvl})
  list.push({key,row,tiers,eligible,position,count:levels.length,...rating})
 }
 return list.sort((a,b)=>b.score-a.score||b.row.ilvl-a.row.ilvl)
}
function number_token(match){
 if(match[1]==null)return match[0]
 const lo=Number(match[1]),hi=Number(match[2])
 if(!Number.isInteger(lo)||!Number.isInteger(hi)||lo<0||hi<lo||hi-lo>100)return null
 if(hi===lo)return String(lo)
 const chunks=[]
 for(let n=lo;n<=hi;){
  const end=Math.min(hi,Math.floor(n/10)*10+9)
  chunks.push(n===end?String(n):String(n).slice(0,-1)+'['+n%10+'-'+end%10+']')
  n=end+1
 }
 return chunks.length===1?chunks[0]:'('+chunks.join('|')+')'
}
function fragments(text){
 return first_line(text).split(range_pattern_simple).flatMap(piece=>piece.match(/[\p{L}][\p{L}' -]*/gu)||[]).map(word=>word.trim().toLowerCase()).filter(word=>word.length>=2)
}
const range_pattern_simple=/\(-?\d+(?:\.\d+)?\s*[—–-]\s*-?\d+(?:\.\d+)?\)|-?\d+(?:\.\d+)?/g
export function search_token(text,strict=false){
 if(!text)return null
 const line=first_line(text).toLowerCase()
 if(strict){
  const matches=[...line.matchAll(range_pattern)]
  if(!matches.length)return null
  let token='',offset=0
  for(const match of matches){
   const part=number_token(match)
   if(!part)return null
   const prefix=line.slice(offset,match.index)
   token+=escape_re(prefix)+(match.index===0?'(^|[^0-9.])':'')+part
   offset=match.index+match[0].length
  }
  token+=escape_re(line.slice(offset))+(offset===line.length?'([^0-9.]|$)':'')
  return token.length<=48?token:null
 }
 const words=fragments(line).filter(word=>!['to','adds','more','gain','in map','in area','monsters have','map has','players have','increased','reduced','提高','增加','获得','降低','附加','减少','造成'].includes(word))
 const best=words.sort((a,b)=>b.length-a.length)[0]
 if(!best)return search_token(text,true)
 const phrase=best.length<=48?best:best.split(' ').reduce((tail,word)=>(tail+' '+word).trim().length>48?word:(tail+' '+word).trim(),'')
 return phrase.length>=2&&phrase.length<=48?escape_re(phrase):null
}
// Shorten a phrase only while it remains distinctive across the full local pool.
export function compact_token(item,all,language){
 const value=line_of(item.row,language)
 if(!value)return null
 const original=search_token(value)
 if(!original||original.length<7)return original
 const candidates=new Set()
 for(const fragment of fragments(value)){
  const words=fragment.split(' ')
  if(language==='cn'){
   for(let size=5;size<=Math.min(10,fragment.length);size++){
    for(let i=0;i+size<=fragment.length;i++)candidates.add(fragment.slice(i,i+size))
   }
  }else{
   for(let i=0;i<words.length;i++){
    const word=words[i]
    if(/^(increased|more|damage|less|additional|with|monsters|player|players|map|modifiers|found|level|chance|maximum|reduced|contains|extra|have|from|quantity|gain|area|grants|number|when|adds|skills|skill|resistance)$/.test(word))continue
    if(word.length>=6)candidates.add(word)
    if(word.length>=3&&words[i+1]?.length>=3)candidates.add(word+' '+words[i+1].slice(0,4))
    if(i>0&&words[i-1].length>=4&&word.length>=3)candidates.add(words[i-1]+' '+word.slice(0,4))
    if(word.length>=8)candidates.add(word.slice(0,7))
   }
  }
 }
 const positives=item.eligible.map(row=>line_of(row,language)?.toLowerCase()).filter(Boolean)
 const negatives=all.filter(entry=>entry.key!==item.key).flatMap(entry=>entry.eligible.map(row=>line_of(row,language)?.toLowerCase()).filter(Boolean))
 const allowed=[...candidates].filter(token=>!/^(higher|additional|stabilised|increased|dropped|monsters|maximum|effects|armour|number|enemies|physical|rarity|quantity|players|attack|damage|increas|reduced|enchant)$/.test(token)&&token.length<original.length&&positives.every(text=>text.includes(token))&&!negatives.some(text=>text.includes(token)))
 return allowed.sort((a,b)=>a.length-b.length)[0]||original
}
export function split_search(tokens){
 const groups=[]
 for(const token of new Set(tokens)){
  if(!token||token.length>48||/["\r\n]/.test(token))continue
  const slot=groups.findIndex(group=>group.length+1+token.length<=48)
  if(slot===-1)groups.push(token)
  else groups[slot]+='|'+token
 }
 return groups.map(group=>'"'+group+'"')
}
function match_line(template,line){
 const clean=strip(template)
 const ranges=[...clean.matchAll(range_pattern)]
 const parts=clean.split(range_pattern_simple)
 if(parts.join('')!==strip(line).replace(range_pattern_simple,''))return false
 const numbers=strip(line).match(/-?\d+(?:\.\d+)?/g)||[]
 if(numbers.length!==ranges.length)return false
 return ranges.every((match,index)=>{
  const left=Number(match[1]??match[0]),right=Number(match[2]??match[0])
  return Number(numbers[index])>=Math.min(left,right)&&Number(numbers[index])<=Math.max(left,right)
 })&&signature(clean)===signature(strip(line))
}
export function inspect_text(text,families){
 const lines=text.split(/\r?\n/).map(line=>line.replace(/\s*\((?:implicit|enchant|explicit|crafted|rune|fractured)\)$/i,'').trim()).filter(Boolean)
 const results=[]
 for(const family of families){
  const hits=family.eligible.filter(row=>[row.lines[0],row.cn?.[0]].some(entry=>entry&&entry.split(' · ').every(part=>lines.some(line=>match_line(part,line)))))
  if(!hits.length)continue
  const levels=[...new Set(family.tiers.map(row=>row.ilvl))]
  const rank=levels.indexOf(hits[0].ilvl)+1
  const match=direct_target(hits[0])&&lines.find(line=>[hits[0].lines[0],hits[0].cn?.[0]].some(template=>template&&match_line(template,line)))
  const roll=match?Number(match.match(/(\d+(?:\.\d+)?)\s*%/)?.[1]):null
  results.push({...family,matched:hits[0],roll,rank:hits.length===1?rank:null})
 }
 return results
}

const source_labels={normal:'普通词缀',desecrated:'亵渎',corrupted:'腐化',essence:'精华',perfect_essence:'完美精华与合金',bloodmark:'血印'}
const shop_terms={
 '移速鞋':['movement speed','移动速度'],
 '攻击练级':['physical damage,attack speed,melee skills','物理伤害,攻击速度,近战技能'],
 '法术练级':['spell damage,cast speed,spell skills','法术伤害,施法速度,法术技能'],
 '召唤练级':['minion,spirit','召唤生物,精魂'],
 '品质与插槽':['superior,sockets:','优质,插槽']
}
const resources={Currency:'通货',Essences:'精华',SoulCores:'灵魂核心',Runes:'符文',LineageSupportGems:'血脉辅助'}
const options=values=>Object.entries(values).map(([key,title])=>'<option value="'+esc(key)+'">'+esc(title)+'</option>').join('')
const format_time=stamp=>new Date(stamp).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
export function priced_items(book,league,now=Date.now()){
 const {data,fetchedAt:stamp}=book
 const age=now-Date.parse(stamp)
 if(!league||!(age>=-120000&&age<3600000)||[book,data,data?.core].some(v=>v?.league&&v.league!==league))return []
 const rate=data?.core?.primary==='divine'?1:data?.core?.rates?.divine
 if(!(rate>0))return []
 const names=new Map((data.items||[]).map(entry=>[entry.id,entry.name]))
 return (data.lines||[]).flatMap(entry=>{
  const name=entry.name||names.get(entry.id)
  const price=entry.primaryValue*rate
  return name&&Number.isFinite(price)&&price>0&&!entry.variant&&!entry.corrupted?[{name,price,volume:entry.volumePrimaryValue*rate}]:[]
 }).sort((a,b)=>b.price-a.price)
}
const html_panel='<header class="as-heading"><div><small>BRAIN　/　游戏搜索词</small><h2>这件值得留吗？</h2></div><div class="as-links"><a href="/database.html?kind=mod">查词缀</a><a href="/atlas.html#map">刷图策略</a><a href="/atlas.html#craft">做装成本</a><a href="/#filter">掉落过滤器</a></div></header>'+
 '<div class="as-tabs">'+Object.entries(strategies).map(([key,item])=>'<button data-scene="'+key+'">'+item.title+'</button>').join('')+'<button data-scene="market">仓库查贵货</button></div>'+
 '<div class="as-fields"><label>分类<select id="as-group"></select></label><label>目标<select id="as-goal"></select></label><label>词缀来源<select id="as-pool"></select></label><label>物等上限<input id="as-level" type="number" min="1" max="100" placeholder="不限"></label><label>游戏语言<select id="as-lang"><option value="us">英文</option><option value="cn">简体中文</option></select></label></div>'+
 '<div id="as-shop"><small>商店快选</small>'+Object.keys(shop_terms).map(key=>'<button data-vendor="'+key+'">'+key+'</button>').join('')+'</div>'+
 '<p id="as-context"></p><div class="av-panel" id="as-values" hidden></div><div class="as-layout"><section class="as-candidates"><div class="as-actions"><input id="as-key" type="search" aria-label="筛选词缀" placeholder="搜索效果或词缀名，支持中英文"><select id="as-filter" aria-label="按用途筛选">'+options({all:'所有用途',valued:'有当季报价',costly:'高价材料关联',...statuses})+'</select><button id="as-suggest">选入优先项</button></div><p id="as-count" role="status"></p><div id="as-rows"></div></section>'+
 '<aside class="as-output"><div class="as-actions"><h3>游戏搜索词</h3><button id="as-clear">清空</button></div><div id="as-selected"></div><label id="as-strict-label"><input type="checkbox" id="as-strict"> 只搜可选最高档数值</label>'+
 '<input id="as-extra" maxlength="240" placeholder="自定义关键词，用逗号分隔" aria-label="自定义关键词">'+
 '<div id="as-regex" aria-live="polite"></div><p id="as-feedback" role="status"></p>'+
 '<h3>物品实测</h3><textarea rows="5" maxlength="8000" id="as-item" aria-label="粘贴物品" placeholder="游戏内 Ctrl+C，粘贴在这里。仅在当前浏览器分析。"></textarea><div id="as-check"></div></aside></div>'+
 '<footer><span id="as-sync"></span> · <button id="as-refresh">刷新数据</button> · <a href="https://github.com/lifan-builds/poe2brain" target="_blank" rel="noopener noreferrer">poe2brain</a></footer>'
export function init_affix_search(panel,get_league,get_reports){
 panel.innerHTML='<div class="affix-search">'+html_panel+'</div>'
 const el=key=>panel.querySelector('#as-'+key)
 const params=new URLSearchParams(location.search)
 let rows=[],families=[],visible=[],scene='gear',selected=new Map(),initial=true,loading=false
 let market_stamp='',current_league='',market_run=0,report_key='',base_name=''
 const is_market=()=>scene==='market'
 const lang=()=>is_market()?'us':el('lang').value
 const item_label=family=>line_of(family.row,lang())||family.row.lines[0]
 const mode=()=>el('goal').value
 let server_profile=null,profile_league=''
 function load_profile(){
  const league=get_league()
  if(!league||profile_league===league)return
  profile_league=league
  server_profile=null
  fetch('/api/atlas-profile?'+new URLSearchParams({league}),{cache:'no-store',signal:AbortSignal.timeout(12000)}).then(reply=>reply.ok?reply.json():null).then(data=>{
   if(data?.league!==league||get_league()!==league||!data?.main_skill)return
   server_profile={...data,analysis_mode:'live_character',sync_check:{skill:data.main_skill}}
   if(!is_market()&&rows.length)recalculate(false)
  }).catch(()=>{})
 }
 const profile=()=>[...get_reports(),server_profile].filter(r=>r?.analysis_mode==='live_character'&&r.league===get_league()&&r.build_name?.includes('example_exile')&&
  !['items','skills','nodes'].some(id=>r.import_gaps?.[id]?.length)&&r.sync_check?.skill&&Date.now()-Date.parse(r.generated_at)<72*3600000&&Date.now()-Date.parse(r.generated_at)>=-120000)
  .sort((a,b)=>Date.parse(b.generated_at)-Date.parse(a.generated_at))[0]
 const row_url=row=>'/database.html?'+new URLSearchParams({kind:'mod',group:row.group,q:row.name,pool:row.pool,effect:row.lines[0]})
 let value_books=[],value_key='',value_seq=0,value_time=0,value_market=null,value_params={},value_wait=false
 let rare=params.get('rarity')==='Rare',plan=null,option_index=0,manual_selection=false
 if(params.get('lang')==='cn')el('lang').value='cn'
 function value_markup(info){
  if(!info)return ''
  return '<span class="av-result av-'+info.kind+'">'+(info.kind==='material'&&info.quote?.expensive?'高价材料 · ':'')+esc(info.label)+'<small>'+esc(info.detail)+'</small></span>'
 }
 function value_controls(){
  const target=el('values')
  target.hidden=is_market()||scene==='relic'
  el('filter').querySelector('[value=costly]').hidden=scene!=='gear'
  el('filter').querySelector('[value=valued]').hidden=!['gear','tablet'].includes(scene)
  if(target.hidden)return
  const stamp=value_market?.stamp
  const tab=scene==='tablet'
  const note=tab?(mode()==='special'?'当前词池没有可用组合，请检查词缀来源和物等。':'按目标筛选，切回玩法专属产出可自动推荐组合。'):scene==='map'?'附带收益与风险并列查看，怪群和稀有度不直接换算为通货。':'材料成本按当前部位与词缀匹配，高价材料指同类前 25%。同效果精华可能不同档，不能据此推算整件售价。'
  const head=scene==='map'?'地图收益':value_wait?'核对当季行情…':!stamp?'缺少有效行情，暂停估价':get_league()+' · '+format_time(stamp)+' · '+(tab?'碑牌估值':'做装材料参考')
  target.innerHTML='<div class="av-title"><strong>'+esc(head)+'</strong></div><small>'+esc(note)+'</small>'
  if(!plan?.best)return
  const choice=plan.options[option_index]||plan.best
  const quotes=[...choice.signal.items,...(choice.boost?.items||[])]
  target.innerHTML='<div class="av-title"><strong>'+esc(head)+'</strong><select id="as-rarity" aria-label="洗牌目标"><option value="Magic">魔法 · 一前一后</option><option value="Rare">稀有 · 三词缀核心</option></select></div>'+
   '<div class="tp-options">'+plan.options.map((option,i)=>'<button type="button" aria-pressed="'+(choice===option)+'" data-option="'+i+'">'+(i?'备选':'首选')+' · '+esc(option.title)+'　'+esc(option.action)+'</button>').join('')+'</div>'+
   '<div class="tp-signal">'+esc(choice.reason)+(choice.boost?'<small>附加精华遭遇 · '+esc(choice.boost.label)+'</small>':'')+'</div>'+
   '<div class="tp-entries">'+choice.entries.map(entry=>'<div><small>'+(entry.row.side==='Prefix'?'前缀':'后缀')+'</small>'+esc(entry.row.cn?.[0]||entry.row.lines[0])+'</div>').join('')+'</div>'+
   (choice.expression?'<div class="tp-copy"><code>'+esc(choice.expression)+'</code><button type="button" id="as-combo">复制组合正则</button></div><small>整组粘贴，所有词缀都要命中。下方自选搜索按任一关键词初筛。</small>':'<small>当前词池无法在 50 字符内准确区分整组，请逐条检查。</small>')+
   '<small>'+esc(choice.note+' '+plan.caution)+(rare?'。需已解锁稀有碑牌对应词缀上限。':'')+'</small>'+
   '<details><summary>行情与估值依据</summary><p>'+esc(tablet_help)+'</p>'+quotes.map(q=>'<div class="av-line"><a href="'+esc(market_href(q))+'">'+esc(q.name)+' ↗</a><span>'+Number(q.price.toPrecision(4))+' EX · '+esc(format_time(q.stamp))+'</span></div>').join('')+'</details>'
  el('rarity').value=rare?'Rare':'Magic'
  el('rarity').onchange=()=>{rare=el('rarity').value==='Rare';option_index=0;recalculate(false)}
  for(const button of target.querySelectorAll('[data-option]'))button.onclick=()=>{option_index=Number(button.dataset.option);value_controls()}
  if(el('combo'))el('combo').onclick=async event=>{
   const button=event.currentTarget
   try{await navigator.clipboard.writeText(choice.expression);button.textContent='已复制'}
   catch{button.textContent='请手动选择复制'}
  }
 }
 function update_values(){
  const group=el('group').value
  value_params={essences:scene==='gear'?essence_index(rows,group,Number(el('level').value)):null}
  plan=scene==='tablet'&&mode()==='special'?tablet_plan(families,value_market,lang(),rare,compact_token):null
  for(const entry of families){
   entry.valuation=affix_value(entry.row,value_market,value_params)
   entry.weight=entry.score+(entry.status==='strategy'?entry.valuation?.boost||0:0)
   if(!plan?.best)continue
   const pos=plan.priorities.indexOf(entry)
   const option=plan.options.find(opt=>opt.entries[0]===entry)
   if(pos>=0){
    entry.status='strategy'
    entry.weight=300-pos
    entry.reason=option?option.action+' · '+option.reason:'组合搭配 · '+plan.options.find(opt=>opt.entries.includes(entry)).title
   }else if(entry.valuation?.kind==='missing'){
    entry.status='neutral'
    entry.reason='缺少独立报价，暂不追价'
    entry.weight=10
   }
  }
  families.sort((a,b)=>b.weight-a.weight||b.score-a.score||b.row.ilvl-a.row.ilvl)
 }
 function sync_values(){
  const league=get_league(),group=el('group').value,pool=el('pool').value
  const types=valuation_groups(group,pool)
  const key=JSON.stringify([league,types])
  if(key!==value_key){
   value_key=key
   value_time=Date.now()
   const seq=++value_seq
   value_books=[]
   value_wait=!!league&&types.length>0
   if(value_wait)Promise.all(types.map(async type=>{
    try{
     const response=await fetch('/api/market?'+new URLSearchParams({league,type}),{cache:'no-store',signal:AbortSignal.timeout(14000)})
     if(response.ok)return {...await response.json(),type,requested_league:league}
    }catch{}
   })).then(books=>{
    if(seq!==value_seq||is_market()||league!==get_league())return
    value_books=books.filter(Boolean)
    value_wait=false
    recalculate(false)
   })
  }
  value_market=affix_market(affix_exchange(value_books,league),league)
  update_values()
  value_controls()
 }
 setInterval(()=>{
  if(panel.hidden||initial||is_market()||value_wait||!value_books.length&&Date.now()-value_time<300000)return
  if(Date.now()-value_time>=900000||value_books.some(book=>Date.now()-Date.parse(book.fetchedAt)>=3600000)){
   value_key=''
   recalculate(false)
  }
 },60000)
 function card(family,index){
  const {row,status,reason,position,count}=family
  const label=item_label(family)
  const checked=selected.has(family.key)
  const href=is_market()?'/?'+new URLSearchParams({market_query:row.name,market_type:el('group').value})+'#market':row_url(row)
  const info=is_market()?Number(family.price.toPrecision(4))+' D':(row.side==='Prefix'?'前缀 ':row.side==='Suffix'?'后缀 ':'')+(row.ilvl?'物等 '+row.ilvl+'+ ':'')+(count>1?'· 第 '+position+'/'+count+' 档':'')
  return '<div class="as-row"><button type="button" aria-pressed="'+checked+'" data-pick="'+index+'"><i>'+(checked?'✓':'+')+'</i><span><em class="as-'+status+'">'+esc(is_market()?'行情参考':statuses[status])+'</em><small>'+esc(info)+'</small><b>'+esc(label)+'</b><small>'+esc(reason)+'</small>'+value_markup(family.valuation)+'</span></button><div class="av-links"><a href="'+esc(href)+'">'+(is_market()?'行情':'详情')+' ↗</a>'+(family.valuation?.quote?'<a href="'+esc(market_href(family.valuation.quote))+'">查价 ↗</a>':'')+'</div></div>'
 }
 function list_rows(){
  const query=strip(el('key').value),flag=el('filter').value
  visible=families.filter(item=>(is_market()||flag==='all'||flag==='valued'&&item.valuation?.quote||flag==='costly'&&item.valuation?.kind==='material'&&item.valuation?.quote?.expensive||item.status===flag)&&(!query||item.tiers.some(r=>strip([r.name,r.zh,r.lines[0],r.cn?.[0],item.valuation?.label].join(' ')).includes(query))))
  if(flag==='costly')visible.sort((a,b)=>b.valuation.quote.price-a.valuation.quote.price)
  const top=visible.slice(0,100)
  el('rows').innerHTML=top.map(card).join('')
  el('count').textContent=visible.length+' 项'+(visible.length>100?' · 仅展示前 100 项，请缩小范围':'')+(is_market()?' · 按单件参考价排列':flag==='costly'?' · 按材料价格排列':' · 按用途优先级排列')
 }
 function suggestions(){
  selected.clear()
  const recommendations=visible.filter(entry=>el('filter').value==='costly'||is_market()||entry.status==='keep'||entry.status==='strategy'||(scene==='map'&&mode()==='risk'&&entry.status==='danger')||(scene==='map'&&['attack','recovery'].includes(mode())&&entry.status==='danger'))
  manual_selection=false
  const picks=plan?.best?plan.options.filter(option=>option===plan.best||option.action!=='不追高').map(option=>option.entries[0]).filter(entry=>visible.includes(entry)):recommendations.slice(0,4)
  for(const entry of picks)selected.set(entry.key,entry)
  list_rows()
  output()
 }
 function inspect(groups){
  const text=el('item').value.trim()
  const check=el('check')
  if(!text){check.innerHTML='';return}
  const matched=groups.flatMap((group,index)=>new RegExp(group.slice(1,-1),'im').test(text)?[index+1]:[])
  const hits=is_market()?[]:inspect_text(text,families)
  const verdict=tablet_verdict(plan,hits)
  check.innerHTML=(verdict?'<p class="tp-signal">'+esc(verdict)+'</p>':'')+'<p>'+(matched.length?'命中搜索组 '+matched.join('、'):'未命中已生成的搜索词')+'</p>'+
   hits.slice(0,12).map(hit=>{
    const weak=hit.rank>2&&hit.status==='keep'
    const actual=affix_value(hit.matched,value_market,{...value_params,roll:hit.roll})
    return '<div><em class="as-'+(weak?'neutral':hit.status)+'">'+(weak?'数值偏低':statuses[hit.status])+'</em> '+(hit.rank?'第 '+hit.rank+'/'+hit.count+' 档':'多档重叠')+'<b>'+esc(hit.roll?(line_of(hit.matched,lang())||hit.matched.lines[0]).replace(/\(\d+[—–-]\d+\)%/,hit.roll+'%'):line_of(hit.matched,lang())||hit.matched.lines[0])+'</b><small>'+esc(weak?'词缀方向有用，高档更值得留意':hit.reason)+'</small>'+value_markup(actual)+'</div>'
   }).join('')+(is_market()?'':'<p>按当前分类、来源和物等核对。合并数值、复合词缀或翻译差异可能导致漏配，未识别不等于无用。</p>')
 }
 function output(){
  const strict=el('strict').checked&&!is_market()
  const tokens=[],skipped=[]
  el('selected').innerHTML=[...selected.values()].map((item,index)=>{
   const text=line_of(item.row,lang())
   const token=is_market()?escape_re(item.row.name.toLowerCase()):strict?search_token(text,true):compact_token(item,families,lang())
   if(!token||token.length>48||/["\r\n]/.test(token))skipped.push(first_line(item_label(item)))
   else tokens.push(token)
   return '<button data-remove="'+index+'" title="从搜索移除">'+esc(first_line(item_label(item)))+' ×</button>'
  }).join('')
  for(const term of el('extra').value.split(/[,，]/).map(s=>s.trim().toLowerCase()).filter(Boolean)){
   const token=escape_re(term)
   if(token.length>48||/["\r\n]/.test(token))skipped.push(term)
   else tokens.push(token)
  }
  const groups=split_search(tokens)
  const patterns=groups.map(group=>new RegExp(group.slice(1,-1),'i'))
  const others=is_market()?[]:families.filter(f=>!selected.has(f.key)&&f.eligible.some(r=>{
   const text=line_of(r,lang())
   return text&&patterns.some(pattern=>pattern.test(text.replace(range_pattern,(_,a)=>a??_)))
  }))
  el('regex').innerHTML=groups.map((group,index)=>'<div><code>'+esc(group)+'</code><small>'+group.length+' / 50</small> <button type="button" data-copy="'+index+'">复制'+(groups.length>1?'第 '+(index+1)+' 组':'搜索词')+'</button></div>').join('')+
   (others.length?'<details><summary>样本中另命中 '+others.length+' 类词缀</summary>'+others.slice(0,8).map(f=>'<p>'+esc(first_line(item_label(f)))+'</p>').join('')+'</details>':'')+
   (skipped.length?'<p class="as-danger">缺翻译、数值不适用或超长，未生成 '+esc(skipped.join('、'))+'</p>':'')+
   '<p>'+(groups.length?'任一关键词命中即高亮。多组需逐次粘贴。'+(strict?'数值按所选档位匹配。':'按文字片段初筛，可能匹配其他词缀。'):'选择左侧词缀或输入关键词。')+'</p>'
  el('feedback').textContent=''
  el('regex').onclick=async event=>{
   const button=event.target.closest('[data-copy]')
   if(!button)return
   if(is_market()&&(current_league!==get_league()||Date.now()-Date.parse(market_stamp)>=3600000)){el('feedback').textContent='行情已过期，请刷新。';return}
   try{await navigator.clipboard.writeText(groups[Number(button.dataset.copy)]);button.textContent='已复制'}
   catch{el('feedback').textContent='请手动选择上方搜索词复制。'}
  }
  inspect(groups)
 }

 async function refresh_market(){
  const run=++market_run
  const league=get_league(),category=el('group').value
  current_league=league
  market_stamp=''
  families=[]
  selected.clear()
  list_rows()
  output()
  el('context').textContent=league?'正在核对 '+league+' 行情…':'正在获取当前赛季…'
  if(!league)return
  try{
   const response=await fetch('/api/market?'+new URLSearchParams({league,type:category}),{cache:'no-store',signal:AbortSignal.timeout(20000)})
   if(!response.ok)throw Error()
   const book=await response.json()
   if(run!==market_run||!is_market()||league!==get_league())return
   const prices=priced_items(book,league)
   if(!prices.length)throw Error()
   market_stamp=book.fetchedAt
   const threshold=Number(mode())
   families=prices.filter(q=>q.price>=threshold).map(item=>{
    const row={name:item.name,lines:[item.name]}
    return {row,key:item.name,tiers:[row],price:item.price,reason:item.volume>0?'有市场交易量记录，成交价可能不同':'缺成交量，出售前复核流动性'}
   })
   el('context').textContent=league+' · '+format_time(market_stamp)+' · poe.ninja 单件参考价，搜索使用英文物品名。'
   list_rows()
   suggestions()
  }catch{if(run===market_run&&is_market())el('context').textContent='当季报价缺失或超过一小时，未沿用旧价。请刷新重试。'}
 }
 function recalculate(reset=true){
  if(is_market()){refresh_market();return}
  const group=el('group').value,level=Number(el('level').value)
  load_profile()
  const report=profile()
  report_key=(get_league()||'')+'|'+(report?.generated_at||'')
  const skill=report?.sync_check?.skill
  const skill_tags=rows.find(row=>row.kind==='skill'&&row.name===skill)?.tags||''
  const intro=report?'example_exile · '+skill+(skill_tags?' · '+skill_tags:'')+' · '+format_time(report.generated_at)+(Date.now()-Date.parse(report.generated_at)>86400000?'（报告超过一天）':''):'无同赛季可用报告，使用通用规则'
  const context=scene==='gear'?intro+' · 高档按同类词缀的物等要求排序，不能单独确定售价。':scene==='map'?intro+' · 高亮仅供排查，未命中也可能有风险。':'基于词缀效果和所选目标，实际收益取决于路线与投入。'
  el('context').textContent=(base_name?base_name+' · ':'')+context
  families=el('level').validity.valid?affix_families(rows,group,level,mode(),{baseline:report?.baseline,skill_tags}).filter(entry=>entry.row.pool===el('pool').value):[]
  if(!el('level').validity.valid)el('context').textContent='请输入 1 至 100 的整数物等，或留空。'
  if(reset)option_index=0
  sync_values()
  selected=new Map(families.filter(item=>selected.has(item.key)).map(item=>[item.key,item]))
  list_rows()
  if(reset||plan?.best&&!manual_selection)suggestions()
  else output()
 }
 function set_pool(pool){
  const found=[...new Set(rows.filter(r=>r.kind==='mod'&&r.group===el('group').value).map(r=>r.pool))]
  el('pool').innerHTML=options(Object.fromEntries(found.map(key=>[key,source_labels[key]||key])))
  el('pool').value=found.includes(pool)?pool:found.includes('normal')?'normal':found[0]
 }
 function set_scene(next,group,pool){
  scene=next
  if(is_market()){value_key='';value_seq++;el('values').hidden=true}
  base_name=''
  ++market_run
  selected.clear()
  el('key').value=el('extra').value=el('item').value=''
  el('filter').value='all'
  el('strict').checked=false
  el('level').value=''
  for(const button of panel.querySelectorAll('[data-scene]'))button.setAttribute('aria-pressed',String(button.dataset.scene===scene))
  for(const id of ['lang','level','pool','strict'])el(id).parentNode.hidden=is_market()
  el('filter').hidden=is_market()
  el('shop').hidden=scene!=='gear'
  el('key').placeholder=is_market()?'筛选英文物品名称':'搜索效果或词缀名，支持中英文'
  const groups=[...new Set(rows.filter(r=>r.kind==='mod'&&scene_of(r.group)===scene).map(r=>r.group))].sort()
  el('group').innerHTML=options(is_market()?resources:Object.fromEntries(groups.map(key=>[key,group_title(key)])))
  el('goal').innerHTML=options(is_market()?{'0':'价格从高到低','0.01':'至少 0.01 D','0.1':'至少 0.1 D','1.0':'至少 1 D'}:strategies[scene].goals)
  if(!is_market()){
   el('group').value=groups.includes(group)?group:groups.includes(strategies[scene].default_group)?strategies[scene].default_group:groups[0]
   set_pool(pool)
   if(initial&&group&&groups.includes(group)){
    const level=params.get('ilvl')
    if(level&&/^\d{1,3}$/.test(level))el('level').value=level
    base_name=params.get('base')||''
   }
  }
  recalculate()
  if(initial&&params.get('effect')){
   const item=families.find(entry=>entry.eligible.some(row=>row.lines[0]===params.get('effect')))
   selected.clear()
   if(item){selected.set(item.key,item);manual_selection=true}
   if(item)families=[item,...families.filter(entry=>entry!==item)]
   list_rows()
   output()
   if(!item)el('feedback').textContent='该词缀未匹配当前物等或数据库版本，请重新选择。'
   else if(item.row.lines[0]!==params.get('effect'))el('feedback').textContent='已带入同类词缀，展示所选物等下最高档。'
  }
 }
 async function load(){
  if(loading)return
  loading=true
  el('sync').textContent='正在读取并校验数据库…'
  try{
   const db=await read_database()
   rows=db.rows
   const {manifest}=db
   const count=rows.filter(r=>r.kind==='mod').length
   el('sync').textContent='PoE2DB '+(manifest.release||'')+' · '+count.toLocaleString()+' 条词缀 · 最早采集 '+format_time(manifest.oldest)+(manifest.missing?.length||Date.now()-manifest.oldest>36*3600000?' · 快照待复核':'')
   if(initial){
    const group=params.get('group')||''
    set_scene(scene_of(group),group,params.get('pool'))
    initial=false
   }else if(is_market())refresh_market()
   else{set_pool(el('pool').value);recalculate(false)}
  }catch{el('sync').textContent='数据库暂时不可用，请重试。';if(initial)el('context').textContent='可先手动输入搜索关键词。'}
  finally{loading=false}
 }
 panel.addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(!button)return
  const {scene:next,pick,remove,vendor}=button.dataset
  if(vendor){selected.clear();el('strict').checked=false;el('extra').value=shop_terms[vendor][lang()==='cn'?1:0];list_rows();output();return}
  if(next){set_scene(next);return}
  if(button===el('clear')||remove!=null||pick!=null)manual_selection=true
  if(button===el('refresh')){value_key='';profile_league='';if(is_market())refresh_market();else load();return}
  if(button===el('suggest')){suggestions();return}
  if(button===el('clear')){selected.clear();el('extra').value=''}
  else if(remove!=null)selected.delete([...selected.keys()][Number(remove)])
  else if(pick!=null){
   const item=visible[Number(pick)]
   if(selected.has(item.key))selected.delete(item.key)
   else if(selected.size<20)selected.set(item.key,item)
   else{el('feedback').textContent='一次最多选择 20 项，请先移除一项。';return}
  }else return
  list_rows()
  output()
 })
 el('group').onchange=()=>{base_name='';if(!is_market())set_pool();recalculate()}
 el('goal').onchange=el('pool').onchange=el('level').oninput=()=>recalculate()
 el('key').oninput=el('filter').onchange=list_rows
 el('lang').onchange=()=>{
  const preset=Object.values(shop_terms).find(pair=>pair.includes(el('extra').value))
  if(preset)el('extra').value=preset[lang()==='cn'?1:0]
  if(scene==='tablet'){recalculate(false);return}
  list_rows();output()
 }
 el('strict').onchange=el('extra').oninput=output
 el('item').oninput=()=>{
  const text=el('item').value
  if(!is_market()&&text){
   const lines=text.split(/\r?\n/).map(line=>line.trim())
   const base=scene==='gear'&&rows.find(row=>row.kind==='base'&&(lines.includes(row.name)||row.zh&&lines.includes(row.zh))&&[...el('group').options].some(opt=>opt.value===row.group))
   const level=text.match(/(?:Item Level|物品等级|物品等級)\s*[:：]\s*(\d{1,3})/i)?.[1]
   if(base&&base.group!==el('group').value){el('group').value=base.group;set_pool();base_name=base.zh||base.name}
   if(level)el('level').value=level
   if(level||base){recalculate(false);return}
  }
  output()
 }
 function sync_context(){
  if(initial&&!panel.hidden&&!loading){load();return}
  if(initial)return
  if(is_market()){if(get_league()!==current_league)refresh_market();return}
  if(!panel.hidden&&(Date.now()-value_time>900000||value_books.some(book=>Date.now()-Date.parse(book.fetchedAt)>=3600000))){value_key='';recalculate(false);return}
  if(report_key!==(get_league()||'')+'|'+(profile()?.generated_at||''))recalculate(false)
 }
 window.addEventListener('pob-reports-updated',sync_context)
 document.getElementById('league').addEventListener('change',sync_context)
 new MutationObserver(sync_context).observe(document.getElementById('league'),{childList:true})
 new MutationObserver(sync_context).observe(panel,{attributes:true,attributeFilter:['hidden']})
 if(!panel.hidden)load()
}
