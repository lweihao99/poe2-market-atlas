import {effect_index,render_effects} from './db-effects.js'
import {read_database} from './db-reader.js'
const types={unique:'传奇',skill:'技能',support:'辅助宝石',keyword:'机制',base:'底材',mod:'词缀'}
const pools={normal:'普通',essence:'精华',perfect_essence:'完美精华',corrupted:'腐化',desecrated:'亵渎',bloodmark:'血印'}
const side_names={Prefix:'前缀',Suffix:'后缀'}
const groups={One_Hand_Swords:'单手剑',Two_Hand_Swords:'双手剑',One_Hand_Maces:'单手锤',Two_Hand_Maces:'双手锤',One_Hand_Axes:'单手斧',Two_Hand_Axes:'双手斧',Gloves:'手套',Boots:'鞋',Helmets:'头盔',Body_Armours:'胸甲',Bows:'弓',Crossbows:'十字弩',Wands:'法杖',Staves:'长杖',Sceptres:'权杖',Rings:'戒指',Amulets:'项链',Belts:'腰带',Daggers:'匕首',Quivers:'箭袋',Spears:'长矛',Quarterstaves:'长杖武器',Foci:'法器',Charms:'护符',Talismans:'护身符',Claws:'爪',Traps:'陷阱',Flails:'连枷',Life_Flasks:'生命药剂',Mana_Flasks:'魔力药剂',Tower_Shields:'塔盾',Targes:'轻盾',Bucklers:'小圆盾',Crest_Shields:'纹章盾'}
const crafts=new Set('One_Hand_Swords Two_Hand_Swords One_Hand_Maces Two_Hand_Maces One_Hand_Axes Two_Hand_Axes Bows Crossbows Wands Staves Gloves Boots Helmets Body_Armours Rings Amulets Belts'.split(' '))
const family=group=>(group||'').replace(/(_(?:str|dex|int))+$/,'')
const group_label=group=>[groups[family(group)],group?.replaceAll('_',' ')].filter(Boolean).join(' · ')
const escape_db=value=>String(value??'').replace(/[<>"'&]/g,key=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[key]))
const fmt_db=time=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
const norm=value=>String(value||'').toLowerCase().replace(/[\s’'’·_-]+/g,'')
const label=row=>row.zh||row.name
const pool_label=row=>[pools[row.pool],side_names[row.side],row.ilvl?'物等 '+row.ilvl+'+':''].filter(Boolean).join(' · ')
const join_lines=values=>(values||[]).map(line=>'<div>'+escape_db(line)+'</div>').join('')
const option=(id,title)=>'<option value="'+escape_db(id)+'">'+escape_db(title)+'</option>'
const buttons=(rows)=>rows.map(row=>'<button data-row="'+row.index+'">'+escape_db(label(row))+'</button>').join('')
const price_books=new Map()
const el=id=>document.getElementById(id)
const db_state={rows:[],visible:[],kind:'unique',selected:null,limit:40,base:null,league:'',trials:[],report:null}
export function prepare_rows(rows){
 return rows.map((row,index)=>({...row,index,search:norm([row.name,row.zh,row.base,row.zh_base,row.tags,row.zh_tags,row.category,group_label(row.group),pool_label(row),...row.lines,...(row.cn||[]),...(row.wiki_details||[]).flatMap(note=>[note.zh,note.en]),...(row.mechanics||[]).flatMap(note=>[note.term,note.zh,note.body,note.mod]),...(row.mutations?.lines||[]),...(row.mutations?.cn||[])].join('·'))}))
}
export function find_rows(rows,{kind,query='',group='',level='',ilvl='',side='',pool=''}){
 const tokens=query.toLowerCase().trim().split(/\s+/).map(norm).filter(Boolean)
 const exact=norm(query)
 const matches=rows.filter(row=>row.kind===kind&&
  (!group||row.group===group)&&(!level||row.level!=null&&row.level<=Number(level))&&
  (!ilvl||kind!=='mod'||row.ilvl>0&&row.ilvl<=Number(ilvl))&&(!side||row.side===side)&&(!pool||row.pool===pool)&&
  tokens.every(word=>row.search.includes(word)))
 const priority=row=>norm(row.name)===exact||norm(row.zh)===exact?0:norm(row.name).includes(exact)||norm(row.zh).includes(exact)?1:2
 if(exact)matches.sort((a,b)=>priority(a)-priority(b))
 return matches
}
export function check_requirements(item,report){
 const missing=[],unknown=[]
 const stats=report?.baseline||{}
 for(const [key,caption,value] of [['level','等级',report?.current_profile?.level],['str','力量',stats.Str],['dex','敏捷',stats.Dex],['int','智慧',stats.Int]]){
  if(!item[key])continue
  if(!Number.isFinite(value))unknown.push(caption)
  else if(value<item[key])missing.push(caption+'差 '+(item[key]-value))
 }
 return missing.length?missing.join('、'):unknown.length?'缺少 '+unknown.join('、')+' 数据':item.level?'当前面板达到已列需求':'未提供完整穿戴需求'
}
export function market_matches(book,row,league,now=Date.now()){
 const {data,fetchedAt}=book
 const age=now-Date.parse(fetchedAt)
 if(!(age>=-120000&&age<3600000)||[book,data,data.core].some(entry=>entry?.league&&entry.league!==league))return []
 const rate=data.core?.primary==='divine'?1:data.core?.rates?.divine
 if(!(rate>0))return []
 const names=new Map((data.items||[]).map(item=>[item.id,item.name]))
 return data.lines.filter(line=>(line.name||names.get(line.id))===row.name&&
  (row.kind!=='unique'||line.baseType===row.base)&&line.primaryValue>0).map(line=>({price:line.primaryValue*rate,at:fetchedAt,count:line.listingCount,corrupted:line.corrupted,variant:line.variant}))
}
async function read_json(url){
 const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(24000)})
 if(!response.ok)throw Error('暂时无法访问')
 return response.json()
}
function market_categories(row){
 if(row.kind==='support')return ['LineageSupportGems']
 if(row.kind==='mod'&&['essence','perfect_essence'].includes(row.pool))return ['Essences']
 if(row.kind!=='unique')return []
 const category=row.category||''
 if(/Jewel/i.test(category))return ['UniqueJewels']
 if(/Ring|Belt|Amulet/i.test(category))return ['UniqueAccessories']
 if(/Flask/i.test(category))return ['UniqueFlasks']
 if(/Charm/i.test(category))return ['UniqueCharms']
 if(/Gloves|Boots|Helmets|Body Armour|Shields|Buckler|Targes|Foci/i.test(category))return ['UniqueArmours']
 if(/Sword|Mace|Bow|Dagger|Sceptre|Wand|Staves|Spear|Axe|Talisman/i.test(category))return ['UniqueWeapons']
 return ['UniqueArmours','UniqueWeapons','UniqueAccessories','UniqueJewels','UniqueCharms','UniqueFlasks']
}
async function update_market(row){
 const categories=market_categories(row)
 const target=el('price')
 if(!target||!categories.length||!db_state.league)return
 const league=db_state.league
 target.textContent='核对 '+league+' 行情…'
 const responses=await Promise.allSettled(categories.map(async category=>{
  const key=league+'|'+category
  if(!price_books.has(key)||Date.now()-price_books.get(key).at>300000||row.lab_prices?.some(q=>Date.now()-Date.parse(q.at)>=3600000)){
   price_books.set(key,{at:Date.now(),data:read_json('/api/market?'+new URLSearchParams({league,type:category}))})
  }
  try{return market_matches(await price_books.get(key).data,row,league)}
  catch(error){price_books.delete(key);throw error}
 }))
 if(!target.isConnected||db_state.selected!==row)return
 const prices=responses.flatMap(result=>result.value||[])
 if(row.kind==='unique'){
  row.lab_prices=prices
  el('lab')?.refresh_prices?.()
 }
 const summary=prices.length?prices.map(quote=>Number(quote.price.toPrecision(4))+' D'+(quote.corrupted?' · 腐化':'')+(quote.variant?' · '+quote.variant:'')+(quote.count!=null?' · '+quote.count+' 挂单':'')+' · '+fmt_db(quote.at)).join(' / '):
  responses.some(result=>result.status==='rejected')?'行情源暂不可用':row.kind==='support'?'无匹配的血脉辅助报价':'未匹配到有效报价'
 target.innerHTML='<div class="price">'+escape_db(summary)+'</div><p>'+escape_db(league)+' · 市场参考价，不区分具体数值</p><div class="links"><a href="/?'+new URLSearchParams({market_query:row.name,market_type:categories.length===1?categories[0]:'AllUniques'}).toString()+'#market">查看行情与走势 →</a></div>'
}
function related_rows(row){
 const pool=db_state.rows
 if(row.kind==='unique')return pool.filter(item=>item.kind==='base'&&item.name===row.base)
 if(row.kind==='base')return pool.filter(item=>item.kind==='unique'&&item.base===row.name)
 if(row.kind==='mod')return pool.filter(item=>item.kind==='mod'&&item!==row&&item.group===row.group&&item.pool===row.pool&&item.side===row.side&&row.tags&&item.tags===row.tags).sort((a,b)=>a.ilvl-b.ilvl)
 return []
}
function show_pob(row){
 const {trials,report}=db_state
 const match=trials.filter(trial=>!trial.error&&(trial.skill===row.name||trial.parts?.some(part=>part.name===row.name&&(!row.base||row.base===part.base))))
 const links=match.map(trial=>'<p>'+escape_db(trial.skill)+' · '+escape_db(trial.ascendancy)+' · Lv.'+trial.level+' · 首领面板 '+(trial.boss?.CombinedDPS>0?Math.round(trial.boss.CombinedDPS).toLocaleString()+' DPS':'待核实')+'</p>').join('')
 const worn=report&&Object.values(report.equipped||{}).some(item=>row.kind==='base'?item.base===row.name:item.name===row.name||item.raw?.split(/\r?\n/).includes(row.name))
 const profile=report&&['base','unique'].includes(row.kind)?'<p>'+escape_db(report.build_name)+' · '+fmt_db(report.generated_at)+' · '+check_requirements(row,report)+(worn?' · 报告已装备':'')+'</p><p>以上为角色报告记录，试换结果见上方实验室。</p>':''
 return '<section><h3>PoB2 联动</h3>'+profile+(links?links+'<p>以上为使用这件装备或技能的整套试算，条件和未入选原因见构筑探索。</p>':'<p>本季模拟中暂未找到对应的主技能或装备。</p>')+
 '<div class="links"><a href="/?workspace=guides#builds">查看构筑试算</a><a href="/?workspace=simulate#builds">打开角色模拟</a></div></section>'
}
const lab_slots={'Ring 1':'戒指 1','Ring 2':'戒指 2','Body Armour':'胸甲',Helmet:'头盔',Gloves:'手套',Boots:'鞋',Amulet:'项链',Belt:'腰带','Weapon 1':'主手','Weapon 2':'副手'}
const lab_metrics={Life:'生命',EnergyShield:'护盾',Armour:'护甲',Evasion:'闪避',PhysicalMaximumHitTaken:'物理承伤上限',FireMaximumHitTaken:'火焰承伤上限',ColdMaximumHitTaken:'冰霜承伤上限',LightningMaximumHitTaken:'闪电承伤上限',ChaosMaximumHitTaken:'混沌承伤上限',FireResist:'火抗',ColdResist:'冰抗',LightningResist:'电抗',ChaosResist:'混沌抗',Str:'力量',Dex:'敏捷',Int:'智慧',SpiritUnreserved:'剩余精魂',ManaUnreserved:'可用魔力',ManaCost:'技能魔耗'}
const lab_number=n=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:1}):'—'
const lab_percent=n=>Number.isFinite(n)?(n>0?'+':'')+n.toFixed(1)+'%':'—'
export function lab_value(result,trial,prices,now=Date.now()){
 const {before}=result
 const {after}=trial
 const change=key=>before[key]>0&&Number.isFinite(after[key])?100*(after[key]/before[key]-1):null
 const damage=change('CombinedDPS'),defence=change('TotalEHP')
 const clean=prices.filter(q=>q.corrupted===false&&!q.variant&&Number.isFinite(q.price)&&q.price>0&&now-Date.parse(q.at)<3600000&&now-Date.parse(q.at)>=-120000)
 const quote=clean.length===1?clean[0]:null
 const price=quote?Number(quote.price.toPrecision(4))+' D':''
 const context={damage,defence,price}
 const hold=message=>({...context,message})
 if(trial.conflicts.length)return hold('机制冲突，暂不购买')
 if(damage==null||defence==null)return hold('面板不完整，暂不评级')
 if(trial.warnings.length)return hold('需先复核，暂不推荐直接替换')
 if(damage<=0&&defence<=0)return hold('伤害与生存均无提升')
 if(damage< -5||defence< -5)return hold('损失超过 5%，不符合均衡目标')
 if(!quote)return hold('缺少唯一匹配的近期未腐化报价')
 if(!(quote.count>=10))return hold('挂单不足 10 条或数量未知，暂停估值')
 if(!(now-Date.parse(result.synced_at)<3600000))return hold('角色快照超过一小时，请重新同步')
 const score=(damage+defence)/2
 if(score<=0)return hold('综合收益不足，建议保留原装')
 return {...context,score,ratio:score/quote.price,message:'可考虑替换 · 综合每提升 1% 约需 '+Number((quote.price/score).toPrecision(3))+' D'}
}
function lab_card(result,trial,prices){
 const title=escape_db(lab_slots[trial.slot.replace(/ Swap$| Set 3$/,'')]||trial.slot)
 if(trial.error)return '<div class="lab-card">'+title+' · 该部位计算失败</div>'
 const {after}=trial,{before}=result
 const {damage,defence,message,ratio,price}=lab_value(result,trial,prices)
 const delta=(key,label,value)=>'<div><small>'+label+'</small><strong class="'+(value>0?'up':value<0?'down':'')+'">'+lab_percent(value)+'</strong><small>'+lab_number(before[key])+' → '+lab_number(after[key])+'</small></div>'
 const metric_rows=Object.entries(lab_metrics).filter(([key])=>key in before||key in after).map(([key,label])=>{
  const unit=key.endsWith('Resist')?'%':''
  const need=after['Req'+key]
  return '<div><span>'+label+'</span><span>'+lab_number(before[key])+unit+' → '+lab_number(after[key])+unit+(need?'　需 '+lab_number(need):'')+'</span></div>'
 }).join('')
 const unknown=[...result.unsupported,...trial.previous_unknown]
 return '<div class="lab-card"><small>'+title+'　替换 '+escape_db(trial.original)+'</small>'+
 '<div class="lab-summary '+(ratio?'up':trial.conflicts.length?'down':'')+'">'+escape_db(message)+'</div>'+
 (trial.conflicts.length?'<div class="down">'+escape_db(trial.conflicts.join(' · '))+'</div>':'')+
 '<div class="lab-stats">'+delta('CombinedDPS','主技能 DPS',damage)+delta('TotalEHP','有效生命',defence)+'</div>'+
 (trial.warnings.length?'<p>'+escape_db(trial.warnings.slice(0,3).join(' · '))+'</p>':'')+
 (price?'<p>未腐化参考价 '+price+' · '+(ratio?'按整件购入价估算':'不计入推荐')+'</p>':'')+
 '<details><summary>查看属性与机制核对'+(unknown.length?' · '+unknown.length+' 条效果待核实':'')+'</summary>'+
 (trial.warnings.length?'<p>'+escape_db(trial.warnings.join(' · '))+'</p>':'')+
 (unknown.length?'<p>PoB2 未完整计入的原装或候选词缀</p>'+join_lines(unknown):'')+
 '<div class="lab-table">'+metric_rows+'</div></details></div>'
}
function show_lab(row){
 const panel=el('lab')
 if(!panel)return
 if(!db_state.league){panel.textContent='换装实验室 · 正在核对赛季，请稍后刷新重试。';return}
 const params={league:db_state.league,name:row.name,base:row.base}
 const url='/api/pob/lab'
 let state={},pending=false
 const active=()=>panel.isConnected&&db_state.selected===row&&db_state.league===params.league
 const render=()=>{
  if(!active())return
  const {status,result,last_seen}=state
  const waiting=pending||['queued','running'].includes(status)
  const offline=last_seen&&Date.now()-Date.parse(last_seen)>180000
  const prices=row.lab_prices||[]
  let content=''
  if(result){
   const cards=result.rows.map(trial=>lab_card(result,trial,prices)).join('')
   content='<p>'+escape_db(result.character)+' · Lv.'+result.character_level+' · '+escape_db(result.skill)+' · 武器组 '+result.weapon_set+' · '+fmt_db(result.synced_at)+'</p>'+cards+
    '<details><summary>模拟条件与性价比算法</summary><p>PoB2 '+escape_db(result.version)+' · '+escape_db(result.league)+' · 传奇模板取区间中值'+(result.quality?' · 品质 '+result.quality+'%':'')+'，不转移旧装备符文。沿用导入配置，面板 DPS 不代表持续攻坚伤害。'+(result.spirit_confirmed?'含已确认剧情精魂 +'+result.spirit_confirmed+'。':'')+'</p>'+
    '<p>伤害和有效生命的提升百分比各占一半，用未腐化参考价除以综合提升百分点。任一项或单次承伤上限下降超过 5%、抗性下降、机制待核实或报价不可靠时暂停推荐。参考价不保证能买到相同数值。</p></details>'
  }
  const status_text=pending?'正在提交…':status==='queued'?(offline?'已排队，等待本机助手上线':'已排队，等待本机 PoB2'):status==='running'?'正在同步角色并逐个部位试算…':state.error||(!result?'自动匹配已穿戴部位，连续试换可共用 5 分钟内的角色快照。':'')
  panel.innerHTML='<div class="top"><b>换装实验室</b><button type="button" class="lab-run" '+(waiting?'disabled':'')+'>'+(waiting?'试算中…':result?'重新同步并试换':'用 example_exile 试换')+'</button></div>'+
   (status_text?'<p role="status">'+escape_db(status_text)+'</p>':'')+content
  panel.querySelector('button').onclick=()=>request_trial(true)
 }
 panel.refresh_prices=render
 async function request_trial(submit=false){
  if(!active()||pending)return
  pending=true
  if(submit){render();update_market(row)}
  try{
   const response=await fetch(submit?url:url+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(18000),...(submit?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...params,fresh:!!state.result})}:{})})
   state=await response.json()
   if(!response.ok)throw Error()
  }catch{
   state={error:'无法读取试算状态，请重新加载。'}
  }finally{pending=false}
  if(!active())return
  render()
  if(state.status==='succeeded'&&row.lab_prices?.some(q=>Date.now()-Date.parse(q.at)>=3600000))update_market(row)
  if(['queued','running'].includes(state.status))setTimeout(()=>request_trial(),3500)
 }
 request_trial()
}
function show_item(row){
 const keep_open=db_state.selected===row?[...el('detail').querySelectorAll('.effects details')].map(entry=>entry.open):[]
 db_state.selected=row
 if(row.kind==='unique')row.lab_prices=[]
 const related=related_rows(row)
 const source='https://poe2db.tw/'+(row.cn?'cn':'us')+'/'+row.slug+(row.kind==='mod'?'#ModifiersCalc':'')
 const tags=[row.category,group_label(row.group),row.zh_tags||row.tags,pool_label(row)].filter(Boolean)
 const title=types[row.kind]+' · '+(row.zh?row.name:'PoE2DB')
 const base=row.kind==='base'?row:row.kind==='mod'&&db_state.base?.group===row.group?db_state.base:null
 const level=Number(el('ilvl').value)
 const can_plan=base&&crafts.has(family(base.group))&&Number.isInteger(level)&&level>0&&level<=100
 const craft=can_plan?'/atlas.html?'+new URLSearchParams({league:db_state.league,db_base:base.name,db_group:family(base.group),db_level:level,db_goal:row.kind==='mod'?row.lines[0]:''}).toString()+'#craft':''
 const hint=base&&!can_plan?(crafts.has(family(base.group))?'填写上方底材物等，即可用这件白底规划做装。':'这个类别目前只提供资料查询。'):''
 const searchable=['mod','base'].includes(row.kind)&&row.group&&db_state.rows.some(entry=>entry.kind==='mod'&&entry.group===row.group)
 const search_url=searchable?'/?'+new URLSearchParams({workspace:'brain',group:row.group,pool:row.pool||'normal',ilvl:level||'',effect:row.kind==='mod'?row.lines[0]:'',base:base?.name||''})+'#builds':''
 const body=el('detail')
 body.innerHTML='<div class="top"><span class="badge">'+escape_db(title)+'</span><a target="_blank" rel="noopener noreferrer" href="'+escape_db(source)+'">PoE2DB ↗</a></div>'+
 '<h2>'+escape_db(label(row))+'</h2><p>'+escape_db(tags.join(' · '))+'</p>'+
 (row.base?'<p>底材　'+escape_db(row.zh_base||row.base)+' · '+escape_db(row.base)+'</p>':'')+
 (row.kind==='base'||row.kind==='unique'?'<h3>穿戴需求</h3><div>'+escape_db(row.zh_req||row.req||'资料未列出需求')+'</div>':'')+
 render_effects(row,db_state.annotate)+
 (row.kind==='unique'&&row.base?'<section id="lab"><b>换装实验室</b><p>正在读取角色与试算状态…</p></section>':'')+
 (row.cn?.length?'<details><summary>英文原文</summary>'+join_lines(row.lines)+'</details>':'')+
 (row.kind==='mod'?'<p>物等只用于核对来源所列等级。特殊制作限制与词缀权重另查。</p>':'')+
 (base?'<div class="links"><button data-pool="'+escape_db(base.group)+'">查看适用词缀</button>'+(can_plan?'<a href="'+escape_db(craft)+'">用物等 '+level+' 的 '+escape_db(label(base))+' 规划做装 →</a>':'')+'</div><p>'+hint+'</p>':'')+
 (search_url?'<div class="links"><a href="'+escape_db(search_url)+'">用 Brain 判断词缀并生成搜索词 →</a></div>':'')+
 (row.kind==='mod'&&!base?'<div class="links"><button data-class="'+escape_db(row.group)+'">选择对应底材</button></div>':'')+
 (market_categories(row).length?'<section id="price"></section>':'')+
 (related.length?'<section><h3>'+({base:'对应传奇',unique:'同名底材',mod:'同组词缀'}[row.kind])+'</h3><div class="links">'+(row.kind==='mod'?related.slice(0,15).map(item=>'<button data-row="'+item.index+'">物等 '+item.ilvl+' · '+escape_db((item.cn||item.lines)[0])+'</button>').join(''):buttons(related))+'</div></section>':'')+
 (['base','skill','support','unique'].includes(row.kind)?show_pob(row):'')
 const definitions=[...body.querySelectorAll('.effects details')]
 const button=body.querySelector('[data-expand-effects]')
 const sync_label=()=>{
  if(button)button.textContent=definitions.some(node=>node.classList.contains('effect-definition')&&!node.open&&!node.closest('.effect-variants:not([open])'))?'展开全部':'收起全部'
 }
 definitions.forEach((node,index)=>{
  if(index<keep_open.length)node.open=keep_open[index]
  node.ontoggle=sync_label
 })
 sync_label()
 show_lab(row)
 update_market(row)
 for(const button of el('rows').querySelectorAll('button'))button.setAttribute('aria-pressed',String(Number(button.dataset.row)===row.index))
}

