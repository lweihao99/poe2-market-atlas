const escape_html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const number=(value,digits=2)=>Number.isFinite(value)?value.toLocaleString('zh-CN',{maximumFractionDigits:digits}):'—'
const percent=value=>(value>0?'+':'')+number(value)+'%'
const slots={'Weapon 1':'主手','Weapon 2':'副手','Body Armour':'胸甲',Helmet:'头盔',Boots:'鞋子',Gloves:'手套','Ring 1':'戒指一','Ring 2':'戒指二',Belt:'腰带',Amulet:'项链'}
const group=(label,content,open=false)=>'<details class="decision-group"'+(open?' open':'')+'><summary>'+escape_html(label)+'</summary>'+content+'</details>'
const row_html=(title,body,aside)=>'<div class="decision-line"><div><b>'+escape_html(title)+'</b><p>'+escape_html(body)+'</p></div><strong>'+escape_html(aside)+'</strong></div>'
const gain_text=row=>'DPS '+percent(row.damage)+'　EHP '+percent(row.defence)
export function action_text(row){
 if(row.kind==='support'||row.kind==='swap')return row.before+' → '+row.after
 const level=row.name+' Lv.'+row.before+' → '+row.after
 if(row.kind==='level')return level
 const gear=(slots[row.slot]||row.slot)+' '+row.base
 const socket=row.count?'开 '+row.count+' 孔装 '+row.count+' 枚高阶铁符文':''
 const quality=row.kind==='quality'||row.inputs.some(input=>input.name.includes('Whetstone'))?'品质升至 20%':''
 return gear+' · '+[socket,quality,row.kind==='bundle'?level:''].filter(Boolean).join(' + ')
}
function paid_line(row,decision){
 const changes=[]
 if(Number.isFinite(row.life)&&row.life!==decision.life)changes.push('每次生命 '+number(decision.life)+' → '+number(row.life))
 if(Number.isFinite(row.mana)&&row.mana!==decision.mana)changes.push('每次魔力 '+number(decision.mana)+' → '+number(row.mana))
 if(row.life_sec!==decision.life_sec)changes.push('每秒生命消耗 '+number(decision.life_sec)+' → '+number(row.life_sec))
 const extra=[...changes,...row.notes]
 const cost=row.cost?number(row.cost,5)+' div':'暂无报价'
 const inputs=row.inputs.map(item=>item.name+' × '+number(item.count)+'（单价 '+number(item.unit,6)+' div）').join('　')
 return '<details class="decision-detail"><summary>'+row_html(action_text(row),gain_text(row)+' · '+number(row.dps)+' DPS',cost)+'</summary><p>'+escape_html(inputs)+'</p>'+
 (extra.length?'<p class="decision-warn">'+escape_html(extra.join(' · '))+'</p>':'<p>每 div 均衡收益 '+number(row.score)+' 分</p>')+'</details>'
}
export function render_directions(report){
 const check=report?.sync_check
 if(report?.import_gaps||!check?.consistent||!check.tree_verified||report.decisions?.blocked)return ''
 const rotation=report.boss_rotation
 const current=rotation?.current?.normal
 const best=rotation?.best
 const skill=check.skill
 const rows=(report.growth_plan?.rolls||[]).filter(row=>row.checks_passed&&row.damage_gain>=0&&row.defence_gain>=0)
 const strongest=key=>rows.filter(row=>row[key]>0).sort((a,b)=>b[key]-a[key])[0]
 const attack=strongest('damage_gain'),defence=strongest('defence_gain')
 const sustain=current&&(current.life_net<0||current.mana_net<0||current.blocked)
 const tips=[]
 const terms=new Set()
 const add_term=value=>terms.add(value.replace(/\d+(?:\.\d+)?/g,'#'))
 if(sustain){
  const label=current.life_net<0||current.blocked==='Life'?'生命':'魔力'
  const margin=label==='生命'?current.life_net:current.mana_net
  const simplest=sustain_options(rotation).options[0]?.row??best
  const solution=simplest?.stable&&simplest.choice?boss_change(simplest.choice):'先降低每次技能消耗，再测试回复能否覆盖持续消耗'
  tips.push(row_html('先解决'+label+'续航',solution,'当前 '+signed_value(margin)+' / 秒'))
 }
 for(const row of new Set(sustain?[defence,attack]:[attack,defence])){
  if(!row)continue
  add_term(row.after)
  const damage=row===attack
  tips.push(row_html((damage?'提高输出':'补足防御')+' · '+(slots[row.slot]||row.slot),row.before+' → '+row.after,
    (damage?'DPS ':'有效生命 ')+percent(damage?row.damage_gain:row.defence_gain)))
 }
 const sword=skill==='Eviscerate'&&current&&Object.entries(report.equipped||{}).some(([key,row])=>key.startsWith('Weapon')&&/sword|blade/i.test(row.base))
 if(sword&&!report.passive_trials){
  add_term('+# to Level of all Melee Skills')
  const offense=['#% increased Damage with Swords','#% increased Global Physical Damage','#% increased Melee Damage']
  const recovery=['#% increased Life Regeneration rate','#% increased amount of Life Leeched']
  for(const term of (sustain&&current.life_net<0?[...recovery,...offense]:[...offense,...recovery]))add_term(term)
  tips.push(row_html('珠宝 · Ruby 红玉',sustain&&current.life_net<0?'先找生命再生率或生命偷取量，再搭配剑伤、全局物理或近战伤害。偷取需要持续命中。':'先找剑伤、全局物理或近战伤害，留一个后缀补回复。','待换装验证'))
 }
 if(!tips.length)return ''
 const content=[...terms].map(term=>'<button type="button" data-copy-affix="'+escape_html(term)+'">'+escape_html(term)+'</button>').join('')
 const link='/atlas.html?league='+encodeURIComponent(report.league||'')+'#craft'
 return '<section class="decision-panel direction-panel"><h3>下一步找什么 · '+escape_html(skill)+'</h3>'+tips.join('')+
 '<p>装备数字是单条词缀提高约一成的 PoB2 对照，用来判断方向。实际档位、珠宝组合和价格需另查，各项提升不能相加。</p>'+
 (content?'<div class="direction-terms">'+content+'</div><small role="status">点击复制英文搜索词，先挑一条核心属性。</small>':'')+
 '<p>保住抗性、属性需求、精魂和关键技能。'+(sword?'别拆第一组回球武器。':'')+'<a href="'+escape_html(link)+'">粘贴候选装备做对比 →</a></p></section>'
}

