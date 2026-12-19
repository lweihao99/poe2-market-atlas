import {categories,current_report,daily_plan,daily_moves} from './lib/today.mjs'
import {tablet_names,variants} from './lib/farm_plan.mjs'
import {format_boss_price} from './lib/season_sim.mjs'

const escape_html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const stamp=time=>Number.isFinite(time)?new Date(time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'时间未知'
const percent=value=>(value>0?'+':'')+Number(value.toFixed(2))+'%'
const amount=value=>Number(value.toPrecision(4)).toLocaleString('zh-CN',{maximumSignificantDigits:4})
function read_local(key,default_value){
 try{return JSON.parse(localStorage.getItem(key))??default_value}catch{return default_value}
}
export function route_html(plan,league){
 const {route,fit,rate,options}=plan
 const path='/atlas.html?league='+encodeURIComponent(league)
 const money=value=>format_boss_price(value,rate)
 if(!route)return '<h2>先核对投入</h2><p>暂时没有同时符合报价、角色条件和样本要求的路线。请检查碑牌报价、手填试算与实收记录。</p><a class="day-link" href="'+path+'#map">对比五种玩法 →</a>'
 const {title,base,addon,main,side,result,settings,history,priority}=route
 const {pair,personal,community}=settings
 const verified=priority>=5
 const risk=fit.deficits.filter(row=>row.id!=='Chaos').map(row=>row.label+'抗 '+row.value+'%').join('、')
 const reason=!fit.reliable?'暂无通过核验的近期 BD，按单牌成本初筛。':!fit.safe?(risk?risk+'，':'元素抗性资料不完整，')+'先单牌试刷。':fit.fast?'技能有清群潜力，三项元素抗性均达 75%。':'三项元素抗性均达 75%，优先考虑不依赖清图速度的玩法。'
 const price_note=personal?'近 7 天同组合 '+history.maps+' 张实收，按现价重算投入。':community?'同赛季社区 '+community.maps+' 张，按变现率 '+settings.sale+'%、成功率 '+settings.clear+'% 重估。':'缺少完整实测，先小批试刷。回本按 '+settings.sale+'% 变现率、'+settings.clear+'% 成功率估算。'
 const tablet=key=>tablet_names[key]+'碑牌'
 const action=priority===6?'优先复刷':priority===5?'社区实测可试':'低投入试刷'
 const targets={expedition:'探险日志',breach:'裂隙碎片',delirium:'幻像断片',ritual:'削切预兆',abyss:'远古颚骨'}
 const evidence=verified?'<div><small>预计净利 / 图</small><b>'+money(result.net)+'</b></div><div><small>预计净利 / 小时</small><b>'+money(result.hourly)+'</b></div>':
  '<div><small>10 张投入</small><b>'+money(route.cost*10)+'</b></div><div><small>10 张回本需</small><b>'+(result.needed==null?'待核价':result.needed+' 件目标物')+'</b></div>'
 const link_for=item=>path+'&route='+item.key+'#map'
 return '<h2>'+action+' · '+title+'</h2><p class="day-tablet">'+variants[main.variant]+tablet(base)+(pair?' ＋ '+variants[side.variant]+tablet(addon):' · 单牌')+'</p>'+
 '<div class="day-metrics"><div><small>投入 / 图</small><b>'+money(route.cost)+'</b></div>'+evidence+'</div>'+
 '<p>'+reason+route.guide+'</p><p class="day-meta">'+price_note+(verified?'剔除'+(personal?'最佳一批':'最高价品类')+'后 '+money(route.stress)+' / 小时。':'仅靠'+targets[route.key]+'（'+route.target+'）回本，未预测利润。')+'</p>'+
 '<details><summary>成本与备选路线</summary><p>主牌按 '+settings.uses+' 张分摊，每图 '+money(result.main_cost)+(pair?'，副牌 '+money(result.extra):'')+'。洗图通货 '+money(result.materials)+'，地图及其他 '+money(settings.stone+settings.roll)+'。未填的额外费用按 0 计。</p>'+
 '<p>最早报价 '+stamp(route.oldest)+' · 目标物 '+money(route.unit)+'</p>'+
 options.slice(1,4).map(other=>'<a href="'+link_for(other)+'">'+other.title+' · '+money(other.cost)+' / 图 ↗</a>').join('')+'</details>'+
 '<div class="day-actions"><a class="day-link" href="'+link_for(route)+'">查看碑牌与词缀 →</a><a href="'+path+'&boss_page=compare#boss">首领对比 ↗</a></div>'
}

export function upgrade_html(plan,report,loading,problem){
 if(loading||problem)return '<h2>'+(problem?'角色报告读取失败':'正在读取角色报告…')+'</h2><p>'+(problem?'请刷新重试，刷图建议暂不使用角色数据。':'正在核对本季 PoB2 报告。')+'</p>'
 const {title,detail,top,stamp:at,roll,partial,sync,recovery,preview}=plan.upgrade
 let sustain=''
 if(recovery){
  const {fight,repair}=recovery
  const change=(name,before,after)=>Number.isFinite(before)&&Number.isFinite(after)?'<div><small>'+name+'</small><b>'+amount(before)+' → '+amount(after)+'</b></div>':''
  sustain='<div class="day-metrics day-repair">'+change('常规生命 / 秒',fight.normal.life_net,repair.normal.life_net)+change('常规魔力 / 秒',fight.normal.mana_net,repair.normal.mana_net)+change('90 秒 DPS',fight.long.dps,repair.long.dps)+'</div>'+
   '<p>最少改动方案通过常规、慢速与 90 秒续航试算。'+(repair.fast&&(repair.fast.blocked||repair.fast.life_net<0||repair.fast.mana_net<0)?'快速循环仍有缺口，请先试打。':'先在游戏中试打确认。')+'</p>'+
   (preview?'<details><summary>续航稳定后再看 · 材料 '+amount(preview.cost)+' div</summary><p>'+escape_html(preview.label)+' · DPS '+percent(preview.damage)+' · EHP '+percent(preview.defence)+'。基于原搭配单独试算，换辅助后需重算。</p></details>':'')
 }
 const metrics=top||roll?'<div class="day-metrics"><div><small>伤害 DPS</small><b>'+percent(top?top.damage:roll.damage_gain)+'</b></div><div><small>生存 EHP</small><b>'+percent(top?top.defence:roll.defence_gain)+'</b></div><div><small>材料成本</small><b>'+(top?amount(top.cost)+' div':'未核价')+'</b></div></div>':''
 return '<h2>'+escape_html(title)+'</h2><p class="day-tablet">'+escape_html(detail)+'</p>'+metrics+sustain+
 (top?'<p>预算 '+amount(report.budget_divine)+' div 内按每 div 均衡提升排序，伤害和生存均不下降。</p><p class="day-meta">材料报价 '+stamp(at)+(partial?' · 部分分类缺价，仅比较已核价方案':'')+' · 面板试算</p>':'')+
 '<div class="day-actions">'+(report?'<button type="button" class="day-link" data-report>查看本次分析 →</button>':'')+'<a '+(sync?'class="day-link" ':'')+'href="/?workspace=simulate#builds">'+(sync?'前往角色同步':'重新模拟')+' ↗</a></div>'
}

export function start_today(root,{league,records,open_report,open_history,refresh_records}){
 const controller=new AbortController()
 const signal=controller.signal
 let raw={},packet=null,windows=null,plan,updating=false,ready=false,related=false,hours=24,visible=[],updated=0,expires=Infinity
 const year_day=new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})
 root.innerHTML='<header class="studio-title"><h1>今日总览</h1><div><span class="day-meta">'+year_day+'</span><button type="button" data-refresh>刷新数据</button></div></header>'+
 '<div class="day-status" role="status"></div><div class="day-grid"><article class="day-card day-farm"><header>今天刷什么</header><div data-route-plan>正在核对碑牌与掉落行情…</div></article>'+
 '<article class="day-card day-build"><header>角色优先提升</header><div data-upgrade>正在核对角色报告…</div></article></div>'+
 '<section class="day-market"><header><h2>价格变化</h2><div class="day-switches"><button type="button" data-related aria-pressed="false">只看相关</button><div class="studio-segment">'+[1,4,24].map(value=>'<button type="button" data-window="'+value+'">'+value+' 小时</button>').join('')+'</div></div></header>'+
 '<p class="day-meta" data-window-info></p><div class="day-moves"></div><a href="/?focus=movers#market">查看市场涨跌榜 →</a></section>'
 const find=key=>root.querySelector(key)
 const refresh_button=find('[data-refresh]')
 function show_moves(){
  for(const button of root.querySelectorAll('[data-window]'))button.setAttribute('aria-pressed',String(+button.dataset.window===hours))
  find('[data-related]').setAttribute('aria-pressed',String(related))
  const data=daily_moves(windows,league,hours,records().favorites,plan)
  visible=(related?data?.relevant:data?.highlights)?.slice(0,8)||[]
  find('[data-window-info]').textContent=!ready?'读取云端快照…':!data?'暂无本赛季近期云端快照。':stamp(windows.time)+' · '+data.eligible+' 项可比，'+data.relevant.length+' 项与你相关 · 已排除低流动性或缺少对照的报价。点击物品查看历史。'
  find('.day-moves').innerHTML=visible.map((row,index)=>{
   const label=[row.name,row.base,row.variant].filter(Boolean).join(' · ')
   return '<button type="button" data-item="'+index+'"><span><strong>'+escape_html(label)+'</strong><small>'+(row.tag?row.tag+' · ':'')+amount(row.previous)+' → '+amount(row.price)+' EX</small></span><b class="'+(row.change>0?'day-up':'day-down')+'">'+percent(row.change)+'</b></button>'
  }).join('')||(data?'<p>'+(related?'本时段收藏、升级耗材和推荐路线暂无可比变动。':'该时段没有可比变动，可切换时间范围。')+'</p>':'')
 }
 function draw(){
  if(signal.aborted||!ready)return
  const {reports,loading,problem}=records()
  const row=problem?null:current_report(reports,league)
  const report=row?.value
  const sessions=read_local('atlas:v1:'+encodeURIComponent(league)+':maps',[])
  const prefs=read_local('atlas-plan:v2:'+league,{})
  plan=daily_plan({league,report,raw,sessions:Array.isArray(sessions)?sessions:[],prefs,packet})
  const now=Date.now()
  expires=Math.min(...[Date.parse(report?.generated_at)+72*3600000,windows?.time+90*60000,...Object.values(raw).map(book=>Date.parse(book?.fetchedAt)+3600000)].filter(value=>value>now))
  const status=report?[report.build_name,report.sync_check?.skill,'PoB2 · '+stamp(Date.parse(report.generated_at))].filter(Boolean).join('　·　'):loading?'正在读取本季角色':'未使用角色报告'
  find('.day-status').textContent=status+'　/　'+(categories.length-plan.missing.length)+' 类行情可用'+(plan.missing.length?' · 缺少 '+plan.missing.join('、'):'')+(!packet||packet.league!==league?' · 社区样本暂不可用':'')
  find('[data-route-plan]').innerHTML=route_html(plan,league)
  find('[data-upgrade]').innerHTML=upgrade_html(plan,report,loading,problem)
  if(find('[data-report]'))find('[data-report]').onclick=()=>open_report(row.id)
  show_moves()
 }
 async function request(path){
  try{
   const response=await fetch(path,{cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(14000)])})
   if(response.ok)return await response.json()
  }catch{}
  return null
 }
 async function refresh(manual=false){
  if(updating||signal.aborted)return
  updating=true;refresh_button.disabled=true;refresh_button.textContent='正在更新…'
  const param='league='+encodeURIComponent(league)
  try{
   const [entries,evidence,prices]=await Promise.all([
    Promise.all(categories.map(async type=>[type,await request('/api/market?'+param+'&type='+type)])),
    request('/api/farm-evidence?'+param),request('/api/hourly/windows?format=today&'+param),manual?refresh_records():null
   ])
   if(signal.aborted)return
   raw=Object.fromEntries(entries);packet=evidence;windows=prices;ready=true;updated=Date.now()
   draw()
  }catch{
   find('.day-status').textContent='无法生成今日总览，请刷新数据。'
   find('[data-route-plan]').textContent='暂不推荐路线'
   find('[data-upgrade]').textContent='暂不推荐升级'
  }finally{updating=false;refresh_button.disabled=false;refresh_button.textContent='刷新数据'}
 }
 refresh_button.onclick=()=>refresh(true)
 root.addEventListener('click',event=>{
  const button=event.target.closest('button')
  if(!button||!ready)return
  if(button.hasAttribute('data-related')){related=!related;show_moves()}
  if(button.dataset.window){hours=+button.dataset.window;show_moves()}
  if(button.dataset.item){
   const item=visible[+button.dataset.item]
   open_history(league,{...item,unit:'EX'},item)
  }
 },{signal})
 function wake(){
  if(document.hidden)return
  const expired=Date.now()>=expires
  if(expired&&ready)draw()
  if(expired||Date.now()-updated>=15*60000)refresh(true)
 }
 const timer=setInterval(wake,60000)
 window.addEventListener('pob-reports-updated',draw,{signal})
 document.addEventListener('visibilitychange',wake,{signal})
 refresh()
 return ()=>{controller.abort();clearInterval(timer)}
}
