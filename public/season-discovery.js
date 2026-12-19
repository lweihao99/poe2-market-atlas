import {mount_ranking} from './season-ranking.js'
const guide_classes={Druid:'德鲁伊',Duelist:'决斗者',Huntress:'女猎手',Mercenary:'佣兵',Monk:'武僧',Ranger:'游侠',Shadow:'暗影',Sorceress:'女术士',Warrior:'战士',Witch:'女巫',Marauder:'野蛮人',Templar:'圣堂武僧'}
const guide_stages={leveling:'剧情升级',starter:'开荒起步',endgame:'终局',other:'未标阶段'}
const escape_guide=value=>String(value??'').replace(/[<>"'&]/g,key=>({'<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;','&':'&amp;'}[key]))
const date_label=stamp=>new Date(stamp).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
const class_label=name=>guide_classes[name]?guide_classes[name]+' · '+name:name
const guide_matches=(selected,league)=>selected===league||selected==='HC '+league
const safe_link=url=>/^https:\/\/(?:www\.youtube\.com|www\.poe-vault\.com|mobalytics\.gg|maxroll\.gg|poe\.ninja|pobb\.in)\//.test(url)?escape_guide(url):''
export function filter_guides(packet,league,{query='',stage='',role='',source='',days=14}={},now=Date.now()){
 if(!packet?.patch||!guide_matches(league,packet.league))return []
 const tokens=query.toLowerCase().trim().split(/\s+/)
 return packet.rows.filter(row=>{
  const date=row.updated??row.published
  if(row.patch.split('.').slice(0,2).join('.')!==packet.patch||!Number.isFinite(date)||date>now+300000||
    now-date>=Math.min(days,14)*86400000||!Number.isFinite(row.seen)||now-row.seen>=48*3600000||!safe_link(row.url))return false
  if(stage&&row.stage!==stage||role&&row.class_name!==role||source&&row.source!==source)return false
  const fields=[row.title,row.author,class_label(row.class_name),row.ascendancy,guide_stages[row.stage]].join(' ').toLowerCase()
  return tokens.every(token=>fields.includes(token))
 })
}
function render_guide(row,now){
 const video=row.source==='video'
 const hours=Math.max(0,Math.floor((now-row.published)/3600000))
 const age=hours>=24?Math.floor(hours/24)+' 天前':hours>0?hours+' 小时前':'1 小时内'
 const date=video?'约 '+age+'发布':'作者更新于 '+date_label(row.updated)
 const extra=safe_link(row.extra)
 const title=escape_guide(row.title)
 const category=row.ascendancy&&row.ascendancy.toLowerCase()!==row.class_name.toLowerCase()?' · '+escape_guide(row.ascendancy):''
 return '<article class="sg-card"><div class="sg-top"><span>'+escape_guide(guide_stages[row.stage])+'</span><small>'+escape_guide(row.patch)+'</small></div>'+
  '<p>'+escape_guide(class_label(row.class_name))+category+'</p><h4><a href="'+safe_link(row.url)+'" target="_blank" rel="noopener noreferrer">'+title+' ↗</a></h4>'+
  '<footer><strong>'+escape_guide(row.author)+'</strong><span>'+date+'</span></footer><div class="sg-source">'+
  (video?'PoEBuilds.cc · 视频':'PoE Vault · 图文')+(extra?'<a href="'+extra+'" target="_blank" rel="noopener noreferrer">配套资料 ↗</a>':'')+'</div></article>'
}

export function mount_discovery(root,get_league,on_rollover){
 const archive=document.createElement('section')
 archive.className='sg-archive'
 archive.append(...root.childNodes)
 archive.hidden=true
 const panel=document.createElement('section')
 panel.className='sg-panel'
 panel.innerHTML='<header><div><h2>构筑探索</h2><p data-season>正在识别当前赛季…</p></div><button type="button" data-refresh>检查更新</button></header>'+
  '<div class="sg-tabs"><button type="button" data-mode="live" aria-pressed="true">本季攻略</button><button type="button" data-mode="old" aria-pressed="false">历史精选与验证</button></div>'+
  '<section data-live><div class="sg-filters"><label>搜索攻略<input type="search" data-query placeholder="技能、升华或作者"></label>'+
  '<label>职业<select data-role><option value="">全部职业</option></select></label>'+
  '<label>阶段<select data-stage><option value="">所有阶段</option>'+Object.entries(guide_stages).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
  '<label>来源<select data-source><option value="">全部来源</option><option value="written">图文攻略</option><option value="video">视频攻略</option></select></label>'+
  '<label>时效<select data-days><option value="14">近 14 天</option><option value="7">近 7 天</option><option value="3">近 3 天</option><option value="1">近 24 小时</option></select></label></div>'+
  '<p role="status" data-status></p><p data-warning hidden></p>'+
  '<details><summary>这些攻略如何筛选？</summary><p>每小时检查当季索引，轮流复核各职业。图文以 PoE Vault 的作者更新时间为准，视频以 PoEBuilds.cc 收录的上传时间估算。只展示同一主、次版本，14 天内更新或发布且近 48 小时核对过的候选。阶段根据标题与标签识别。攻略收录不代表已用 PoB2 验证强度或造价，配套资料请另核对版本。</p></details>'+
  '<section class="sr-panel" data-ranking hidden></section><h3>攻略列表</h3><div class="sg-grid" data-grid></div><button type="button" data-more hidden>显示更多</button></section>'
 root.append(panel,archive)
 const el=name=>panel.querySelector('[data-'+name+']')
 const update_ranking=mount_ranking(el('ranking'))
 const workspace=document.getElementById('workspace_guides')
 let packet=null,busy=false,error='',limit=12,selected='',checked=0,mode='live'
 function render(){
  const league=get_league()
  const now=Date.now()
  if(selected!==league){
   selected=league
   limit=12
   el('role').value=''
  }
  el('refresh').disabled=busy
  el('refresh').textContent=busy?'正在核对…':'检查更新'
  const matches=packet&&guide_matches(league,packet.league)
  const all=filter_guides(packet,league,{},now)
  const options='<option value="">全部职业</option>'+[...new Set(all.map(row=>row.class_name))].sort().map(name=>'<option value="'+escape_guide(name)+'">'+escape_guide(class_label(name))+'</option>').join('')
  const saved=el('role').value
  el('role').innerHTML=options
  if(all.some(row=>row.class_name===saved))el('role').value=saved
  const rows=filter_guides(packet,league,{role:el('role').value,stage:el('stage').value,days:Number(el('days').value),query:el('query').value,source:el('source').value},now)
  update_ranking(packet,league,rows)
  const count=all.filter(row=>row.source==='written').length
  el('season').textContent=(league||'读取赛季中')+(matches&&packet.patch?' · PoE 2 '+packet.patch:'')+(mode==='old'?' · 历史资料，不参与本季推荐':'')
  el('status').textContent=busy&&!packet?'正在核对版本与攻略日期…':!league?'等待赛季信息':packet&&!matches?'本季索引属于 '+packet.league+'，当前选择不展示跨赛季攻略。':
   rows.length+' 条匹配 · 本季 '+count+' 篇图文、'+(all.length-count)+' 条视频'+(packet?.checked?' · 检查于 '+date_label(packet.checked):'')
  const problems=Object.keys(packet?.failures||{})
  const warning=error||(problems.length?'部分来源未通过核对，仅显示有效记录。'+(packet.success?'最近采集成功于 '+date_label(packet.success):'等待自动重试。'):
   matches&&league.startsWith('HC ')?'与普通赛季共用攻略，未验证专家模式生存。':'')
  el('warning').hidden=!warning
  el('warning').textContent=warning
  el('grid').innerHTML=rows.slice(0,limit).map(row=>render_guide(row,now)).join('')||(!busy&&matches?'<p class="sg-empty">'+(all.length?'没有匹配项，请调整筛选条件。':'暂无通过赛季和时间核对的攻略，旧版不会补入。')+'</p>':'')
  el('more').hidden=rows.length<=limit
  el('more').textContent='显示更多 · 还有 '+Math.max(0,rows.length-limit)+' 条'
 }
 async function refresh(manual=false){
  if(busy||!get_league())return
  busy=true
  error=''
  render()
  try{
   const response=await fetch('/api/build-guides'+(manual?'?refresh=1':''),{cache:'no-store',signal:AbortSignal.timeout(55000)})
   const next=await response.json()
   if(!response.ok||!Array.isArray(next.rows))throw Error()
   if(manual&&next.checked===packet?.checked)error='刚刚已检查，15 分钟内复用本次结果。'
   packet=next
   checked=Date.now()
   on_rollover?.(next.league,next.leagues)
  }catch{
   error='赛季或攻略源暂时无法访问，恢复后自动重试。'
   if(!packet||Date.now()-packet.checked>=3600000)packet=null
  }finally{busy=false;render()}
 }
 function activate(){
  if(workspace.hidden||mode!=='live')return
  render()
  const waiting=packet?.rows.some(row=>row.share&&!packet.trials?.some(trial=>trial.share===row.share))
  if(!packet||Date.now()-checked>=(waiting?1:15)*60000)refresh()
 }
 panel.querySelectorAll('[data-mode]').forEach(button=>button.onclick=()=>{
  mode=button.dataset.mode
  archive.hidden=mode!=='old'
  el('live').hidden=mode!=='live'
  el('refresh').hidden=mode==='old'
  for(const tab of panel.querySelectorAll('[data-mode]'))tab.setAttribute('aria-pressed',String(tab===button))
  render()
  activate()
 })
 panel.querySelector('.sg-filters').oninput=()=>{limit=12;render()}
 el('refresh').onclick=()=>refresh(true)
 el('more').onclick=()=>{limit+=12;render()}
 document.getElementById('league').addEventListener('change',()=>queueMicrotask(activate))
 const observer=new MutationObserver(activate)
 observer.observe(workspace,{attributes:true,attributeFilter:['hidden']})
 observer.observe(document.getElementById('league'),{childList:true})
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)activate()})
 setInterval(()=>{if(!document.hidden&&!workspace.hidden&&mode==='live')activate()},60000)
 activate()
}