export function render_decisions(report,now=Date.now()){
 const decision=report?.decisions
 if(!decision||report.analysis_mode!=='live_character')return ''
 if(decision.blocked||report.import_gaps)return '<div class="decision-panel">'+escape_html(decision.blocked||'导入待复核，暂停排名')+'</div>'
 const {skills,counts,swaps,paths,protected:protected_nodes}=decision
 const dated=row=>row.inputs.length&&row.inputs.every(input=>{
  const age=now-Date.parse(input.at)
  return age>=-90000&&age<3600000
 })
 const current_rows=decision.paid.filter(dated)
 const historic=decision.paid.filter(row=>!dated(row))
 const paid=current_rows.length?current_rows:historic
 const review=[...decision.review,...(current_rows.length?historic.map(row=>({...row,notes:[...row.notes,'行情过期']})):[])]
 const shown_skills=skills.filter(row=>!report.boss_rotation||row.before!=='Heightened Charges')
 const all_rows=paid.length?paid:[...skills,...review]
 const times=all_rows.flatMap(row=>row.inputs).map(item=>Date.parse(item.at)).filter(Number.isFinite)
 const oldest=times.length?Math.min(...times):null
 const expired=paid.length?!current_rows.length:!decision.repriced
 const top=paid[0]
 const active=top&&!expired
 const line=row=>paid_line(row,decision)
 const status=oldest===null?'暂无有效行情':(expired?'历史行情 · ':'行情采集 · ')+new Date(oldest).toLocaleString('zh-CN')
 const heading=active?(decision.caution?'只比价 · 暂缓购买':'优先升级'):expired?'请重新同步获取最新价格':'本次没有符合条件的付费升级'
 const hero=top?'<div class="decision-hero"><div><small>'+escape_html(expired?'历史试算':heading)+'</small><h3>'+escape_html(action_text(top))+'</h3><p>'+
 escape_html(top.inputs.map(item=>item.name+' × '+item.count).join('　'))+'</p></div><div><strong>'+percent(top.damage)+' DPS</strong><p>'+number(top.cost,5)+' div · EHP '+percent(top.defence)+'</p></div></div>':''
 const rolls=(report.growth_plan?.rolls||[]).filter(row=>row.checks_passed&&row.balanced_gain>0)
 const candidates=[...new Set([rolls.find(row=>row.damage_gain>0),rolls.find(row=>row.defence_gain>0),...rolls])].filter(Boolean).slice(0,5)
 const affixes=candidates.map(row=>row_html(slots[row.slot]||row.slot,row.before+' → '+row.after,gain_text({damage:row.damage_gain,defence:row.defence_gain}))).join('')
 const passives=paths.map(row=>row_html(row.points+' 点 · '+row.name,row.nodes.join(' → '),gain_text(row))).join('')+
 swaps.map(row=>row_html('等点替换 · '+action_text(row),'移除 '+row.old_stats.join(' / ')+'，获得 '+row.new_stats.join(' / '),gain_text(row))).join('')
 const block_note=protected_nodes.length?'<p>保留机制节点 · '+escape_html(protected_nodes.join('、'))+'。怒火上限、吸取、移动等损失可能无法从面板看出。</p>':''
 return '<section class="decision-panel" aria-label="升级优先级"><div class="live-head"><strong>升级优先级</strong><small>PoB 2 · '+escape_html(report.league)+' · 预算 '+number(report.budget_divine)+' div</small></div>'+
 (decision.caution?'<p class="decision-warn">'+escape_html(decision.caution)+'</p>':'')+
 (!active?'<p class="decision-warn">'+heading+'</p>':'')+hero+
 '<p>poe.ninja · '+(decision.repriced?'已重估耗材 · ':'')+escape_html(status)+' · 点击方案查看材料单价与消耗</p>'+
 (decision.errors.length?'<p class="decision-warn">'+escape_html(decision.errors.join('，'))+'</p>':'')+
 (paid.length?group((expired?'历史':'预算内')+'方案排行 · '+paid.length,paid.map(line).join(''),true):'')+
 (report.passive_trials?'':group('天赋 · '+number(report.growth_plan.simulated_paths)+' 条加点路线 / '+number(counts.swap)+' 次等点试算','<p>有空余点再加，等点替换另需洗点。各行独立比较。</p>'+passives+block_note+(!passives?'<p>暂无通过检查的路线。</p>':''),true))+
 group((report.boss_rotation?'单技能面板 · 不含回球循环 · ':'主技能与辅助 · ')+number(counts.support)+' 组替换试算','<p>保留血脉辅助。更换普通辅助需复核原先的蓄力、触发和异常状态。下方按模拟增幅展示可测试方案，费用按对应阶级未切割辅助宝石估算。</p>'+shown_skills.map(line).join('')+(shown_skills.length?'':'<p>涉及消耗狂怒球的替换已移至上方首领循环。</p>'))+
 (review.length?group('暂缓购买 · '+review.length+' 项','<p>'+escape_html([...new Set(review.flatMap(row=>row.notes))].join(' · '))+'</p>'+review.map(line).join('')):'')+
 (affixes?group('装备词缀 · '+number(report.growth_plan.rolls.length)+' 次试算','<p>单条词缀提高约 10% 的敏感性测试。未确认可达上限和对应装备价格。</p>'+affixes):'')+
 group('计算依据与范围','<p>组合 DPS 和 EHP 增幅各占一半，除以材料总价。默认按每 div 均衡收益排序，输出或生存模式在预算内优先对应增幅。排除降抗、明显防御损失、超预算、低成交量、缺价和消耗增加的方案。每项都与原配置比较，组合方案单独重算，不能相加。</p><p>仅统计耗材的市场参考成本。品质按每份提高 1% 预算，实际用量以游戏为准。打孔前请确认物品可用和孔位上限。刷新行情只更新耗材价格，角色变化后请重新模拟。当前技能每次生命消耗 '+number(decision.life)+'，每秒约 '+number(decision.life_sec)+'。不代表持续攻坚表现。</p><p>不适配 '+number(decision.incompatible)+' 项 · 计算失败 '+number(decision.failed)+' 项</p>')+'</section>'
}