function show_list(keep=false){
 const {kind,rows,base}=db_state
 const filters={kind,query:el('query').value}
 for(const [key,visible] of Object.entries({group:['mod','base'].includes(kind),level:['base','unique'].includes(kind),ilvl:['base','mod'].includes(kind),side:kind==='mod',pool:kind==='mod'})){
  const input=el(key)
  input.parentElement.hidden=!visible
  if(visible)filters[key]=input.value
 }
 if(base&&filters.group!==base.group)db_state.base=null
 el('context').textContent=kind==='mod'&&db_state.base?'当前底材 · '+label(db_state.base)+'　'+db_state.base.name:''
 const matches=find_rows(rows,filters)
 db_state.visible=matches
 for(const button of el('kinds').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.kind===kind))
 el('count').textContent=matches.length.toLocaleString()+' 条匹配 · '+types[kind]
 el('rows').innerHTML=matches.slice(0,db_state.limit).map(row=>'<button data-row="'+row.index+'"><b>'+escape_db(label(row))+'</b><small>'+escape_db(row.kind==='mod'?pool_label(row)+' · '+(row.cn||row.lines)[0]:[row.zh?row.name:'',row.zh_base||row.base,group_label(row.group),row.level?'Lv.'+row.level:''].filter(Boolean).join(' · '))+'</small></button>').join('')
 el('more').hidden=matches.length<=db_state.limit
 if(!keep)el('rows').parentElement.scrollTop=0
 if(matches.length)show_item(keep&&matches.includes(db_state.selected)?db_state.selected:matches[0])
 else{
  db_state.selected=null
  el('detail').innerHTML='<h2>没有匹配资料</h2><p>可尝试英文名称，或放宽等级与分类条件。</p>'
 }
}
function select_type(kind,query='',group='',ilvl='',base=null){
 db_state.kind=Object.hasOwn(types,kind)?kind:'unique'
 db_state.limit=40
 db_state.base=base
 el('query').value=query
 el('group').value=group
 el('ilvl').value=ilvl
 el('pool').value=kind==='mod'&&group?'normal':''
 for(const field of ['side','level'])el(field).value=''
 show_list()
}
function filters(){
 const params=new URLSearchParams(location.search)
 const kind=params.get('kind')||'unique'
 const query=(params.get('q')||'').slice(0,110)
 const base=db_state.rows.find(row=>row.kind==='base'&&(row.name===params.get('base')||row.zh===params.get('base')))
 el('group').innerHTML=option('','全部分类')+[...new Set(db_state.rows.map(row=>row.group).filter(Boolean))].sort().map(key=>option(key,group_label(key))).join('')
 el('pool').innerHTML=option('','全部来源')+Object.entries(pools).map(([key,title])=>option(key,title)).join('')
 const group=base?.group||params.get('group')||''
 select_type(kind,query,group,params.get('ilvl')||'',base)
 if(kind==='mod'&&params.has('effect')){
  el('pool').value=params.get('pool')||''
  show_list()
  const target=db_state.rows.find(entry=>entry.kind==='mod'&&entry.name===query&&entry.group===group&&entry.pool===params.get('pool')&&entry.lines[0]===params.get('effect'))
  if(target)show_item(target)
 }
}
async function load_database(){
 const button=el('refresh')
 button.disabled=true
 el('notice').textContent=''
 try{
  const {manifest,rows}=await read_database()
  db_state.rows=prepare_rows(rows)
  db_state.annotate=effect_index(db_state.rows)
  el('sync').textContent='PoE2DB '+(manifest.release||'版本待确认')+' · '+rows.length.toLocaleString()+' 条资料 · 最早采集 '+fmt_db(manifest.oldest)+' · 每日检查'
  el('notice').textContent=Date.now()-manifest.oldest>36*3600000||manifest.missing?.length?'部分资料需要复核，正保留上次快照。':''
  const effects=manifest.effects
  if(effects){
   el('sync').textContent+=' · Wiki 机制链接 '+effects.articles+' 件 · 站内详解 '+(effects.inline||effects.notes)+' 件'
   if(effects.checked)el('sync').textContent+=' · 补充资料核对 '+fmt_db(effects.checked)
   if(effects.remaining)el('notice').textContent+=' 尚有 '+effects.remaining+' 段待翻译，暂时保留英文。'
   if(effects.pending||!effects.checked||Date.now()-effects.checked>36*3600000)el('notice').textContent+=' Wiki 或 PoB2 资料待更新，部分说明可能缺失或来自上次核对。'
  }
  el('kinds').innerHTML=Object.entries(types).map(([key,title])=>'<button data-kind="'+key+'">'+title+'<small>'+manifest.counts[key]+'</small></button>').join('')
  el('split').hidden=el('filters').hidden=false
  if(db_state.version){
   const keep=db_state.base
   db_state.base=keep&&db_state.rows.find(item=>item.kind==='base'&&item.slug===keep.slug&&item.group===keep.group)
   show_list()
   if(db_state.version===manifest.version&&!el('notice').textContent)el('notice').textContent='已是服务器最新资料。'
  }else filters()
  db_state.version=manifest.version
 }catch{
  el('notice').textContent=db_state.rows.length?'更新未完成，继续显示现有资料。':'暂时无法读取完整资料，请检查本机助手的同步状态后重试。'
  if(!db_state.rows.length)el('sync').textContent='资料尚未就绪'
 }finally{button.disabled=false}
}
function start_database(){
 el('filters').oninput=event=>{
  db_state.limit=40
  show_list(event.target.id==='ilvl')
 }
 el('clear').onclick=()=>select_type(db_state.kind)
 el('more').onclick=()=>{db_state.limit+=40;show_list(true)}
 el('refresh').onclick=load_database
 el('kinds').onclick=event=>{
  const button=event.target.closest('button[data-kind]')
  if(button)select_type(button.dataset.kind,el('query').value)
 }
 el('rows').onclick=event=>{
  const button=event.target.closest('button[data-row]')
  if(button)show_item(db_state.rows[Number(button.dataset.row)])
 }
 el('detail').onclick=event=>{
  const button=event.target.closest('button')
  if(!button)return
  if(button.hasAttribute('data-expand-effects')){
   const definitions=[...el('detail').querySelectorAll('.effect-definition')].filter(node=>!node.closest('.effect-variants:not([open])'))
   const expand=definitions.some(node=>!node.open)
   for(const node of definitions)node.open=expand
   button.textContent=expand?'收起全部':'展开全部'
   return
  }
  const {pool,row}=button.dataset
  if(pool)select_type('mod','',pool,el('ilvl').value,db_state.base||db_state.selected)
  else if(button.dataset.class)select_type('base','',button.dataset.class,el('ilvl').value)
  else if(row!=null){
   const entry=db_state.rows[Number(row)]
   if(entry.kind==='mod'){
    if(Number(el('ilvl').value)<entry.ilvl)el('ilvl').value=''
    el('query').value=entry.name
    db_state.selected=entry
    show_list(true)
   }else{
    select_type(entry.kind,entry.name,entry.group,el('ilvl').value)
    show_item(entry)
   }
  }
 }
 const context=Promise.allSettled([read_json('/api/leagues'),read_json('/api/build-guides'),read_json('/api/records')])
 load_database()
 context.then(([seasons,packet,records])=>{
  const saved=localStorage.getItem('poe2-league')
  const active=seasons.value?.active_league||packet.value?.league
  const last=localStorage.getItem('atlas-active-season')
  db_state.league=saved!==last&&seasons.value?.data?.some(row=>row.id===saved)?saved:active||''
  db_state.trials=packet.value?.league===db_state.league?packet.value.trials||[]:[]
  db_state.report=records.value?.filter(row=>row.kind==='analysis').map(row=>row.value)
   .filter(row=>row.league===db_state.league&&row.baseline&&row.analysis_mode==='live_character'&&row.build_name?.includes('example_exile'))
   .sort((a,b)=>Date.parse(b.generated_at)-Date.parse(a.generated_at))[0]
  if(db_state.selected)show_item(db_state.selected)
 })
}
if(typeof document!=='undefined')start_database()
