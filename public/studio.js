(()=>{
 const icons={
 home:'M3 10 12 3l9 7v10H15v-7H9v7H3Z',
 brain:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14M15 15l6 6M7 10h6M10 7v6',
 database:'M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0',
 market:'M3 19V5M3 19H21M6 14l5-6 4 3 6-7',
 watch:'m12 3 2.85 5.85 6.4.95-4.65 4.5 1.1 6.45-5.7-3-5.7 3 1.1-6.45-4.65-4.5 6.4-.95Z',
 builds:'M12 3 3 7l9 4 9-4-9-4ZM3 12l9 4 9-4M3 17l9 4 9-4',
 filter:'M3 5h18l-7 8v6l-4 2v-8Z',
 map:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15M15 6v15',
 boss:'m3 5 5 5 4-7 4 7 5-5-2 12H5ZM6 21h12',
 craft:'m5 21-2-2L14 8l2 2ZM10 5l3-3 9 9-3 3ZM6 5l3-3',
 unid:'M7 4h10l5 6-10 11L2 10Zm-5 6h20M12 21 8 10l4-6 4 6Z',
 radar:'M5 8h15l-4-4M19 16H4l4 4',
 alerts:'M6 9a6 6 0 0 1 12 0c0 6 3 6 3 8H3c0-2 3-2 3-8Zm4 11q2 2 4 0',
 companion:'M8 3v5m8-5v5M5 8h14v3a7 7 0 0 1-14 0ZM12 18v4',
 find:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
 menu:'M3 6h18M3 12h18M3 18h18',close:'m6 6 12 12M6 18 18 6'
 }
 const icon=id=>'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[id]+'"/></svg>'
 const routes=[
 ['home','今日总览','首页 今天刷什么 刷图推荐 角色优先提升 个性化'],
 ['market','市场行情','交易行 价格 搜索 gem 通货'],['watch','我的收藏','自选'],['builds','BD 工作台','角色 构筑 模拟 升级 天赋 pob'],['brain','游戏搜索词','Brain 正则 仓库 筛选 词缀 碑牌'],['filter','掉落过滤器','白底 音效'],
 ['database','装备与机制','资料库 词缀 传奇 宝石 底材 技能 poe2db'],['map','刷图与仓库','异界 碑牌 记账 查价 涂油'],['boss','首领收益','门票 boss 掉率 自刷'],['craft','做装成本','工艺 预算'],['unid','未鉴定估值','传奇 珠宝'],['radar','套利雷达','三角 搬砖'],['alerts','价格提醒','监控 异动'],['companion','插件管理','同步 查价']]
 const shortcuts=[
  ['boss','门票决策','买票 自刷 拿票 回本 首领收益','boss_page=overview'],
  ['boss','首领对比','刷哪个 排名 预算 时薪 买票净利','boss_page=compare'],
  ['boss','收益模拟','连刷 成本 回本 掉率试算 首领模拟','boss_page=sim'],
  ['boss','掉落估值','稀有 奖励 鉴定 首领掉落','boss_page=loot'],
  ['boss','掉率记录','样本 批量导入 掉率数据库 个人记录','boss_page=records'],
  ['boss','Sevira 门票决策','赛季首领','boss_page=overview&boss=sevira'],
  ['builds','我的分析','报告 角色 升级 续航 天赋 PoB2','workspace=results'],
  ['builds','模拟任务','本机 换装 角色模拟 PoB2','workspace=simulate'],
  ['builds','构筑探索','攻略 BD推荐 开荒 造价','workspace=guides'],
  ['builds','装备库','保存 构筑','workspace=library'],
  ['market','重点涨跌','排行榜 行情 涨幅 跌幅 波动','focus=movers'],
  ['market','全市场搜索','查价 物价 历史曲线 传奇 血脉宝石','focus=search']
 ]
 function destination(id,params){
  if(!params)return link(id)
  if(id!=='boss')return '/?'+params+'#'+id
  const search=new URLSearchParams(params)
  if(league())search.set('league',league())
  return '/atlas.html?'+search+'#boss'
 }
 const atlas_page=location.pathname==='/atlas.html'
 const league=()=>document.querySelector('#league:is(select),select[aria-label="异界赛季"]')?.value||new URLSearchParams(location.search).get('league')||localStorage.getItem('poe2-league')||''
 function link(id){
  if(id==='brain')return '/?workspace=brain#builds'
  if(id==='database')return '/database.html'
  if(id==='companion')return '/companion.html'
  if(id==='home')return '/#home'
  if(['market','builds','watch','filter'].includes(id))return '/#'+id
  return atlas_page?'#'+id:'/atlas.html'+(league()?'?league='+encodeURIComponent(league()):'')+'#'+id
 }
 const brand='<a class="studio-brand" href="/#home" aria-label="Atlas 今日总览"><svg viewBox="0 0 40 40" width="36" height="36" fill="none" aria-hidden="true"><defs><linearGradient id="ice" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#dcf2ff"/><stop offset="1" stop-color="#689cff"/></linearGradient></defs><circle cx="20" cy="20" r="15" stroke="#92b6f9" opacity=".58"/><path d="M20 0 36 34 20 24 4 34Z" fill="url(#ice)"/><path d="M20 0v24l16 10Z" fill="#5277de"/><path d="M20 28 24 31 20 40 16 31Z" fill="#b9dfff"/></svg><b>Atlas</b><span>PoE 2</span></a>'
 const shell=document.createElement('div')
 shell.className='studio-shell'
 shell.innerHTML='<header class="studio-mobile"><button aria-label="展开导航">'+icon('menu')+'</button>'+brand.replaceAll('ice','ice_small')+'<button aria-label="查找工具" data-quick>'+icon('find')+'</button></header><div class="studio-shade" hidden></div><aside class="studio-side" aria-label="工具目录">'+brand+'<button class="studio-find" data-quick>'+icon('find')+'查找工具<kbd>⌘ K</kbd></button><nav aria-label="主导航">'+routes.map(([id,label],i)=>(i===0?'<small>工作区</small>':id==='map'?'<small>异界工具</small>':id==='companion'?'<small>本机</small>':'')+'<a data-route="'+id+'" href="'+link(id)+'">'+icon(id)+label+'</a>').join('')+'</nav><div class="studio-bottom"><i></i>私人工作区</div></aside><dialog class="studio-palette" aria-label="快捷导航"><div>'+icon('find')+'<input placeholder="搜索功能，例如 掉率、我的分析、涨跌" aria-label="搜索工具或功能"><button aria-label="关闭">'+icon('close')+'</button></div><section></section></dialog>'
 document.body.prepend(shell)
 const side=shell.querySelector('aside'),shade=shell.querySelector('.studio-shade'),menu=shell.querySelector('.studio-mobile button')
 const mobile=matchMedia('(max-width: 990px)')
 function drawer(open){
  shell.classList.toggle('is-open',open);shade.hidden=!open;side.inert=mobile.matches&&!open
  menu.setAttribute('aria-expanded',String(open))
  if(open)side.querySelector('[aria-current]')?.focus()
 }
 mobile.addEventListener('change',()=>drawer(false));drawer(false)
 shade.onclick=()=>drawer(false);menu.onclick=()=>drawer(true)
 const palette=shell.querySelector('dialog'),query=palette.querySelector('input'),list=palette.querySelector('section')
 function current(){
  const id=location.hash==='#builds'&&document.querySelector('[data-workspace-tab=brain][aria-pressed=true]')?'brain':location.pathname==='/database.html'?'database':location.pathname==='/companion.html'?'companion':location.hash.slice(1)||(atlas_page?'map':'home')
  for(const a of side.querySelectorAll('[data-route]')){
   a.href=link(a.dataset.route)
   if(a.dataset.route===id){a.setAttribute('aria-current','page');document.title=a.textContent+' · Atlas'}
   else a.removeAttribute('aria-current')
  }
 }
 document.addEventListener('click',event=>{if(event.target.closest('[data-workspace-tab]'))queueMicrotask(current)})
 current();window.addEventListener('hashchange',()=>{current();window.scrollTo(0,0)})
 const selector=shell.ownerDocument.querySelector('#league')
 if(selector){selector.addEventListener('change',current);new MutationObserver(current).observe(selector,{childList:true})}
 function matches(){
  const terms=query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const sections=new Map(routes.map(([id,label])=>[id,label]))
  function render_links(rows){
   return rows.map(([id,title,,params])=>'<a href="'+destination(id,params)+'">'+icon(id)+title+(params?'<small>'+sections.get(id)+' ↗</small>':'')+'</a>').join('')
  }
  if(!terms.length){
   const quick_links=shortcuts.filter(row=>['首领对比','我的分析','全市场搜索','重点涨跌'].includes(row[1]))
   list.innerHTML='<h3>常用入口</h3>'+render_links(quick_links)+'<h3>全部工具</h3>'+render_links(routes)
  }else{
   const matches_title=row=>terms.every(term=>row[1].toLowerCase().includes(term))
   const results=[...shortcuts,...routes].filter(row=>{
    const tokens=[row[0],row[1],row[2],sections.get(row[0])].join(' ').toLowerCase()
    return terms.every(term=>tokens.includes(term))
   }).sort((left,right)=>Number(matches_title(right))-Number(matches_title(left)))
   list.innerHTML=render_links(results)||'<p>没有找到该功能，试试「门票」或「模拟」。</p>'
  }
  list.scrollTop=0
 }
 function quick(){drawer(false);query.value='';matches();palette.showModal();query.focus()}
 for(const button of shell.querySelectorAll('[data-quick]'))button.onclick=quick
 palette.querySelector('button').onclick=()=>palette.close()
 if(!navigator.platform.includes('Mac'))side.querySelector('kbd').textContent='Ctrl K'
 query.oninput=matches
 palette.onkeydown=event=>{
  const target=document.activeElement
  if(event.isComposing)return
  if(event.key==='Enter'&&target===query){event.preventDefault();list.querySelector('a')?.click()}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
   event.preventDefault()
   const options=[query,...list.querySelectorAll('a')]
   options[(options.indexOf(target)+(event.key==='ArrowUp'?-1:1)+options.length)%options.length].focus()
  }
 }
 shell.addEventListener('click',event=>{
  const a=event.target.closest('a')
  if(!a)return
  if(a.dataset.route)a.href=link(a.dataset.route)
  drawer(false);palette.close()
  if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return
  const url=new URL(a.href)
  if(url.pathname===location.pathname&&url.hash===(location.hash||(atlas_page?'#map':'#home'))){
   const panel=url.searchParams.get('workspace')
   const focus=url.searchParams.get('focus')
   if(panel&&url.hash==='#builds'&&['results','simulate','guides','brain','library'].includes(panel)){
    const tab=document.querySelector('.workspace-nav [data-workspace-tab="'+panel+'"]')
    if(tab){event.preventDefault();tab.click();window.scrollTo(0,0);return}
   }
   if(focus&&url.hash==='#market'){
    event.preventDefault();window.dispatchEvent(new CustomEvent('market-focus',{detail:focus}));return
   }
   if(url.hash==='#boss'&&url.searchParams.has('boss_page')&&document.querySelector('#boss-navigation')){
    event.preventDefault();window.dispatchEvent(new CustomEvent('boss-focus',{detail:url.search}));return
   }
  }
  if(a.href===location.href)window.scrollTo(0,0)
 })
 window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&shell.classList.contains('is-open')){drawer(false);menu.focus()}
  if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
   event.preventDefault();quick()
  }
 })
})()