export function boss_change(choice){
 return [choice.engage?'Engage · Lifetap → '+choice.engage:'',choice.add?'Eviscerate · '+choice.remove+' → '+choice.add:''].filter(Boolean).join('　')||'保留当前辅助'
}
const signed_value=value=>(value>0?'+':'')+number(value,1)
function boss_scene(left,right){
 const margin=row=>row.blocked?number(row.stop)+' 秒耗尽'+(row.blocked==='Life'?'生命':'魔力'):'最低生命 '+number(row.low)+' · 最低魔力 '+number(row.mana_low)
 const score=(title,row)=>'<article><small>'+title+'</small><strong>'+number(row.dps)+' DPS</strong><p>'+margin(row)+'</p><p>生命余量 '+signed_value(row.life_net)+'/秒 · 魔力 '+signed_value(row.mana_net)+'/秒</p></article>'
 return '<div class="rotation-pair">'+score('当前搭配',left)+score('推荐搭配',right)+'</div>'
}
export function render_boss(report){
 const data=report?.boss_rotation
 if(!data||report.analysis_mode!=='live_character')return ''
 if(data.blocked||report.import_gaps)return '<p class="decision-warn">'+escape_html(data.blocked||'导入待核对，暂停攻坚建议。')+'</p>'
 const {current,best,rows,paths}=data
 const header='<section class="decision-panel rotation" aria-label="首领循环"><div class="live-head"><strong>首领循环</strong><small>PoB 2 · 82 级巅峰首领 · 无小怪 · 模型估算</small></div>'
 const table=[...rows].sort((a,b)=>Number(b.stable)-Number(a.stable)||b.normal.dps-a.normal.dps).map(row=>
  row_html(boss_change(row.choice),'30 秒最低生命 '+number(row.normal.low)+' · 最低魔力 '+number(row.normal.mana_low)+' · '+
    (row.choice.remove==='Heightened Charges'?'未计双倍收益，保留原辅助':row.stable?'通过续航检查':'未通过续航检查'),number(row.normal.dps)+' DPS')).join('')
 const ranking=group('查看 '+number(rows.length)+' 组搭配 · '+number(data.attempts)+' 组尝试',table)
 if(!best)return header+'<p>本轮没有搭配通过续航和机制检查。先检查回球、技能消耗与偷取。</p>'+ranking+'</section>'
 const scenes=[['normal','常规 30 秒','每轮尝试 2 次 Engage，切换和走位共 1 秒'],['fast','顺畅','每轮 1 次 Engage，切换和走位共 1 秒'],['slow','回球偏慢','每轮 3 次 Engage，切换和走位共 2 秒'],['long','持续 90 秒','每轮 2 次 Engage，切换和走位共 1 秒']]
 const switches=scenes.map(([id,label],i)=>'<input type="radio" name="boss_scene" aria-label="'+label+'" id="boss_'+id+'"'+(i===0?' checked':'')+'><label for="boss_'+id+'">'+label+'</label>').join('')
 const panels=scenes.map(([id,label,hint])=>'<div class="rotation-case case-'+id+'"><p>'+hint+' · 每轮 3 球</p>'+boss_scene(current[id],best[id])+'</div>').join('')
 const delta=100*(best.normal.dps-current.normal.dps)/Math.max(1,current.normal.dps)
 const changes=best.choice
 const retained=data.supports?.[1]?.filter(name=>name!==changes.remove)||[]
 const steady=rows.filter(row=>row.stable&&row.choice.add==='Life Leech III').sort((a,b)=>b.slow.low-a.slow.low)[0]
 const fallback=steady&&steady.id!==best.id?row_html('侧重生命恢复 · '+boss_change(steady.choice),'30 秒最低生命 '+number(steady.normal.low)+' · 慢速最低生命 '+number(steady.slow.low),number(steady.normal.dps)+' DPS'):''
 const recommendations=changes.engage?row_html('第 1 组 · Engage','Lifetap → '+changes.engage,'每次 '+number(current.costs[0][0])+' 生命 → '+number(best.costs[0][1])+' 魔力'):''
 const attack=changes.add?row_html('第 2 组 · Eviscerate',changes.remove+' → '+changes.add,'每次 '+number(best.costs[1][0])+' 生命'):''
 const path_text=paths.map(path=>row_html(number(path.points)+' 点 · '+path.name,path.nodes.join(' → '),number(path.dps)+' DPS · EHP '+percent(path.gain))).join('')
 const buffs='零怒火 '+number(data.cold.dps)+' → 满怒火 '+number(data.full.dps)+' DPS。'+(data.high?'若每四轮有一轮消耗收益翻倍，估算 '+number(data.high.dps)+' DPS，仅作敏感性测试。':'')
 const no_leech=data.no_leech.blocked?'无偷取时约 '+number(data.no_leech.stop)+' 秒后'+(data.no_leech.blocked==='Mana'?'魔力':'生命')+'不足，循环中断。':'无偷取时 30 秒最低生命 '+number(data.no_leech.low)+'。'
 const why=(changes.remove==='Momentum'?'Eviscerate 的传送不计入 Momentum 的移动距离。':'')+(changes.add==='Brutality II'?'Brutality II 会降低元素伤害，已按你的两把武器重新计算。':'')
 return header+'<div class="decision-hero"><div><small>优先测试 · 30 秒</small><h3>'+number(current.normal.dps)+' → '+number(best.normal.dps)+' DPS</h3></div><strong>'+percent(delta)+'</strong></div>'+
 recommendations+attack+(!recommendations&&!attack?'<p>保留当前搭配。</p>':'')+'<p>'+why+(retained.length?'主技能保留 '+escape_html(retained.join('、'))+'。':'')+'只计算 Eviscerate 直击，不含首领对你造成的伤害。</p>'+
 '<div class="rotation-switch">'+switches+panels+'</div><p class="decision-warn">'+no_leech+'</p>'+
 '<p>第 1 组双 Greentusk 用 Engage 触发招架减益并回球，确认 3 球后用第 2 组 Eviscerate。断球时先回球，避免用 Slicing Winds 同时耗球。</p>'+
 fallback+(report.passive_trials?'':group('推荐搭配下的天赋路线 · '+number(paths.length)+' 条','<p>有剩余点数时选择其中一条，均与推荐辅助组合重新计算，EHP 变化相对未加点时。</p>'+path_text,true))+
 group('攻坚机制与计算边界','<p>Engage Lv.'+number(data.engage_level)+' 成功触发可回 3 球。两组上限 '+number(data.limits[0])+' / '+number(data.limits[1])+'。每轮假设回满 3 球，20 品质每球 4 击。完全断球时该技能无法启动。常规 30 秒打出 '+number(best.normal.strikes)+' 次打击。</p>'+
 '<p>不叠加招架全覆盖、击杀增益、战吼或药剂。原配置零怒火时单击 '+number(data.hit)+'，勾选招架减益为 '+number(data.parried_hit)+'。第 2 组能否保留该减益须实战确认。</p>'+
 '<p>怒火按每秒 '+number(data.rage_rate)+' 从 0 增至 '+number(data.rage)+'，取 PoB 2 两端插值。'+buffs+'</p>'+
 '<p>每轮按一次主技能消耗。首击按普通攻击间隔，后续按 5.8 倍速度，假设全部打中同一目标。未模拟逐击叠伤、额外击杀、转阶段和服务器延迟。实际攻坚结果会随走位及回球变化。</p>'+
 '<p>生命秒回 '+number(data.regen)+'，推荐搭配零怒火时生命偷取速率 '+number(best.leech)+'/秒。按命中刷新偷取时长，不叠加每一击的回复。余量为理论回复减消耗，含溢出，最低值已限制血池。未额外计入鲜血流失、印记和非主技能回复。没有视为可承受的首领伤害。</p>'+
 '<p>常规、慢速与 90 秒都需生命和魔力余量非负、最低生命过半。优先保留 Heightened Charges，再比较常规输出。只核对本轮候选，不自动修改装备或宝石。</p>')+
 ranking+'</section>'
}

