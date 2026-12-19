const axes={clear:'刷图',boss:'攻坚',defense:'生存',level:'升级'}
const attr_names={Str:'力量',Dex:'敏捷',Int:'智慧'}
const reasons={gear:'装备不完整',class:'职业与攻略不符',tree:'天赋树版本不符',custom:'自定义参数需复核',skill:'主技能未确认',engine:'引擎无法计算',code:'分享码不可读',source:'分享页暂不可用'}
const html_text=value=>String(value??'').replace(/[<>"'&]/g,key=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[key]))
const fmt=value=>Number.isFinite(value)?Number(value.toFixed(value<0.01?5:2)).toLocaleString('zh-CN',{maximumFractionDigits:5}):'—'
const stamp=value=>new Date(value).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
const ratio=(value,goal)=>Math.max(0,Math.min(1,(value||0)/goal))
const score=value=>Math.max(0,Math.min(100,Math.round(value)))
const dps_band=value=>ratio(Math.log2(1+value/2000),6)
const primary_cost=parts=>parts.reduce((sum,row)=>sum+(row.unit||0)*row.count,0)
const num_stat=value=>Number.isFinite(value)?Math.round(value).toLocaleString('zh-CN'):'—'
const eligible_link=url=>/^https:\/\/(?:poe\.ninja\/poe2\/pob\/|pobb\.in\/)[\w-]+$/.test(url)
const source_link=url=>/^https:\/\/(?:www\.youtube\.com\/watch\?v=[\w-]+|www\.poe-vault\.com\/poe2\/[\w/-]+)$/.test(url)
export function score_trial(trial,now=Date.now()){
 const blocked=[],notes=[],conditions=[]
 if(trial.error)return {blocked:[reasons[trial.error]||'暂未模拟'],notes,conditions,scores:{},cost:null}
 const {map,boss,parts,flags}=trial
 const resistance=Math.min(boss.FireResist,boss.LightningResist,boss.ColdResist)
 const ele=Math.min(boss.FireMaximumHitTaken,boss.LightningMaximumHitTaken,boss.ColdMaximumHitTaken)
 if(!trial.selected||trial.swap)blocked.push('主技能或武器组不一致')
 if(trial.custom)blocked.push('已移除自定义加成，机制待核实')
 if(trial.assumed)conditions.push('剧情精魂 +'+trial.assumed+'（原余量 '+trial.original_spirit+'）')
 for(const [key,label] of Object.entries(attr_names)){
  if(trial.deficits?.[key])conditions.push('补 '+trial.deficits[key]+' '+label)
  if(boss[key]<boss['Req'+key])blocked.push(label+'不足')
 }
 if(!(boss.SpiritUnreserved>=0))blocked.push(Number.isFinite(boss.SpiritUnreserved)?'还差 '+fmt(-boss.SpiritUnreserved)+' 精魂':'缺少精魂数据')
 if(!(boss.ManaUnreserved>=0))blocked.push('魔力预留需复核')
 if(!(boss.CombinedDPS>0&&map.CombinedDPS>0)||flags?.Minion)blocked.push('主技能伤害未覆盖完整机制')
 if(![resistance,ele,boss.PhysicalMaximumHitTaken,boss.TotalEHP,boss.ChaosResist,map.EffectiveMovementSpeedMod,map.Speed].every(Number.isFinite))blocked.push('防御或速度数据不全')
 if(resistance<75)notes.push('最低元素抗性 '+fmt(resistance)+'%')
 if(boss.ChaosResist<30)notes.push('混沌抗性 '+fmt(boss.ChaosResist)+'%')
 const drain=boss.ManaCostPerSecond||boss.ManaCost*boss.Speed
 const gap=drain>0&&drain>boss.ManaRegen
 if(gap)notes.push('仅靠回魔不足，需核对偷取或药剂')
 if(parts.some(part=>part.thin))blocked.push('部分报价流动性偏低')
 if(!parts.length||parts.some(part=>!(part.unit>0))||trial.missing_books?.length)blocked.push('关键行情不全')
 if(parts.some(part=>!Number.isFinite(part.at)||now-part.at>2*3600000||part.at-now>120000)||now-trial.received>2*3600000)blocked.push('行情已过期')
 if(parts.some(part=>/Diamond|Timeless Jewel/.test(part.base)))notes.push('珠宝特殊词缀可能大幅溢价')
 const cost=parts.some(part=>part.unit>0)?primary_cost(parts):null
 const scores={}
 if(Number.isFinite(ele)&&Number.isFinite(resistance)&&boss.TotalEHP>0&&boss.PhysicalMaximumHitTaken>0&&Number.isFinite(boss.ChaosResist)){
  scores.defense=score(30*ratio(boss.TotalEHP,25000)+25*ratio(boss.PhysicalMaximumHitTaken,6000)+20*ratio(ele,15000)+15*ratio(resistance,75)+10*ratio(boss.ChaosResist,75))
 }
 if(!flags?.Minion&&map.CombinedDPS>0&&boss.CombinedDPS>0&&Number.isFinite(scores.defense)&&map.Speed>0&&map.EffectiveMovementSpeedMod>0){
  const reach=flags?.Area||flags?.Chaining||flags?.Projectile
  const movement=ratio(map.EffectiveMovementSpeedMod-0.8,0.8)
  scores.clear=score(30*movement+20*ratio(map.Speed,5)+20*dps_band(map.CombinedDPS)+(reach?20:5)+(flags?.Movement?10:0))
  scores.boss=score(50*dps_band(boss.CombinedDPS)+0.3*scores.defense+20*ratio(boss.CombinedDPS,map.CombinedDPS)-(gap?8:0))
  scores.level=score(0.5*scores.clear+0.4*scores.defense+10*ratio(resistance,75)-(gap?5:0))
 }
 if(Object.keys(scores).length!==4&&!blocked.length)blocked.push('缺少可比数据')
 return {scores,cost,blocked,notes,conditions}
}

export function rank_trials(guides,trials,budget,reserve,focus,now=Date.now()){
 const lookup=new Map(guides.filter(row=>row.share).map(row=>[row.share,row]))
 const seen=new Set(),rows=[]
 for(const trial of trials){
  const guide=lookup.get(trial.share)
  if(!guide||!eligible_link(trial.share)||seen.has(trial.hash||trial.share))continue
  seen.add(trial.hash||trial.share)
  const result=score_trial(trial,now)
  const {scores,cost,blocked}=result
  const fits=cost!==null&&cost+reserve<=budget&&budget>0&&reserve>=0
  const balanced=scores.clear*.3+scores.boss*.3+scores.defense*.25+scores.level*.15
  const merit=blocked.length?0:(Object.hasOwn(axes,focus)?scores[focus]*.7+balanced*.3:balanced)-12*ratio(cost,budget)
  const priority=blocked.length?2:fits?0:1
  rows.push({...result,trial,guide,priority,merit})
 }
 return rows.sort((a,b)=>a.priority-b.priority||(a.priority===1?a.cost-b.cost:b.merit-a.merit))
}

function detail_card(row,budget,reserve,first){
 const {trial,guide,blocked,conditions,notes,scores,cost,priority}=row
 const link='<a href="'+html_text(trial.share)+'" target="_blank" rel="noopener noreferrer">PoB2 分享 ↗</a>'
 if(trial.error)return '<article class="sr-row"><b>'+html_text(guide.title)+'</b><p>'+html_text(blocked[0])+' · '+link+'</p></article>'
 const title=html_text(trial.skill)+' · '+html_text(trial.ascendancy)
 const why=blocked.length?'待核实':priority===1?'超出预算':first?'优先考察':'可选方案'
 const state=priority===0?'sr-ok':''
 const amounts=Object.entries(axes).map(([key,label])=>'<span>'+label+' <b>'+ (scores[key]??'—')+'</b></span>').join('')
 const list=trial.parts.map(part=>{
  const label=html_text(part.name)+(part.count>1?' ×'+part.count:'')
  const db_link=/^[\w-]+$/.test(part.db||'')?'<a target="_blank" rel="noopener noreferrer" href="/database.html?kind=unique&amp;q='+encodeURIComponent(part.name)+'">'+label+' ↗</a>':label
  return '<li><span>'+db_link+(part.required?' · Lv.'+part.required:'')+(part.thin?' · 低流动性':'')+'</span><b>'+(part.unit?fmt(part.unit*part.count)+' D':'待报价')+'</b></li>'
 }).join('')
 const skill_link='<a href="/database.html?kind=skill&amp;q='+encodeURIComponent(trial.skill)+'">技能资料</a>'
 const original=source_link(guide.url)?'<a href="'+html_text(guide.url)+'" target="_blank" rel="noopener noreferrer">攻略原文 ↗</a>':''
 const spending=cost===null?'暂无可靠报价':fmt(cost)+' D 已知成本'+(priority===0?' · 余 '+fmt(budget-cost-reserve)+' D':priority===1?' · 还差 '+fmt(cost+reserve-budget)+' D':'')
 const quote_times=trial.parts.map(part=>part.at).filter(Number.isFinite)
 return '<article class="sr-row '+state+'"><div class="sr-title"><div><strong>'+title+'</strong> <small>Lv.'+trial.level+'</small></div><b>'+why+'</b></div>'+
 '<div class="sr-metrics">'+amounts+'</div><strong>'+spending+'</strong>'+
 (blocked.length?'<p class="sr-risk">'+html_text(blocked.join(' · '))+'</p>':'')+
 (conditions.length?'<p class="sr-risk">试算前提 · '+html_text(conditions.join('，'))+'</p>':'')+
 (notes.length?'<p>'+html_text(notes.join(' · '))+'</p>':'')+
 '<details><summary>模拟与造价明细</summary><p>PoB2 '+html_text(trial.engine)+' · '+stamp(trial.simulated)+' · 武器组 '+html_text(trial.weapon)+'</p>'+
 '<p>普通敌人 DPS '+num_stat(trial.map.CombinedDPS)+' · 巅峰首领 DPS '+num_stat(trial.boss.CombinedDPS)+' · 有效生命 '+num_stat(trial.boss.TotalEHP)+' · 物理最大承伤 '+num_stat(trial.boss.PhysicalMaximumHitTaken)+' · 剩余精魂 '+fmt(trial.boss.SpiritUnreserved)+'</p>'+
 '<p>行情最早于 '+(quote_times.length?stamp(Math.min(...quote_times)):'待获取')+' · '+(trial.db_at?'PoE2DB 资料 '+stamp(trial.db_at):'装备资料待更新')+'</p>'+
 '<ul>'+list+'</ul><p>未计价的 '+trial.other.length+' 个位置 · '+html_text(trial.other.join('、')||'无')+'。普通宝石、品质和特殊词缀溢价另计。</p>'+
 '<p>'+html_text(guide.title)+'</p></details><div class="sg-source">' +skill_link+original+link+'</div></article>'
}

export function mount_ranking(panel){
 panel.innerHTML='<header><div><h3>按预算选构筑</h3><p>PoB2 试算 · 当季行情</p></div><div class="sr-presets">'+[5,10,30,100].map(value=>'<button type="button" data-div="'+value+'">'+value+' D</button>').join('')+'</div></header>'+
 '<div class="sr-form"><label>总预算（Divine）<input type="number" step="any" min="0.01" max="1000000" value="10" data-budget></label><label>其中预留给未报价部分（D）<input type="number" step="any" min="0" value="0" data-reserve></label><label>偏好<select data-focus><option value="balanced">均衡性价比</option>'+Object.entries(axes).map(([key,label])=>'<option value="'+key+'">'+label+'优先</option>').join('')+'</select></label></div>'+
 '<div data-results aria-live="polite"></div><details><summary>评分与价格怎么算？</summary><p>每小时由在线的本机助手读取公开 PoB2 分享。相同内容与引擎复用模拟，行情重新核价。按作者选中的角色与技能组，对普通和巅峰敌人复算，敌人等级取角色等级与 82 的较小值。关闭手动条件、球和怒火，移除自定义加成，其余配置沿用作者。缺少精魂或属性时，单独标注假设。输出是技能面板估算，无法证明持续输出。</p>'+
 '<p>百分制参考分。刷图看移动、出手、范围和伤害，攻坚看首领伤害、伤害保留率、生存和回魔，生存看有效生命、最大承伤和抗性。升级估计当前阶段安全刷经验的能力，不推断从 1 级开始的体验。均衡按 30%、30%、25%、15% 加权，再按已知成本占预算比例最多扣 12 分。专项偏好占 70%，均衡占 30%。分数是启发式比较，跨技能存在差异。</p>'+
 '<p>按当前套装含副手切换、天赋珠宝、符文与血脉辅助计价。行情来自 poe.ninja，按名称和底材匹配，未区分具体数值和腐化结果。稀有装等未知成本请自行预留。单价超过两小时未刷新、缺价、低流动性或机制未通过检查的构筑不参与排序。</p></details>'
 const el=name=>panel.querySelector('[data-'+name+']')
 let guides=[],trials=[],league='',checked=0
 function render(){
  const budget=el('budget').valueAsNumber,reserve=el('reserve').valueAsNumber,focus=el('focus').value
  for(const button of panel.querySelectorAll('[data-div]'))button.setAttribute('aria-pressed',String(Number(button.dataset.div)===budget))
  const target=el('results')
  if(!(budget>0&&budget<=1000000&&reserve>=0&&reserve<=budget)){target.textContent='请填写有效预算，预留不能超过总预算。';return}
  const rows=rank_trials(guides,trials,budget,reserve,focus)
  const supported=guides.filter(row=>row.share).length
  const picked=rows.filter(row=>row.priority===0)
  const waiting=supported&&!rows.length?'本机助手上线后自动模拟。':!supported?'当前筛选没有可直读的 PoB2 分享。':'当前预算内暂无通过核对的方案。'
  const head=picked.length?'优先考察 '+html_text(picked[0].trial.skill)+' · '+(focus==='balanced'?'均衡':axes[focus])+'优先':waiting
  const info='筛选内 '+guides.length+' 条攻略 · '+supported+' 条含分享 · '+rows.filter(row=>!row.trial.error).length+' 份已模拟 · '+picked.length+' 份预算候选'
  target.innerHTML='<h4>'+head+'</h4><p>'+info+'</p><p>只比较已知成本'+(reserve?'，另扣除预留 '+fmt(reserve)+' D':'，预留为 0')+'。剩余预算还需覆盖稀有装等缺价项，无法保证整套买齐。</p>'+
   '<div class="sr-grid">'+rows.filter(row=>row.priority!==2).map((row,index)=>detail_card(row,budget,reserve,index===0)).join('')+'</div>'+
   (rows.some(row=>row.priority===2)?'<details class="sr-blocked"><summary>查看未入选原因 · '+rows.filter(row=>row.priority===2).length+' 份</summary><div class="sr-grid">'+rows.filter(row=>row.priority===2).map(row=>detail_card(row,budget,reserve,false)).join('')+'</div></details>':'')
 }
 panel.querySelector('.sr-form').oninput=render
 for(const button of panel.querySelectorAll('[data-div]'))button.onclick=()=>{el('budget').value=button.dataset.div;render()}
 return (packet,selected,filtered)=>{
  panel.hidden=!packet||packet.league!==selected
  if(panel.hidden)return
  const revision=JSON.stringify([packet.checked,filtered.map(row=>row.url),packet.trials?.map(row=>[row.share,row.received,score_trial(row).blocked])])
  if(league===selected&&checked===revision)return
  league=selected
  checked=revision
  guides=filtered
  trials=packet.trials||[]
  render()
 }
}