const price_reasons=new Set(['超过预算','缺少报价','成交量偏低'])
const category_ids={Currency:/^(artificers|whetstone|scrap)$/,Runes:/^greater-iron-rune$/,UncutGems:/^uncut-(support-gem-[1-5]|skill-gem-([1-9]|1\d|20))$/}
export function material_quotes(books,league,now=Date.now()){
 const quotes=new Map(),errors=[]
 for(const [category,allowed] of Object.entries(category_ids)){
  const book=books[category],data=book?.data,core=data?.core
  const age=now-Date.parse(book?.fetchedAt)
  const rate=core?.primary==='divine'?1:core?.rates?.divine
  if(!Array.isArray(data?.lines)||!Number.isFinite(rate)||rate<=0||!Number.isFinite(age)||age< -90000||age>=3600000||
    [book,data,core].some(part=>part.league&&part.league!==league)){
   errors.push(category+' 行情不可用或已过期')
   continue
  }
  const names=new Map([...(core.items||[]),...(data.items||[])].map(item=>[item.id,item.name]))
  for(const line of data.lines){
   if(!allowed.test(line.id)||!Number.isFinite(line.primaryValue)||line.primaryValue<=0)continue
   const name=names.get(line.id)||line.name||line.id
   const value={name,unit:line.primaryValue*rate,volume:Number.isFinite(line.volumePrimaryValue)?line.volumePrimaryValue*rate:0,at:book.fetchedAt}
   for(const key of new Set([name,line.id]))quotes.set(key,quotes.has(key)?null:value)
  }
 }
 return {quotes,errors}
}
export function decision_guard(report,league,now=Date.now()){
 const age=now-Date.parse(report.generated_at)
 if(report.league!==league||report.analysis_mode!=='live_character')return '请选择本赛季的实时角色报告'
 if(report.import_gaps||report.decisions?.blocked||!report.sync_check?.consistent||!report.sync_check.tree_verified)return '角色或天赋未通过核验，请先同步'
 if(!Number.isFinite(age)||age< -90000||age>=72*3600000)return '角色报告超过 72 小时或时间异常，请重新运行 PoB2'
 if(report.baseline?.SpiritUnreserved<0)return '精魂不足，请先核对预留和技能组'
 return ''
}
function rotation_caution(report){
 const fight=report.boss_rotation?.current
 const current=fight?.normal
 if(!current)return report.boss_rotation?.blocked?'攻坚循环未通过核验，当前只比价。':''
 const deficits=[]
 if(current.life_net<0)deficits.push('净生命 '+signed_value(current.life_net)+'/秒')
 if(current.mana_net<0)deficits.push('净魔力 '+signed_value(current.mana_net)+'/秒')
 if(current.blocked)deficits.push((current.blocked==='Life'?'生命':'魔力')+'约 '+number(current.stop)+' 秒耗尽')
 if(!deficits.length&&fight.stable===false)deficits.push('部分攻坚情境无法持续')
 return deficits.length?'攻坚模拟 · '+deficits.join('，')+'。先解决续航，暂缓购买。下方仅比较材料成本和面板提升，未验证升级后的持续输出。':''
}
export function rerank_decisions(report,league,books,budget,goal='balanced',now=Date.now()){
 const blocked=decision_guard(report,league,now)
 if(blocked)return {blocked}
 if(!Number.isFinite(budget)||budget<0)return {blocked:'请输入非负预算'}
 const {quotes,errors}=material_quotes(books,league,now)
 const original=report.decisions
 function update(row){
  const notes=row.notes.filter(note=>!price_reasons.has(note))
  const inputs=row.inputs.map(item=>{
   const value=quotes.get(item.name)
   if(!value||!(Number.isFinite(item.count)&&item.count>0)){
    notes.push('缺少报价')
    return {name:item.name,count:item.count}
   }
   if(value.volume<Math.max(1,item.count*value.unit*5))notes.push('成交量偏低')
   return {...value,count:item.count}
  })
  if(!inputs.length)notes.push('缺少报价')
  const cost=notes.includes('缺少报价')?null:Number(inputs.reduce((sum,item)=>sum+item.count*item.unit,0).toFixed(8))
  if(cost>budget)notes.push('超过预算')
  if(!(row.gain>0&&Number.isFinite(row.gain)&&Number.isFinite(row.damage)&&Number.isFinite(row.defence)))notes.push('模拟结果不完整')
  if(row.kind==='support'||row.kind==='swap')notes.push('需复核技能或天赋机制')
  if(goal==='damage'&&!(row.damage>0)||goal==='defence'&&!(row.defence>0))notes.push('未提升所选目标')
  return {...row,inputs,cost,notes:[...new Set(notes)],score:cost?row.gain/cost:null}
 }
 const rows=[...original.paid,...original.review].map(update)
 const qualified=rows.filter(row=>row.cost>0&&!row.notes.length)
 const score=row=>goal==='damage'?row.damage:goal==='defence'?row.defence:row.score
 const paid=[],review=[]
 for(const row of rows){
  if(qualified.some(other=>other.cost<=row.cost&&other.damage>=row.damage&&other.defence>=row.defence&&
   (other.cost<row.cost||other.damage>row.damage||other.defence>row.defence)))row.notes.push('已有成本更低或收益更高的方案，其他面板指标不下降')
  if(row.notes.length||!row.cost)review.push(row)
  else paid.push(row)
 }
 paid.sort((a,b)=>score(b)-score(a)||b.gain-a.gain||a.cost-b.cost)
 return {...original,paid,review,skills:original.skills.map(update),errors,repriced:true,caution:rotation_caution(report)}
}

const sustain_cases=[['normal','常规 30 秒'],['slow','回球偏慢'],['long','持续 90 秒']]
function changed_supports(row){
 return Number(!!row.choice.engage)+Number(!!row.choice.add)
}
export function sustain_options(data){
 const rows=data?.rows||[]
 const valid=rows.filter(row=>row.stable===true&&row.choice&&row.choice.remove!=='Heightened Charges'&&
  (!row.choice.add||row.choice.remove)&&sustain_cases.every(([id])=>{
   const scene=row[id]
   return scene&&!scene.blocked&&Number.isFinite(scene.dps)&&scene.dps>0&&Number.isFinite(scene.life_net)&&scene.life_net>=0&&
    Number.isFinite(scene.mana_net)&&scene.mana_net>=0&&Number.isFinite(scene.low)&&scene.low>0
  }))
 const pace=(a,b)=>b.long.dps-a.long.dps||changed_supports(a)-changed_supports(b)
 const minimum=row=>Math.min(...sustain_cases.map(([id])=>row[id].low))
 const options=[]
 for(const [label,compare] of [['最少改动',(a,b)=>changed_supports(a)-changed_supports(b)||pace(a,b)],['90 秒输出',(a,b)=>pace(a,b)],['最低生命最高',(a,b)=>minimum(b)-minimum(a)||pace(a,b)]]){
  const best=valid.slice().sort(compare)[0]
  if(!best)break
  const same=options.find(option=>option.row===best)
  if(same)same.labels.push(label)
  else options.push({row:best,labels:[label]})
 }
 return {options,passed:valid.length}
}
function rotation_cost(row){
 const cost=pair=>number(pair[0])+' 生命 / '+number(pair[1])+' 魔力'
 return row.costs?.length===2?'每次 Engage '+cost(row.costs[0])+'，每次 Eviscerate '+cost(row.costs[1]):''
}
export function render_recovery(report,now=Date.now()){
 const data=report?.boss_rotation,current=data?.current
 if(!current?.long||data.blocked||report.analysis_mode!=='live_character'||report.import_gaps||!report.sync_check?.consistent||
    !report.sync_check.tree_verified||report.decisions?.blocked||!Array.isArray(data.rows))return ''
 const age=now-Date.parse(report.generated_at)
 if(!Number.isFinite(age)||age>=72*3600000||age< -90000)return ''
 const {options,passed}=sustain_options(data)
 const summary=sustain_cases.map(([id,label])=>{
  const scene=current[id]
  if(!scene)return ''
  if(scene.blocked)return label+'约 '+number(scene.stop)+' 秒中断（'+(scene.blocked==='Life'?'生命':scene.blocked==='Mana'?'魔力':scene.blocked)+'）'
  const loss=[scene.life_net<0?'生命 '+signed_value(scene.life_net)+'/秒':'',scene.mana_net<0?'魔力 '+signed_value(scene.mana_net)+'/秒':''].filter(Boolean)
  return loss.length?label+' · '+loss.join('，'):''
 }).filter(Boolean).join('　')
 const header='<section id="recovery_plan" class="decision-panel"><div class="live-head"><strong>攻坚续航 · '+(summary||!current.stable?'先稳住循环':'当前循环通过')+'</strong><small>通过 '+passed+' / '+data.rows.length+' 组 · PoB2 报告</small></div>'+
  (summary?'<p class="decision-warn">'+escape_html(summary)+'</p>':'')
 if(!passed)return header+'<p>没有通过三种场景核验的组合。先核对回球与双武器组技能消耗，再测试回复来源。</p></section>'
 const tabs=options.map(({labels},index)=>'<input type="radio" name="repair" id="repair_'+index+'"'+(!index?' checked':'')+'><label for="repair_'+index+'">'+labels.join(' · ')+'</label>').join('')
 const body=options.map(({row},index)=>{
  const change=current.long.dps>0?percent(100*(row.long.dps/current.long.dps-1)):'基线不足'
  const action=boss_change(row.choice)
  const metrics=sustain_cases.map(([id,label])=>{
   const scene=row[id]
   return '<div><small>'+label+'</small><strong>'+number(scene.dps)+' DPS</strong><span>生命 '+signed_value(scene.life_net)+'/秒</span><span>魔力 '+signed_value(scene.mana_net)+'/秒</span><span>最低生命 '+number(scene.low)+'</span></div>'
  }).join('')
  const costs=rotation_cost(row)
  const fast=row.fast
  const risk=fast&&(fast.blocked||fast.life_net<0||fast.mana_net<0)?'<p class="decision-warn">顺畅回球时消耗更快，仍有资源缺口。先测试快速循环。</p>':''
  return '<div class="repair-body repair-'+index+'">'+row_html(action,'持续 90 秒 · '+number(current.long.dps)+' → '+number(row.long.dps)+' DPS · 改动 '+changed_supports(row)+' 处',change)+
   '<div class="repair-grid">'+metrics+'</div>'+(costs?'<p>'+escape_html(costs)+'</p>':'')+risk+
   (row.id===data.best?.id&&data.no_leech?.blocked?'<p class="decision-warn">无偷取时约 '+number(data.no_leech.stop)+' 秒后'+(data.no_leech.blocked==='Mana'?'魔力':'生命')+'不足，避开禁偷取地图。</p>':'')+'</div>'
 }).join('')
 return header+'<div class="rotation-switch">'+tabs+body+'</div><p>只改列出的辅助，保留原武器组和回球机制。三种场景均需不中断、生命和魔力净值非负、最低生命至少一半。未计承受伤害，调整后请重新同步验证。</p></section>'
}
