import {render_directions,render_decisions,render_boss,render_recovery,decision_guard,rerank_decisions} from './decisions.js';
import {upgrade_diagnosis} from './advisor.js';
import {mount_passive_tree} from './passive-tree.js';
import {init_economy_filter} from './economy-filter-ui.js';
import {init_brain_tools} from './brain-tools.js';
import {init_workbench,show_workspace,report_bookmark,report_navigation,report_label,select_report_rows,resolve_report} from './workbench.js';
import {init_auto_pob} from './auto-pob.js';
import {init_build_catalog,render_catalog_evidence} from './build-catalog.js';
import {validate_report,render_report,render_character_health} from './advisor.js';
import {render_brain_audit} from './brain-audit.js';
const $ = id => document.getElementById(id);
const categories = {
 Currency:'通货', Fragments:'碎片', Abyss:'深渊', UncutGems:'未切割宝石', LineageSupportGems:'血脉宝石（传承辅助）',
 Essences:'精华', SoulCores:'灵魂核心', Idols:'神像', Runes:'符文', Ritual:'预兆', Expedition:'探险',
 Delirium:'谵妄', Breach:'催化剂', Verisium:'Verisium', Forgemarks:'锻印与血印', UniqueWeapons:'暗金武器', UniqueArmours:'暗金防具',
 UniqueAccessories:'暗金首饰', UniqueFlasks:'暗金药剂', UniqueCharms:'暗金护符', UniqueJewels:'暗金珠宝',
 UniqueSanctumRelics:'暗金圣物', UniqueTablets:'暗金石板', PrecursorTablets:'先驱石板'
};
let last_category='Currency',history_unavailable=false;
const all_market='AllMarket';
const allUniques = 'AllUniques';
const currencyNames = {divine:'神圣石',exalted:'崇高石',chaos:'混沌石',mirror:'卡兰德之镜',alch:'炼金石',vaal:'瓦尔宝珠',annul:'无效石',regal:'富豪石',chance:'机会石',gcp:'宝石匠的棱镜'};
const units = {divine:'神圣石',exalted:'崇高石',chaos:'混沌石'};
const unique = type => type.startsWith('Unique') || type === 'PrecursorTablets';
const e = value => String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:5});
const signed = new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2,signDisplay:'exceptZero'});
const date = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const fmt = n => Number.isFinite(n) ? number.format(n) : '—';
const pct = n => Number.isFinite(n) ? signed.format(n)+'%' : '—';
const tone = n => n>0?'up':n<0?'down':'flat';
const group = new Intl.Collator('zh-CN',{numeric:true});
const state = {view:'market', league:'', leagues:[], category:'Currency', books:new Map(), records:new Map(), rows:[], limit:45, run:0, recordError:'', loadedRecords:false};
const key = (...parts) => JSON.stringify(parts);
const readKey = (kind,id) => key(kind,id);
const quoteKey = (league,row) => key(league,row.type,row.id);
const records = kind => [...state.records.values()].filter(row=>row.kind===kind);

async function api(path, options) {
 const response = await fetch(path,options);
 const data = await response.json().catch(()=>null);
 if (!response.ok || !data) throw new Error(data?.error || '站点暂时无法读取数据');
 return data;
}
async function save(kind,id,value) {
 const params = new URLSearchParams({kind,id});
 await api('/api/records?'+params,{method:value?'PUT':'DELETE',headers:{'Content-Type':'application/json'},body:value?JSON.stringify(value):undefined});
 const recordKey = readKey(kind,id);
 if (value) state.records.set(recordKey,{kind,id,value}); else state.records.delete(recordKey);
}
function tell(message) {
 $('toast').textContent=message;
 $('toast').hidden=false;
 clearTimeout(tell.timer);
 tell.timer=setTimeout(()=>$('toast').hidden=true,3600);
}
function safeUrl(value, trade=false) {
 try {
  const url=new URL(value);
  if (!['https:','http:'].includes(url.protocol) || url.username || url.password) return '';
  if (trade && (url.origin!=='https://www.pathofexile.com' || !url.pathname.startsWith('/trade2/'))) return '';
  return url.href;
 } catch {return '';}
}
function art(value) {
 try {
  const url = new URL(value,'https://web.poecdn.com');
  if(url.origin==='https://assets.poe.ninja'&&!url.username&&!url.password&&url.pathname.startsWith('/poe2/items/')&&/\.(webp|png)$/i.test(url.pathname))return url.href;
  return ['https://poe.ninja','https://web.poecdn.com'].includes(url.origin) && url.pathname.startsWith('/gen/image/') ? url.href : '';
 } catch {return '';}
}
function tradeUrl(league,item) {
 const url = new URL('https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league));
 if (!item?.name || item.type === 'PrecursorTablets'){url.searchParams.set('q',JSON.stringify({query:{status:{option:'securable'}},sort:{price:'asc'}}));return url.href;}
 const filters = {};
 if (item.corrupted === true || item.corrupted === false) filters.misc_filters={filters:{corrupted:{option:String(item.corrupted)}}};
 const query={status:{option:'securable'},name:item.name,stats:[{type:'and',filters:[]}],filters};
 if (item.base) query.type=item.base;
 url.searchParams.set('q',JSON.stringify({query,sort:{price:'asc'}}));
 return url.href;
}
function link(url,label) {
 return url ? '<a target="_blank" rel="noopener noreferrer" href="'+e(url)+'">'+e(label)+'</a>' : '';
}
function normalize(type,result) {
 const {data,fetchedAt}=result;
 const unit=data.core?.primary?hUnit(data.core.primary):'参考通货';
 const meta=new Map([...(data.core?.items??[]),...(data.items??[])].map(item=>[item.id,item]));
 const rows = data.lines.map(line=>{
  const isItem=unique(type);
  const id=String((isItem ? line.detailsId??line.itemId??line.id : line.id)??'');
  const item=meta.get(line.id);
  const name=line.name??item?.name??id;
  const trend=line.sparkLine??line.sparkline;
  return {id,type,name,primary_quote:!isItem&&line.id===data.core?.primary,cn:isItem?'':currencyNames[id],base:line.baseType,variant:line.variant,
   corrupted:line.corrupted,icon:art(line.icon??item?.image),unit,
   exalted_price:data.core?.primary==='divine'&&Number.isFinite(data.core?.rates?.exalted)&&data.core.rates.exalted>0&&Number.isFinite(line.primaryValue)&&line.primaryValue>0?line.primaryValue*data.core.rates.exalted:null,
   price:Number.isFinite(line.primaryValue)&&line.primaryValue>0?line.primaryValue:null,
   activity:isItem?line.listingCount:line.volumePrimaryValue, change:trend?.totalChange,samples:trend?.data??[],
   pair:line.maxVolumeCurrency?hUnit(line.maxVolumeCurrency):'', fetchedAt};
 }).filter(row=>row.id);
 return {rows,fetchedAt,rates:data.core?.rates??{},unit};
}
function hUnit(id) { return units[id]??id; }
async function book(league,type) {
 const id=key(league,type);
 const existing=state.books.get(id);
 if (existing?.promise) return existing.promise;
 if (existing?.data && Date.now()-existing.saved<300000) return existing.data;
 const promise=api('/api/market?'+new URLSearchParams({league,type})).then(result=>{
  const data=normalize(type,result);
  save_market_snapshot(league,type,data).catch(()=>{history_unavailable=true;});
  state.books.set(id,{data,saved:Date.now()});
  return data;
 }).catch(error=>{state.books.delete(id);throw error;});
 state.books.set(id,{promise});
 return promise;
}
async function books(league,types) {
 const results=[];
 for(let i=0;i<types.length;i+=2) {
  results.push(...await Promise.allSettled(types.slice(i,i+2).map(type=>book(league,type))));
 }
 return results;
}
function sprite(row) {
 return row.icon?'<img src="'+e(row.icon)+'" alt="" loading="lazy">':'<span class="icon-placeholder"></span>';
}
function itemName(row) {
 return '<div class="item">'+sprite(row)+'<div><b>'+e(row.cn||row.name)+'</b><small>'+e([row.cn?row.name:row.base,row.variant,row.corrupted?'已腐化':''].filter(Boolean).join(' · ')||categories[row.type])+'</small></div></div>';
}
function spark(row) {
 const samples=row.samples.slice(0,80);
 const valid=samples.filter(Number.isFinite);
 if(valid.length<2)return '<span class="flat">—</span>';
 const min=Math.min(0,...valid), max=Math.max(0,...valid);
 const y=value=>24-21*(value-min)/(max-min||1);
 const x=i=>2+96*i/(samples.length-1);
 const parts=[];
 let points=[];
 for(let i=0;i<=samples.length;i++){
  if(Number.isFinite(samples[i])){points.push([x(i).toFixed(1),y(samples[i]).toFixed(1)]);continue;}
  if(points.length===1)parts.push('<circle cx="'+points[0][0]+'" cy="'+points[0][1]+'" r="1.5"/>');
  if(points.length>1)parts.push('<polyline points="'+points.map(p=>p.join(',')).join(' ')+'"/>');
  points=[];
 }
 return '<svg class="spark '+tone(row.change)+'" viewBox="0 0 100 27" role="img" aria-label="近期价格趋势 '+e(pct(row.change))+'"><line x1="1" x2="99" y1="'+y(0)+'" y2="'+y(0)+'"/>'+parts.join('')+'</svg>';
}
function compareValue(a,b,k,asc=false) {
 const av=a[k],bv=b[k];
 if(!Number.isFinite(av))return Number.isFinite(bv)?1:0;
 if(!Number.isFinite(bv))return -1;
 return asc?av-bv:bv-av;
}
let health_timer
async function load_collection_health(league,run){
 const panel=$('collection_health')
 clearTimeout(health_timer)
 if(!panel||!league||state.view!=='market')return
 if(panel.dataset.league!==league){panel.dataset.league=league;panel.textContent='核对云端采集记录…'}
 const current=()=>run===dashboard_run&&league===state.league&&state.view==='market'
 let delay=300000
 try{
  const data=await api('/api/hourly/health?'+new URLSearchParams({league}))
  if(!current()||data.league!==league)return
  const labels={complete:'完整',missing:'整点缺失',partial:'部分缺类',unverified:'写入待核验',running:'正在采集',waiting:'等待本小时采集'}
  const source={schedule:'云端任务',helper:'助手补采',dashboard:'页面补采'}
  const issues={blocked:'来源限流或拒绝',upstream:'来源异常',empty:'没有有效报价',wrong_league:'赛季不符',timeout:'请求超时',stale:'时间不符'}
  const format=id=>new Date(id*3600000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',hour12:false})
  const slots=data.slots,latest=slots.at(-1),open=panel.querySelector('details')?.open
  if(!data.time&&!latest?.run){panel.textContent='本赛季尚无云端记录，自动采集仅覆盖当前普通挑战赛季。';return}
  const attention=slots.filter(row=>['missing','partial','unverified'].includes(row.state)||row.run?.recovered?.length||row.run?.attempt>1).reverse()
  if(latest.state!=='complete')delay=60000
  const describe=row=>{
   const info=row.run
   const missing=row.missing.length===(row.expected??data.total)?'':row.missing.map(type=>(categories[type]||type)+(info?.errors?.[type]?'（'+issues[info.errors[type]]+'）':'')).join('、')
   const recovered=info?.recovered?.length?'恢复 '+info.recovered.map(type=>categories[type]||type).join('、'):''
   const progress=info?[source[info.trigger],info.attempt+' 次触发',info.reason].filter(Boolean).join(' · '):row.state==='missing'?'未找到采集记录':''
   return [format(row.id),labels[row.state],progress,missing,recovered].filter(Boolean).join(' · ')
  }
  const health={ok:'采集正常',late:'更新延迟',partial:'本小时待补采',gaps:'历史有缺口',empty:'等待首次写入'}
  const next=slots.map(row=>'<i data-state="'+e(row.state)+'" title="'+e(describe(row))+'"></i>').join('')
  panel.innerHTML='<header><strong>采集健康度 · '+e(health[data.health])+'</strong><span>近 '+data.expected+' 个应采小时 · 完整 '+data.complete+' · 缺失 '+data.missing_hours+' · 不完整 '+data.partial_hours+' · 恢复 '+data.recovered+' 个分类</span><button type="button" id="check_collection">重新检查</button></header>'+
   '<div class="health-strip" aria-hidden="true">'+next+'</div><div class="health-caption"><span>'+e(format(slots[0].id))+' 起 · 本地时间</span><span>本小时 '+e(labels[latest.state])+' · '+(data.total-latest.missing.length)+' / '+data.total+' 类</span></div>'+
   '<details'+(open?' open':'')+'><summary>异常与重试明细 · '+attention.length+' 个时段</summary><p>每小时第 15 分钟计划采集。超过 20 分钟后，在线页面或助手可触发当小时补采。过去的缺口保留，不用当前价格回填。</p>'+
   attention.map(row=>'<p>'+e(describe(row))+'</p>').join('')+'</details>'
  $('check_collection').onclick=()=>{load_hourly(league,run);load_collection_health(league,run)}
 }catch{if(current())panel.textContent='采集健康度暂时无法核实，稍后自动重试。';delay=60000}
 finally{if(current())health_timer=setTimeout(()=>{if(current()){load_hourly(league,run);load_collection_health(league,run)}},delay)}
}

function saved_mover_window(){
 try{
  const value=sessionStorage.getItem('market-mover-window')
  if(['0','1','4','24'].includes(value))return Number(value)
 }catch{}
 return 4
}
let history_db,hourly_status,market_comparisons,mover_window=saved_mover_window(),recent_market='',hourly_request=0;
async function load_hourly(league,run){
 const panel=$('hourly_status'),request_id=++hourly_request;
 load_mover_windows(league,run,request_id);
 hourly_status=null;
 panel.textContent='正在读取云端快照…';
 try{
  const status=await api('/api/hourly/status?'+new URLSearchParams({league}));
  if(run!==dashboard_run||league!==state.league||request_id!==hourly_request)return;
  if(!status.time){panel.textContent='此赛季暂无服务器记录，自动采集覆盖当前普通挑战赛季。';return;}
  const stale=Date.now()-status.time>5400000;
  if(!stale)hourly_status=status;
  const list=(items)=>items.map(row=>'<button type="button" data-market-category="'+e(row.type)+'" data-market-item="'+e(row.name)+'">'+e(row.name)+' · '+e(categories[row.type])+' · '+e(fmt(row.price))+' '+e(hUnit(row.unit))+' · '+(unique(row.type)?e(fmt(row.activity))+' 单':'成交额 '+e(fmt(row.activity))+' '+e(hUnit(row.unit)))+(Number.isFinite(row.change)?' · '+e(pct(row.change)):'')+(row.weak?' · 样本偏弱':'')+'</button>').join('');
  panel.innerHTML='<strong>'+(stale?'快照已过期 · 暂停预警':'云端行情 · 每小时更新')+'</strong> · '+e(date.format(new Date(status.time)))+' · '+status.count+' 项'+(status.missing.length?' · 缺少 '+e(status.missing.map(type=>categories[type]).join('、')):'')+
   (stale?'':'<details><summary>'+(status.compared?status.compared+' 项可比 · '+status.alert_count+' 项异常涨跌':'严格一小时可比项为 0 · 请查看下方分时涨跌')+' · '+status.thin_count+' 项低流动性</summary><p>预警按原报价单位比较，要求间隔 45–75 分钟且变动至少 20%。暗金等挂单少于 5 单，或通货类成交额低于 10 个计价单位，标为低流动性。缺少流动性数据 '+status.unknown+' 项。每组最多列出 20 项。</p>'+list(status.alerts)+'<h4>低流动性样本</h4>'+list(status.thin)+'</details>');
  if(state.rows.length)renderRows();
 }catch{if(run===dashboard_run&&request_id===hourly_request)panel.textContent='云端快照暂不可用，仍可查看实时行情。';}
}
function cloud_identity(row){
 const unit=Object.keys(units).find(code=>units[code]===row.unit)||row.unit;
 return history_key({...row,unit});
}
function hourly_badge(row){
 const flags=hourly_status?.league===state.league&&hourly_status.flags?.[JSON.stringify([row.type,cloud_identity(row)])];
 if(!flags)return '';
 return '<small class="market_conversion">'+(flags[0]?'低流动性 ':flags[2]?'弱样本 ':'')+(Number.isFinite(flags[1])?'小时异动 '+e(pct(flags[1])):'')+'</small>';
}
function market_db(){
 if(!history_db)history_db=new Promise((resolve,reject)=>{
  const request=indexedDB.open('atlas-market-snapshots',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('prices',{keyPath:['league','type','hour']});
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
 });
 return history_db;
}
function history_key(row){return key(row.id,row.base||'',row.variant||'',row.corrupted??null,row.unit);}
async function save_market_snapshot(league,type,data){
 const time=Date.parse(data.fetchedAt);
 if(!Number.isFinite(time)||!data.rows.length)return;
 const db=await market_db();
 const hour=Math.floor(time/3600000);
 const prices=Object.fromEntries(data.rows.filter(row=>row.price>0).map(row=>[history_key(row),row.price]));
 const tx=db.transaction('prices','readwrite');
 const store=tx.objectStore('prices');
 const check=store.get([league,type,hour]);
 check.onsuccess=()=>{if(!check.result||check.result.time<time)store.put({league,type,time,hour,prices});};
 if(hour>=720)store.delete(IDBKeyRange.bound([league,type,0],[league,type,hour-720]));
 return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
}
async function price_history(league,row){
 const db=await market_db();
 const range=IDBKeyRange.bound([league,row.type,Math.floor(Date.now()/3600000)-719],[league,row.type,Infinity]);
 const request=db.transaction('prices').objectStore('prices').openCursor(range);
 const points=[],id=history_key(row);
 return new Promise((resolve,reject)=>{
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{
   const cursor=request.result;
   if(!cursor){resolve(points);return;}
   const {time,prices}=cursor.value;
   if(prices[id]>0)points.push({time,value:prices[id]});
   cursor.continue();
  };
 });
}
function estimated_points(row){
 if(row.primary_quote||!Array.isArray(row.samples))return [];
 const last=row.samples.at(-1);
 if(!(row.price>0)||!Number.isFinite(last)||last<=-100||!Number.isFinite(row.change)||Math.abs(last-row.change)>0.05)return [];
 return row.samples.map((delta,time)=>Number.isFinite(delta)&&delta>-100?{time,value:row.price*(100+delta)/(100+last)}:null).filter(Boolean);
}
async function open_price_history(league,row,comparison=null){
 const dialog=document.createElement('dialog');
 dialog.className='history_sheet';
 dialog.innerHTML='<form method="dialog"><button aria-label="关闭">关闭 ×</button></form><small>'+e(league)+' · '+e(categories[row.type])+'</small><h2>'+e([row.cn||row.name,row.base,row.variant].filter(Boolean).join(' · '))+'</h2><p>当前报价 '+e(row.price?fmt(row.price)+' '+row.unit:'暂无')+'</p><div class="history_tabs"><button data-hours="0">近期估算</button><button data-hours="24">24 小时</button><button data-hours="168">7 天</button><button data-hours="720">30 天</button></div><div class="history_plot"></div><p class="history_tip" aria-live="polite"></p><small class="history_note"></small>';
 if(comparison){
  dialog.querySelector('.history_tabs').innerHTML='<button data-hours="6">6 小时</button><button data-hours="24">24 小时</button><button data-hours="48">48 小时</button>'
  const stamp=time=>new Date(time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
  dialog.querySelector('p').textContent=stamp(comparison.start)+'  '+fmt(comparison.previous)+' EX → '+stamp(comparison.time)+'  '+fmt(comparison.price)+' EX  ·  '+pct(comparison.change)
 }
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 const plot=dialog.querySelector('.history_plot'),tip=dialog.querySelector('.history_tip');
 let points=[],loading=true,period=0,cloud_count=0,cloud_error=false;
 const draw=hours=>{
  period=hours;
  for(const button of dialog.querySelectorAll('[data-hours]'))button.setAttribute('aria-pressed',String(Number(button.dataset.hours)===hours));
  const data=hours?points.filter(point=>point.time>=Date.now()-hours*3600000):estimated_points(row);
  dialog.querySelector('.history_note').textContent=hours?(cloud_error?'服务器历史暂不可用。':'服务器近 30 天 '+cloud_count+' 条。')+'同小时优先使用服务器记录，本机快照补缺，缺口不连线。'+(history_unavailable?' 浏览器存储不可用，记录可能不完整。':''):'根据 poe.ninja 近期相对涨跌和当前报价反推，仅表示趋势。横轴是样本顺序，无准确日期。';
  if(comparison)dialog.querySelector('.history_note').textContent=cloud_error?'服务器历史暂不可用。':'仅使用本赛季云端快照，按每个时点的汇率折算为 EX。缺失小时不连线。'
  tip.textContent='';
  if(!data.length){plot.textContent=!hours&&row.primary_quote?'计价通货对自身的报价为 1，无法按涨跌反推价格。':hours&&loading?'正在读取…':hours?'该时段没有已保存的报价。':'来源缺少可反推的走势，请查看本地快照。';return;}
  const values=data.map(point=>point.value),lo=Math.min(...values),hi=Math.max(...values);
  const first=data[0].time,last=data.at(-1).time;
  const x=point=>first===last?300:14+572*(point.time-first)/(last-first);
  const y=point=>hi===lo?90:164-148*(point.value-lo)/(hi-lo);
  const label=point=>hours?new Date(point.time).toLocaleString('zh-CN'):'样本 '+(point.time+1);
  const path=data.map((point,index)=>(index&&(!comparison||Math.floor(point.time/3600000)-Math.floor(data[index-1].time/3600000)===1)&&point.time-data[index-1].time<=(hours?5400000:1)?'L':'M')+x(point)+' '+y(point)).join(' ');
  plot.innerHTML='<p>'+data.length+' 个点　低 '+fmt(lo)+'　高 '+fmt(hi)+' '+e(row.unit)+'</p><svg viewBox="0 0 600 180" role="img" aria-label="价格曲线"><path d="'+path+'" stroke="currentColor" stroke-width="2" fill="none"/>'+data.map(point=>'<circle cx="'+x(point)+'" cy="'+y(point)+'" r="'+(data.length>80?1.6:4)+'" fill="currentColor"/>').join('')+'<circle data-focus r="6" fill="#efb95a"/></svg><div><small>'+e(label(data[0]))+'</small><small>'+e(data.length===1?'':label(data.at(-1)))+'</small></div>';
  const svg=plot.querySelector('svg');
  const focus=point=>{const dot=svg.querySelector('[data-focus]');dot.setAttribute('cx',x(point));dot.setAttribute('cy',y(point));tip.textContent=label(point)+' · '+(hours?'':'估算 ')+fmt(point.value)+' '+row.unit;};
  focus(data.at(-1));
  svg.onpointermove=svg.onpointerdown=event=>{
   const rect=svg.getBoundingClientRect(),at=(event.clientX-rect.left)*600/rect.width;
   focus(data.reduce((best,point)=>Math.abs(x(point)-at)<Math.abs(x(best)-at)?point:best));
  };
 };
 for(const button of dialog.querySelectorAll('[data-hours]'))button.onclick=()=>draw(Number(button.dataset.hours));
 if(comparison){
  draw(comparison.hours===24?48:comparison.hours===4?24:6)
  try{
   const packet=await api('/api/hourly/history?'+new URLSearchParams({league,type:row.type,identity:comparison.identity,format:'ex'}))
   if(packet.league!==league||packet.type!==row.type||packet.identity!==comparison.identity||!Array.isArray(packet.rows))throw Error()
   points=packet.rows
  }catch{cloud_error=true}
  loading=false
  if(dialog.isConnected)draw(period)
  return
 }
 draw(estimated_points(row).length>1?0:168);
 const [local,cloud]=await Promise.all([
  price_history(league,row).catch(()=>{history_unavailable=true;return [];}),
  api('/api/hourly/history?'+new URLSearchParams({league,type:row.type,identity:cloud_identity(row)})).catch(()=>{cloud_error=true;return [];})
 ]);
 cloud_count=cloud.length;
 points=[...new Map([...local,...cloud].map(point=>[Math.floor(point.time/3600000),point])).values()].sort((a,b)=>a.time-b.time);
 loading=false;if(dialog.isConnected)draw(period);
}
function gem_query(value){
 const match=value.trim().match(/^(?:血脉(?:辅助)?(?:宝石)?|传承(?:辅助)?(?:宝石)?|lineage(?: support gems?)?\b|bloodline\b)\s*/i);
 return match?value.trim().slice(match[0].length).trim():null;
}
function market_key(value){
 return String(value??'').toLowerCase().replace(/['’‘_-]/g,'').replace(/\s+/g,'');
}
function renderRows() {
 const raw_query=$('query').value.trim();
 const gem_term=gem_query(raw_query);
 const query=(gem_term??raw_query).split(/\s+/).map(market_key).filter(Boolean);
 const direction=$('direction').value, sort=$('sort').value;
 const visible=state.rows.filter(row=>
  (gem_term===null||row.type==="LineageSupportGems")&&query.every(term=>[row.name,row.cn,row.base,row.variant,row.id,categories[row.type],row.type].some(value=>market_key(value).includes(term))) &&
  (direction==='all'||direction===tone(row.change)));
 visible.sort((a,b)=>{
  if(state.category===all_market&&state.view==='market'&&query.length){
   const exact=row=>[row.cn,row.name,row.id].some(value=>market_key(value)===query.join(''));
   if(exact(a)!==exact(b))return Number(exact(b))-Number(exact(a));
  }
  if(sort==='name')return group.compare(a.cn||a.name,b.cn||b.name);
  if(sort==='gain'||sort==='loss')return compareValue(a,b,'change',sort==='loss');
  if((state.view==='watch'||state.category===all_market&&sort==='activity') && (a.type!==b.type || a.unit!==b.unit))return group.compare(a.type+a.unit,b.type+b.unit);
  return compareValue(a,b,sort==='price'?'price':'activity');
 });
 $('count').textContent=visible.length+' 项';
 $('tableScroll').hidden=!visible.length;
 $('rows').innerHTML=visible.slice(0,state.limit).map(row=>{
  const id=quoteKey(state.league,row);
  const saved=state.records.has(readKey('favorite',id));
  const isItem=unique(row.type);
  const activity=fmt(row.activity)+(Number.isFinite(row.activity)?isItem?' 单':' '+row.unit:'');
  const action=isItem?link(tradeUrl(state.league,row),row.type==='PrecursorTablets'?'交易站':'查挂单'):'';
  const db_link=(['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueJewels','UniqueCharms','UniqueFlasks','LineageSupportGems'].includes(row.type))?'<a href="/database.html?'+e(new URLSearchParams({kind:isItem?'unique':'support',q:row.name}).toString())+'">资料</a>':'';
  const add=isItem&&row.type!=='PrecursorTablets'?'<button type="button" data-add-gear="'+e(id)+'">加入 BD</button>':'';
  return '<tr><td>'+itemName(row)+hourly_badge(row)+(state.category===all_market&&row.base?'<small>'+e(categories[row.type])+'</small>':'')+'</td><td>'+e(row.price===null?'暂无报价':fmt(row.price)+' '+row.unit)+(Number.isFinite(row.exalted_price)?'<small class="market_conversion">≈ '+e(fmt(row.exalted_price))+' 崇高石</small>':'')+'</td><td>'+e(activity)+'</td><td class="'+tone(row.change)+'">'+e(pct(row.change))+(row.pair?' <small class="flat">/ '+e(row.pair)+'</small>':'')+'</td><td>'+'<button class="price_curve" data-curve="'+e(id)+'" aria-label="查看价格历史 '+e(row.name)+'">'+spark(row)+'<small>价格历史</small></button></td><td><div class="actions"><button type="button" class="star" data-favorite="'+e(id)+'" aria-pressed="'+saved+'" aria-label="'+(saved?'取消收藏':'收藏')+e(row.name)+'">'+(saved?'★':'☆')+'</button>' +action+db_link+add+'</div></td></tr>';
 }).join('');
 if(state.rows.length)$('marketStatus').textContent=visible.length?(state.marketWarning||''):(state.marketWarning||'')+' 没有符合当前筛选的物品。';
 $('more').hidden=visible.length<=state.limit;
}
function renderAnalysis(bookData) {
 const trend=state.rows.filter(row=>Number.isFinite(row.change));
 const rises=trend.filter(row=>row.change>0).sort((a,b)=>b.change-a.change);
 const falls=trend.filter(row=>row.change<0).sort((a,b)=>a.change-b.change);
 const steady=trend.length-rises.length-falls.length;
 const isItem=(state.category===allUniques||unique(state.category)) && state.view==='market';
 const tracked=state.view==='watch';
 const name=row=>row.cn||row.name;
 function metric(label,row) {
  if(!row)return '<div class="metric"><small>'+label+'</small><strong>—</strong><div>暂无对应走势</div></div>';
  let detail=fmt(row.activity)+(unique(row.type)?' 挂单':' '+row.unit+' 成交额');
  if(row.pair)detail+=' · 对 '+row.pair;
  return '<div class="metric"><small>'+label+'</small><strong>'+e(name(row))+'</strong><div><b class="'+tone(row.change)+'">'+e(pct(row.change))+'</b> · '+e(detail)+'</div></div>';
 }
 let stats=trend.length?rises.length+' 涨 / '+falls.length+' 跌 / '+steady+' 平':'暂无走势数据';
 let caption=trend.length+' / '+state.rows.length+' 项有走势';
 if(!tracked&&state.category==='Currency'&&Number.isFinite(bookData?.rates?.exalted)&&bookData.unit==='神圣石')
  caption+=' · 1 神圣石 ≈ '+fmt(bookData.rates.exalted)+' 崇高石';
 $('metrics').innerHTML='<div class="metric"><small>'+ (tracked?'收藏涨跌分布':'分类涨跌分布')+'</small><strong>'+e(stats)+'</strong><div>'+e(caption)+'</div></div>'+metric('领涨',rises[0])+metric('领跌',falls[0]);
 let insight='等待足够的行情样本。';
 if(trend.length){
  const skew=rises.length===falls.length?'上涨与下跌数量相同':rises.length>falls.length?'上涨品种多于下跌品种':'下跌品种多于上涨品种';
  const basis=tracked?'收藏包含不同类型。通货按主成交对计算涨跌，暗金走势来自挂单估价。':isItem?'涨跌来自挂单参考价，挂单数反映报价样本数量。':'通货涨跌按各品种成交量最大的交易对计算，表中参考价以该赛季基准通货显示。';
  const leaders=[rises[0],falls[0]].filter(Boolean);
  const active=leaders.filter(row=>unique(row.type)&&Number.isFinite(row.activity)&&row.activity<5);
  const currencyLeaders=leaders.filter(row=>!unique(row.type)&&Number.isFinite(row.activity));
  const thinner=currencyLeaders.length===2 && Math.min(...currencyLeaders.map(row=>row.activity)) < Math.max(...currencyLeaders.map(row=>row.activity))/5 ?
    currencyLeaders.reduce((a,b)=>a.activity<b.activity?a:b) : null;
  const topListings=leaders.filter(row=>unique(row.type)&&Number.isFinite(row.activity)&&row.activity>=5);
  const context=leaders.length ? leaders.map(row=>name(row)+' '+pct(row.change)).join('、')+'。' : '';
  const liquidity=active.length ? active.map(name).join('、')+'的参考价由少于 5 个挂单支撑，极端涨跌容易受个别报价影响。' :
   thinner ? name(thinner)+'的成交额明显低于另一端的领跑品种，宜结合成交额看涨跌。' :
   topListings.length ? '可点开挂单，核对装备变体和实际报价。' : '';
  insight='当前样本中，'+skew+'。'+context+liquidity+basis;
 }
 $('analysis').innerHTML='<strong>行情分析</strong>'+e(insight);
}
async function loadMarket() {
 const run=++state.run, league=state.league, type=state.category, watch=state.view==='watch';
 if(!watch&&type!==all_market)last_category=type;
 if(!watch)$('query').placeholder=$('search_scope').checked?'全市场搜索 · 名称、底材或分类':'仅搜索当前分类';else $('query').placeholder='搜索我的收藏';
 if(type===all_market)$('search_scope').checked=true;
 state.rows=[];
 state.marketWarning='';
 $('stamp').textContent='';
 $('marketStatus').textContent=state.recordError&&watch?state.recordError:'正在读取行情…';
 $('gem_shortcuts').hidden=watch;
 $('search_scope').hidden=watch;
 for(const node of $('gem_shortcuts').querySelectorAll('button'))node.setAttribute('aria-pressed',String(node.dataset.marketCategory===type));
 for(const node of $('dashboard_sectors').querySelectorAll('[data-market-category]'))node.setAttribute('aria-pressed',String(node.dataset.marketCategory===type));
 $('bookTitle').textContent=watch?'收藏行情':(categories[type]||(type===all_market?'全市场':'暗金总览'))+' · 行情明细';
 $('activityTitle').textContent=watch||type===all_market?'成交额 / 挂单':(type===allUniques||unique(type))?'挂单数':'成交额';
 $('marketFoot').textContent='涨跌和走势取自来源提供的近期样本。更新时间为本次获取时间，市场数据通常约每小时更新。';
 renderRows();
 renderAnalysis();
 if(!league)return;
 let data, failed=0;
 try{
  if(watch){
   if(!state.loadedRecords){ $('marketStatus').textContent=state.recordError||'正在读取个人收藏…'; return;}
   const favs=records('favorite').filter(record=>record.value.league===league);
   if(!favs.length){$('marketStatus').textContent='当前赛季还没有收藏。可在市场行情点 ☆。';return;}
   const results=await books(league,[...new Set(favs.map(record=>record.value.type))]);
   failed=results.filter(result=>result.status==='rejected').length;
   data={rows:results.flatMap(result=>result.status==='fulfilled'?result.value.rows:[]),fetchedAt:results.filter(x=>x.status==='fulfilled').map(x=>x.value.fetchedAt).filter(Boolean).sort()[0]};
   const live=new Map(data.rows.map(row=>[quoteKey(league,row),row]));
   data.rows=favs.map(record=>live.get(record.id)??{...record.value,price:null,activity:null,change:null,samples:[]});
  } else if(type===allUniques||type===all_market){
   const types=type===all_market?Object.keys(categories):['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueFlasks','UniqueCharms','UniqueJewels','UniqueSanctumRelics','UniqueTablets'];
   const outcomes=await books(league,types);
   const available=outcomes.filter(result=>result.status==='fulfilled').map(result=>result.value);
   failed=types.length-available.length;
   if(!available.length)throw new Error('行情暂时无法获取');
   data={rows:available.flatMap(result=>result.rows),fetchedAt:available.map(result=>result.fetchedAt).sort()[0]};
  } else data=await book(league,type);
  if(run!==state.run)return;
  state.rows=data.rows;
  state.marketWarning=type===all_market&&!watch?'已加载 '+(Object.keys(categories).length-failed)+' / '+Object.keys(categories).length+' 类'+(failed?' · 结果不完整，请刷新':''):failed?'部分分类行情未能加载。':'';
  $('stamp').textContent=data.fetchedAt?'行情获取 '+date.format(new Date(data.fetchedAt)):'';
  $('marketStatus').textContent=state.rows.length?state.marketWarning:'当前分类暂无可用报价。';
  renderRows();
  renderAnalysis(data);
 }catch(error){
  if(run!==state.run)return;
  $('marketStatus').textContent=error.message+'。可稍后刷新重试。';
 }
}
const dashboard_types=['Currency','LineageSupportGems','UncutGems','Fragments','Essences','Runes','UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueJewels'];
let dashboard_run=0;
function dashboard_statistics(rows){
 const trend_rows=rows.filter(row=>Number.isFinite(row.change)&&Number.isFinite(row.price)&&row.price>0);
 const rising_count=trend_rows.filter(row=>row.change>0).length;
 const falling_count=trend_rows.filter(row=>row.change<0).length;
 return {count:rows.length,trend_count:trend_rows.length,rising_count,falling_count};
}
function dashboard_leaders(rows,is_equipment,is_rising){
 return rows.filter(row=>unique(row.type)===is_equipment&&Number.isFinite(row.price)&&row.price>0&&Number.isFinite(row.change)&&(is_rising?row.change>0:row.change<0)&&Number.isFinite(row.activity)&&(is_equipment?row.activity>=5:row.activity>0)).sort((left_row,right_row)=>is_rising?right_row.change-left_row.change:left_row.change-right_row.change).slice(0,4);
}
let trend_hours=24,trend_request=0
async function render_rate(currency,league){
 const version=++trend_request
 const node=$('rate_card')
 const row=currency?.rows.find(item=>item.id==='exalted')
 const rate=currency?.rates?.exalted
 if(!row||!(rate>0)||!row.exalted_price){node.textContent='暂缺神圣石汇率';return}
 const divine=currency.rows.find(item=>item.id==='divine')
 node.innerHTML='<header><div>'+(divine?sprite(divine):'')+'<span>神圣石 <small>DIV / EX</small></span></div><div class="studio-segment">'+[[24,'24 小时'],[168,'7 天'],[720,'30 天']].map(([hours,title])=>'<button data-range="'+hours+'" aria-pressed="'+(hours===trend_hours)+'">'+title+'</button>').join('')+'</div></header><div class="rate-readout"><b>'+fmt(rate)+'</b> EX <span></span></div><div class="rate-plot">正在读取历史…</div><div class="rate-legend"></div>'
 for(const btn of node.querySelectorAll('button'))btn.onclick=()=>{trend_hours=Number(btn.dataset.range);render_rate(currency,league)}
 const [local,cloud]=await Promise.all([price_history(league,row).catch(()=>[]),api('/api/hourly/history?'+new URLSearchParams({league,type:row.type,identity:cloud_identity(row)})).catch(()=>[])])
 if(version!==trend_request||state.league!==league)return
 const floor=Date.now()-trend_hours*3600000
 const points=[...new Map([...local,...cloud].filter(item=>item.time>=floor&&item.value>0).map(item=>[Math.floor(item.time/3600000),{time:item.time,value:1/item.value}])).values()].sort((a,b)=>a.time-b.time)
 const plot=node.querySelector('.rate-plot')
 const legend=node.querySelector('.rate-legend')
 if(points.length<2){plot.textContent='历史样本不足，稍后再看走势';return}
 const first=points[0],last=points.at(-1),delta=100*(last.value/first.value-1)
 const badge=node.querySelector('.rate-readout span')
 badge.textContent=pct(delta);badge.className=tone(delta)
 const values=points.map(pt=>pt.value),min=Math.min(...values),max=Math.max(...values)
 const x=pt=>6+588*(pt.time-first.time)/Math.max(1,last.time-first.time)
 const y=pt=>max===min?60:108-96*(pt.value-min)/(max-min)
 const segments=[]
 points.forEach((pt,i)=>{
  if(!i||pt.time-points[i-1].time>5400000)segments.push([])
  segments.at(-1).push(pt)
 })
 const time=pt=>new Date(pt.time).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
 plot.innerHTML='<svg viewBox="0 0 600 122" preserveAspectRatio="none" role="img" aria-label="每颗神圣石折合崇高石历史走势"><defs><linearGradient id="ocean" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#6daaff" stop-opacity=".38"/><stop offset="1" stop-color="#5395ff" stop-opacity="0"/></linearGradient></defs>'+[12,60,108].map(n=>'<path d="M6 '+n+'h588" stroke="#adcaff28" stroke-dasharray="3 5"/>').join('')+segments.map(chunk=>{
  const path='M'+chunk.map(pt=>x(pt)+','+y(pt)).join(' L')
  if(chunk.length===1)return '<circle cx="'+x(chunk[0])+'" cy="'+y(chunk[0])+'" r="2" fill="#9bcfff"/>'
  return '<path d="'+path+' V122 H'+x(chunk[0])+'Z" fill="url(#ocean)"/><path d="'+path+'" stroke="#8abfff" stroke-width="2.5" stroke-linejoin="round" fill="none"/>'
 }).join('')+'<circle r="5" fill="#e1f4ff" stroke="#488cff" stroke-width="3"/></svg>'
 legend.innerHTML='<span>'+time(first)+'</span><b></b><span>'+time(last)+'</span>'
 const dot=plot.querySelector('circle:last-child')
 function focus(pt){
  dot.setAttribute('cx',x(pt));dot.setAttribute('cy',y(pt))
  legend.querySelector('b').textContent=fmt(pt.value)+' EX · '+time(pt)
 }
 focus(last)
 plot.onpointermove=plot.onpointerdown=event=>{
  const rect=plot.getBoundingClientRect(),at=(event.clientX-rect.left)*600/rect.width
  focus(points.reduce((best,pt)=>Math.abs(x(pt)-at)<Math.abs(x(best)-at)?pt:best))
 }
 plot.onpointerleave=()=>focus(last)
}
function render_dashboard(sector_data,loading=false){
 const loaded_sectors=[...sector_data.values()].filter(sector_row=>sector_row.data);
 const failed_count=[...sector_data.values()].filter(sector_row=>sector_row.error).length;
 const all_rows=loaded_sectors.flatMap(sector_row=>sector_row.data.rows);
 const total_stats=dashboard_statistics(all_rows);
 const core=sector_data.get('Currency')?.data
 const tracked=['chaos','exalted','mirror','vaal'].map(key=>core?.rows.find(row=>row.id===key)).filter(Boolean)
 $('dashboard_summary').innerHTML='<header><h2>核心通货</h2><button data-market-category="Currency">查看全部 ↗</button></header>'+
  tracked.map(row=>'<button class="quick-quote" data-market-category="Currency" data-market-item="'+e(row.name)+'">'+sprite(row)+'<span>'+e(row.cn||row.name)+'</span><b>'+e(fmt(row.price)+' '+row.unit)+'</b>'+spark(row)+'<span class="'+tone(row.change)+'">'+pct(row.change)+'</span></button>').join('')+
  '<footer>'+loaded_sectors.length+' / '+dashboard_types.length+' 类 · '+fmt(total_stats.count)+' 项'+(failed_count?' · '+failed_count+' 类失败':'')+'<span><b class="up">↑ '+total_stats.rising_count+'</b>　<b class="down">↓ '+total_stats.falling_count+'</b></span></footer>'
 $('dashboard_sectors').innerHTML=dashboard_types.map((type_name,sector_index)=>{
  const sector_row=sector_data.get(type_name);
  if(!sector_row?.data)return '<button class="sector-card '+(sector_row?.error?'sector-error':'sector-loading')+'" data-market-category="'+type_name+'"><span class="sector-top"><span class="sector-symbol">'+String(sector_index+1).padStart(2,'0')+'</span><strong>'+categories[type_name]+'</strong></span><span class="sector-placeholder">'+(sector_row?.error?'暂不可用 · 点击查看或重试':'正在读取…')+'</span></button>';
  const sector_stats=dashboard_statistics(sector_row.data.rows);
  const active_rows=sector_row.data.rows.filter(row=>Number.isFinite(row.activity)&&row.price>0).sort((left_row,right_row)=>right_row.activity-left_row.activity);
  const featured_row=active_rows[0];
  return '<button class="sector-card" data-market-category="'+type_name+'" aria-pressed="'+(state.category===type_name)+'"><span class="sector-top"><span class="sector-symbol">'+String(sector_index+1).padStart(2,'0')+'</span><strong>'+categories[type_name]+'</strong><span class="sector-arrow">↗</span></span><span class="sector-count">'+sector_stats.count+' <small>项行情</small></span><span class="sector-breadth"><span class="up">'+sector_stats.rising_count+' 上涨</span><span class="down">'+sector_stats.falling_count+' 下跌</span><span>'+sector_stats.trend_count+' 有走势</span></span><meter class="breadth-bar" aria-label="上涨品种占有走势样本的比例" min="0" max="100" value="'+(sector_stats.trend_count?100*sector_stats.rising_count/sector_stats.trend_count:0)+'"></meter><span class="sector-feature">'+(featured_row?'<span>'+e(featured_row.cn||featured_row.name)+'</span><b>'+e(fmt(featured_row.price)+' '+featured_row.unit)+'</b>':'暂无活跃报价')+'</span></button>';
 }).join('');
 recent_market=[[false,true,'通货与材料 · 领涨'],[false,false,'通货与材料 · 领跌'],[true,true,'暗金装备 · 领涨'],[true,false,'暗金装备 · 领跌']].map(([is_equipment,is_rising,panel_title])=>{
  const leader_rows=dashboard_leaders(all_rows,is_equipment,is_rising);
  return '<section class="mover-panel"><header><h3>'+panel_title+'</h3><span class="'+(is_rising?'up':'down')+'">'+(is_rising?'↗':'↘')+'</span></header>'+leader_rows.map((row,row_index)=>'<button class="mover-row" data-market-category="'+row.type+'" data-market-item="'+e(row.name)+'"><span class="mover-rank">'+(row_index+1)+'</span>'+sprite(row)+'<span class="mover-name"><strong>'+e(row.cn||row.name)+'</strong><small>'+e(categories[row.type])+' · '+e(fmt(row.price)+' '+row.unit)+'</small><small>'+e(row.pair?'主交易对：'+row.pair:unique(row.type)?fmt(row.activity)+' 个挂单':'成交额 '+fmt(row.activity)+' '+row.unit)+'</small></span><span class="mover-change '+tone(row.change)+'">'+pct(row.change)+spark(row)+'</span></button>').join('')+(!leader_rows.length?'<p class="mover-empty">'+(loading?'等待分类数据…':'当前样本暂无符合条件的物品')+'</p>':'')+'</section>';
 }).join('');
 if(!mover_window)draw_mover_windows();
 $('market_dashboard').setAttribute('aria-busy',String(loading));
}
async function load_dashboard(){
 const request_run=++dashboard_run;
 const league_name=state.league;
 if(league_name){load_hourly(league_name,request_run);load_collection_health(league_name,request_run)}
 if(!league_name||state.view!=='market')return;
 const sector_data=new Map();
 trend_request++;
 $('rate_card').textContent='正在读取汇率…';
 render_dashboard(sector_data,true);
 for(let batch_index=0;batch_index<dashboard_types.length;batch_index+=2){
  const batch_types=dashboard_types.slice(batch_index,batch_index+2);
  const results=await Promise.allSettled(batch_types.map(type_name=>book(league_name,type_name)));
  if(request_run!==dashboard_run||state.view!=='market'||league_name!==state.league)return;
  results.forEach((result_data,result_index)=>sector_data.set(batch_types[result_index],result_data.status==='fulfilled'?{data:result_data.value}:{error:true}));
  if(!batch_index)render_rate(sector_data.get("Currency")?.data,league_name);
  render_dashboard(sector_data,batch_index+2<dashboard_types.length);
 }
}
function select_dashboard_item(event_data){
 const button_node=event_data.target.closest('[data-market-category]');
 if(!button_node)return;
 state.category=button_node.dataset.marketCategory;
 $('category').value=state.category;
 $('query').value=button_node.dataset.marketItem||'';
 $('direction').value='all';
 $('sort').value='activity';
 state.limit=45;
 for(const sector_node of $('dashboard_sectors').querySelectorAll('[data-market-category]'))sector_node.setAttribute('aria-pressed',String(sector_node.dataset.marketCategory===state.category));
 loadMarket();
 $('market_detail').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
}
function focus_market(section){
 if(state.view!=='market')return
 if(section==='search'){
  $('search_scope').checked=true
  $('direction').value='all'
  $('query').dispatchEvent(new Event('input'))
  $('market_detail').scrollIntoView({block:'start'})
  $('query').focus({preventScroll:true})
  $('query').select()
 }else if(section==='movers'){
  const ranges=$('mover_ranges')
  ranges.closest('.section-heading').scrollIntoView({block:'start'})
  ranges.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
 }
}
let stop_today,today_generation=0
function showView() {
 const generation=++today_generation
 stop_today?.()
 stop_today=null
 state.view=['watch','builds','filter','market'].includes(location.hash.slice(1))?location.hash.slice(1):'home';
 const home=state.view==='home'
 $('today_view').hidden=!home
 state.limit=45;
 const isBuild=state.view==='builds', watch=state.view==='watch';
 const is_filter=state.view==='filter';
 $('filter_view').hidden=!is_filter;
 if(is_filter)window.dispatchEvent(new Event('filter-view-ready'));
 $('marketView').hidden=home||isBuild||is_filter;
 $('buildView').hidden=!isBuild;
 $('marketTitle').textContent=watch?'我的收藏':'市场行情';
 $('studio_section').textContent='工作区　/　'+({home:'今日总览',builds:'BD 工作台',market:'市场行情',watch:'我的收藏',filter:'掉落过滤器'})[state.view];
 document.body.dataset.view=state.view;
 $('market_dashboard').hidden=watch||isBuild;
 if(!home&&!watch&&!isBuild&&!is_filter)load_dashboard();else dashboard_run++;
 if(home){
  state.run++
  const root=$('today_view')
  root.textContent='正在读取赛季与角色…'
  if(!state.league)return
  import('./today.js').then(({start_today})=>{
   if(generation!==today_generation)return
   stop_today=start_today(root,{
    league:state.league,open_history:open_price_history,refresh_records:loadRecords,
    records:()=>({reports:records('analysis'),favorites:records('favorite').map(row=>row.value),loading:!state.loadedRecords,problem:state.recordError}),
    open_report:report_id=>{
     window.addEventListener('hashchange',()=>{if(location.hash==='#builds')open_analysis_report(report_id)},{once:true})
     location.hash='builds'
    }
   })
  }).catch(()=>{if(generation===today_generation)root.textContent='今日总览未能加载，请刷新页面。'})
  return
 }
 $('category').parentElement.hidden=watch;
 document.querySelectorAll('[data-tab]').forEach(a=>a.dataset.tab===state.view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 if(isBuild){state.run++;renderBuilds();} else if(!is_filter)loadMarket();else state.run++;
}
function categoryOptions() {
 const choices=Object.entries(categories);
 return '<option value="AllMarket">全市场 · 所有分类</option><optgroup label="通货交易">'+choices.filter(([id])=>!unique(id)).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</optgroup>'+
 '<optgroup label="装备挂单"><option value="AllUniques">暗金总览</option>'+choices.filter(([id])=>unique(id)).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</optgroup>';
}
function leagueOptions(selected='') {
 const list=state.leagues.some(league=>league.id===selected)||!selected?state.leagues:[...state.leagues,{id:selected,name:selected+' · 已保存'}];
 return list.map(league=>'<option value="'+e(league.id)+'"'+(league.id===selected?' selected':'')+'>'+e(league.name)+'</option>').join('');
}
function wearOptions() {
 return '<option value="">黄装 / 手动搜索</option>'+Object.keys(categories).filter(type=>unique(type)&&type!=='PrecursorTablets').map(type=>'<option value="'+type+'">'+e(categories[type])+'</option>').join('');
}
function addGear(gear={}) {
 const box=document.createElement('div');
 box.className='gear-row';
 box.innerHTML='<div class="form-grid"><label>装备分类<select name="gearType">'+wearOptions()+'</select></label><label>装备英文名<input name="gearName" maxlength="160" value="'+e(gear.name)+'" required></label><label>底材英文名（可选）<input name="gearBase" maxlength="120" value="'+e(gear.base)+'"></label><label>官方交易搜索链接（可选）<input name="gearTrade" type="url" maxlength="2000" value="'+e(gear.trade)+'"></label></div><div class="dialog-head"><button type="button" class="remove-gear">移除装备</button></div>';
 box.querySelector('select').value=gear.type??'';
 box.dataset.linked=gear.id??'';
 for(const field of ['gearType','gearName','gearBase']){
  box.querySelector('[name="'+field+'"]').addEventListener('input',()=>{box.dataset.linked='';});
 }
 box.querySelector('.remove-gear').onclick=()=>box.remove();
 $('gearFields').append(box);
}
function chooseBuild(row) {
 if(!state.loadedRecords){tell(state.recordError||'正在读取个人记录');return;}
 const dialog=$('chooseBuild');
 const select=$('chooseTarget');
 const league=state.league;
 const matches=records('build').filter(record=>record.value.league===league);
 select.innerHTML='<option value="">新建该赛季的 BD</option>'+matches.map(record=>'<option value="'+e(record.id)+'">'+e(record.value.title)+'</option>').join('');
 $('pickedGear').textContent=row.name;
 $('chooseCancel').onclick=()=>dialog.close();
 $('chooseForm').onsubmit=event=>{
  event.preventDefault();
  dialog.close();
  openBuild(select.value);
  addGear({type:row.type,name:row.name,base:row.base,id:row.id,trade:tradeUrl(league,row)});
 };
 dialog.showModal();
}
function openBuild(id='') {
 if(!state.loadedRecords){tell(state.recordError||'正在读取个人记录');return;}
 if(!state.league){tell('等待赛季列表加载');return;}
 const build=state.records.get(readKey('build',id))?.value??{};
 const form=$('buildForm');
 form.reset();
 form.dataset.id=id;
 form.elements.league.innerHTML=leagueOptions(build.league??state.league);
 for(const field of ['title','skill','guide','code'])form.elements[field].value=build[field]??'';
 $('gearFields').replaceChildren();
 for(const gear of build.gear??[])addGear(gear);
 $('dialogTitle').textContent=id?'编辑 BD':'新建 BD';
 $('formStatus').textContent='';
 $('buildDialog').showModal();
}
function renderBuilds() {
 render_analysis_reports();
 $('newBuild').disabled=!state.loadedRecords||!state.league;
 $('buildStatus').textContent=state.recordError||(!state.loadedRecords?'正在读取个人记录…':'');
 const builds=records('build');
 if(!builds.length){
  $('buildList').innerHTML=state.loadedRecords?'<div class="empty">还没有 BD。新建一个构筑，保存分享码并添加核心装备。</div>':'';
  return;
 }
 $('buildList').innerHTML=builds.sort((a,b)=>group.compare(a.value.title,b.value.title)).map(({id,value:b})=>
  '<article class="build-card" data-card="'+e(id)+'"><header><div><span class="badge">'+e(b.league)+'</span><h2>'+e(b.title)+'</h2></div><div class="actions">'+link(safeUrl(b.guide),'打开攻略')+(b.code?'<button data-copy="'+e(id)+'">复制 PoB 码</button>':'')+'<button data-edit="'+e(id)+'">编辑</button></div></header>'+
  (b.skill?'<p>'+e(b.skill)+'</p>':'')+'<div class="budget"></div></article>').join('');
 document.querySelectorAll('[data-card]').forEach(card=>{
  const build=state.records.get(readKey('build',card.dataset.card)).value;
  renderBudget(card,build);
 });
}
async function renderBudget(card,build) {
 const container=card.querySelector('.budget');
 const gear=build.gear??[];
 if(!gear.length){container.innerHTML='<p>尚未添加核心装备。</p>';return;}
 container.textContent='正在查询装备参考价…';
 const types=[...new Set(gear.map(item=>item.type).filter(Boolean))];
 const results=await books(build.league,types);
 if(!card.isConnected)return;
 const byType=new Map(types.map((type,i)=>[type,results[i]]));
 const totals=new Map();
 let missing=0;
 const output=gear.map(item=>{
  const result=byType.get(item.type);
  const same=(a,b)=>a?.trim().toLowerCase()===b?.trim().toLowerCase();
  const candidates=(result?.value?.rows??[]).filter(row=>same(row.name,item.name)&&(!item.base||same(row.base,item.base)));
  const matched=item.id?candidates.find(row=>row.id===item.id):candidates.length===1?candidates[0]:candidates.filter(row=>!row.corrupted&&!row.variant).length===1?candidates.find(row=>!row.corrupted&&!row.variant):null;
  const priced=Boolean(matched&&matched.price!==null);
  if(priced)totals.set(matched.unit,(totals.get(matched.unit)??0)+matched.price);
  else missing++;
  const reason=result?.status==='rejected'?'行情加载失败':candidates.length>1&&!matched?'存在多个版本，请补充底材或保存对应交易搜索':!item.type?'黄装需在交易站查价':'暂无匹配报价';
  const official=safeUrl(item.trade,true)||tradeUrl(build.league,item.type?matched??item:null);
  return '<tr><td>'+e(item.name)+(item.base?' <small class="flat">'+e(item.base)+'</small>':'')+'</td><td class="'+(priced?'':'missing')+'">'+e(priced?fmt(matched.price)+' '+matched.unit:'缺价')+'</td><td>'+e(priced?fmt(matched.activity)+' 挂单':reason)+'</td><td>'+link(official,item.type||item.trade?'查询挂单':'打开赛季搜索')+'</td></tr>';
 });
 const total=[...totals].map(([unit,amount])=>fmt(amount)+' '+unit).join(' + ');
 container.innerHTML='<div class="summary"><strong>已报价小计 '+e(total||'—')+'</strong><span>'+ (gear.length-missing)+' / '+gear.length+' 件已报价</span>'+(missing?'<span class="missing">'+missing+' 件缺价</span>':'')+'</div><div class="table-scroll"><table><thead><tr><th>核心装备</th><th>参考价</th><th>报价依据</th><th>官方交易站</th></tr></thead><tbody>'+output.join('')+'</tbody></table></div>';
}
async function init() {
document.addEventListener('click',async event=>{
 const button=event.target.closest?.('[data-copy-affix]')
 if(!button)return
 const status=button.closest('.direction-panel').querySelector('[role=status]')
 try{
  await navigator.clipboard.writeText(button.dataset.copyAffix)
  status.textContent='已复制 '+button.dataset.copyAffix
 }catch{status.textContent='请手动复制 '+button.dataset.copyAffix}
})

 $('analysis_upload').addEventListener('change',import_analysis_report);
 $('health_upload').addEventListener('change',import_analysis_report);
 $('category').innerHTML=categoryOptions();
 $('category').onchange=()=>{state.category=$('category').value;$('query').value='';$('direction').value='all';state.limit=45;loadMarket();};
 window.addEventListener('market-focus',event=>focus_market(event.detail))
 $('jump_movers').onclick=()=>focus_market('movers')
 $('quick_lookup').onsubmit=event=>{
  event.preventDefault();
  const value=event.currentTarget.querySelector('input').value.trim();
  if(!value)return;
  $('query').value=value;
  $('search_scope').checked=true;
  $('direction').value='all';
  $('query').dispatchEvent(new Event('input'));
  $('market_detail').scrollIntoView({block:'start'});
  $('query').focus({preventScroll:true});
 };
 $('gem_shortcuts').onclick=select_dashboard_item;
 $('search_scope').onchange=()=>{
  if($('search_scope').checked){state.category=all_market;}
  else if(state.category===all_market){state.category=last_category;}
  $('category').value=state.category;state.limit=45;loadMarket();
 };
 setInterval(()=>{if(!document.hidden&&state.view==='market'&&state.league){loadMarket();load_dashboard();}},3600000);
 $('query').addEventListener('input',()=>{
  if(state.view!=='market'||!$('search_scope').checked||!$('query').value.trim()||state.category===all_market)return;
  state.category=all_market;$('category').value=state.category;$('direction').value='all';state.limit=45;loadMarket();
 });
 for(const id of ['query','direction','sort'])$(id).addEventListener(id==='query'?'input':'change',()=>{state.limit=45;renderRows();});
 $('more').onclick=()=>{state.limit+=45;renderRows();};
 $('refresh').onclick=()=>{if(!state.league){loadLeagues();return;}state.books.clear();loadMarket();if(state.view==='market')load_dashboard();};
 $('market_dashboard').addEventListener('click',select_dashboard_item);
 $('league').onchange=()=>{state.league=$('league').value;localStorage.setItem('poe2-league',state.league);showView();};
 window.addEventListener('hashchange',showView);
 $('rows').onclick=async event=>{
  const curve=event.target.closest('[data-curve]');
  if(curve){
   const row=state.rows.find(item=>quoteKey(state.league,item)===curve.dataset.curve);
   if(row)open_price_history(state.league,row);
   return;
  }
  const add=event.target.closest('[data-add-gear]');
  if(add){
   const row=state.rows.find(row=>quoteKey(state.league,row)===add.dataset.addGear);
   if(row)chooseBuild(row);
   return;
  }
  const button=event.target.closest('[data-favorite]');
  if(!button||button.disabled)return;
  if(!state.loadedRecords){tell(state.recordError||'正在读取个人记录');return;}
  const id=button.dataset.favorite;
  const row=state.rows.find(row=>quoteKey(state.league,row)===id);
  if(!row)return;
  button.disabled=true;
  try{
   const saved=state.records.has(readKey('favorite',id));
   const {type,name,cn,base,variant,corrupted,icon,unit}=row;
   await save('favorite',id,saved?null:{id:row.id,league:state.league,type,name,cn,base,variant,corrupted,icon,unit});
   tell(saved?'已取消收藏':'已加入收藏');
   if(state.view==='watch')loadMarket();
   else if(state.view==='market')renderRows();
  }catch(error){tell(error.message);}finally{button.disabled=false;}
 };
 $('newBuild').onclick=()=>openBuild();
 $('closeBuild').onclick=()=>$('buildDialog').close();
 $('addGear').onclick=()=>{if($('gearFields').children.length<40)addGear();else tell('每个 BD 最多记录 40 件装备');};
 $('buildList').onclick=async event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.dataset.edit)openBuild(button.dataset.edit);
  if(button.dataset.copy){
   const code=state.records.get(readKey('build',button.dataset.copy)).value.code;
   try{await navigator.clipboard.writeText(code);tell('已复制 PoB 分享码');}
   catch{openBuild(button.dataset.copy);$('buildForm').elements.code.select();tell('分享码已选中，可以手动复制');}
  }
 };
 $('buildForm').onsubmit=async event=>{
  event.preventDefault();
  const form=event.currentTarget, data=new FormData(form);
  const text=field=>String(data.get(field)??'').trim();
  const gear=[...$('gearFields').children].map(box=>{
   const read=name=>box.querySelector('[name="'+name+'"]').value.trim();
   return {type:read('gearType'),name:read('gearName'),base:read('gearBase'),trade:read('gearTrade'),id:box.dataset.linked};
  });
  if(!text('title')||gear.some(item=>!item.name)){$('formStatus').textContent='请填写 BD 和装备名称。';return;}
  if((text('guide')&&!safeUrl(text('guide')))||gear.some(item=>item.trade&&!safeUrl(item.trade,true))){
   $('formStatus').textContent='请填写有效的攻略链接或官方 PoE 2 交易搜索链接。';return;
  }
  const button=form.querySelector('[type="submit"]');
  button.disabled=true;
  $('formStatus').textContent='正在保存…';
  try{
   await save('build',form.dataset.id||crypto.randomUUID(),{title:text('title'),league:text('league'),skill:text('skill'),guide:text('guide'),code:text('code'),gear});
   $('buildDialog').close();
   renderBuilds();
   tell('BD 已保存');
  }catch(error){$('formStatus').textContent=error.message;}finally{button.disabled=false;}
 };
 const db_params=new URLSearchParams(location.search);
 const market_query=db_params.get('market_query');
 const market_type=db_params.get('market_type');
 if(market_query&&location.hash==='#market'){
  state.category=Object.hasOwn(categories,market_type)||market_type==='AllUniques'?market_type:all_market;
  $('category').value=state.category;
  $('query').value=market_query.slice(0,120);
  $('search_scope').checked=state.category===all_market;
 }
 showView();
 await Promise.allSettled([loadLeagues(),loadRecords()]);
 if(market_query&&location.hash==='#market')$('market_detail').scrollIntoView({block:'start'});
 else if(location.hash==='#market'&&db_params.has('focus'))focus_market(db_params.get('focus'));
}
async function loadLeagues(){
 try{
  const result=await api('/api/leagues');
  state.leagues=result.data.filter(league=>typeof league.id==='string'&&league.id);
  if(!state.leagues.length)throw new Error('没有可用赛季');
  const saved=localStorage.getItem('poe2-league');
  const previous_active=localStorage.getItem('atlas-active-season');
  const current=result.active_league||state.leagues[0].id;
  state.league=saved!==previous_active&&state.leagues.some(league=>league.id===saved)?saved:current;
  if(result.active_league){
   localStorage.setItem('atlas-active-season',result.active_league);
   localStorage.setItem('poe2-league',state.league);
  }
  $('league').innerHTML=leagueOptions(state.league);
  $('league').disabled=false;
  showView();
 }catch(error){
  $('league').innerHTML='<option value="">赛季列表暂不可用</option>';
  if(state.view==='home'){
   $('today_view').innerHTML='<p>暂时无法读取赛季，已暂停推荐。</p><button type="button">重新加载</button>'
   $('today_view').querySelector('button').onclick=loadLeagues
  }
  $('marketStatus').textContent=error.message+'。可点刷新行情重试。';
 }
}
async function loadRecords(){
 try{
  const list=await api('/api/records');
  for(const row of list)state.records.set(readKey(row.kind,row.id),row);
  state.loadedRecords=true;state.recordError='';
 }catch(error){state.recordError=error.message;}
 window.dispatchEvent(new Event('pob-reports-updated'));
 if(state.view==='builds')renderBuilds();
 else if(state.view==='watch'&&state.league)loadMarket();
 else renderRows();
}
let selected_report_id='',report_league='';
init_workbench();
init();
function on_guide_rollover(current,leagues){
 const last=localStorage.getItem('atlas-active-season');
 if(!current||current===last||!leagues.includes(current))return;
 localStorage.setItem('atlas-active-season',current);
 state.leagues=leagues.map(id=>({id,name:id}));
 if(state.league===last||!leagues.includes(state.league)){
  state.league=current;
  localStorage.setItem('poe2-league',current);
 }
 $('league').innerHTML=leagueOptions(state.league);
 showView();
}
init_build_catalog(()=>state.league,()=>records('analysis').map(report_row=>report_row.value),on_guide_rollover);
init_auto_pob(()=>state.league,reports_ready,open_analysis_report);
init_brain_tools(()=>state.league,()=>records('analysis').map(row=>row.value));
init_economy_filter(()=>state.league);
init_report_controls();
async function reports_ready(job_rows){
 await loadRecords();
 return job_rows.every(job_row=>state.records.has(readKey('analysis',job_row.report_id)));
}
function init_report_controls(){
$('report_kind').addEventListener('change',()=>{selected_report_id='';render_analysis_reports();});
$('refresh_reports').onclick=async()=>{const button_node=$('refresh_reports');button_node.disabled=true;await loadRecords();button_node.disabled=false;};
$('report_index').addEventListener('click',click_event=>{const report_button=click_event.target.closest('[data-report-id]');if(report_button)open_analysis_report(report_button.dataset.reportId);});
$('report_notice').addEventListener('click',click_event=>{const report_button=click_event.target.closest('[data-report-id]');if(report_button)open_analysis_report(report_button.dataset.reportId);});
$('report_other_leagues').addEventListener('click',click_event=>{const league_button=click_event.target.closest('[data-report-league]');if(!league_button)return;set_report_league(league_button.dataset.reportLeague);});
}
function set_report_league(league_name){
 state.league=league_name;localStorage.setItem('poe2-league',league_name);$('league').innerHTML=leagueOptions(league_name);$('league').dispatchEvent(new Event('change'));
}
async function open_analysis_report(report_id){
 let report_row=state.records.get(readKey('analysis',report_id));
 if(!report_row){await loadRecords();report_row=state.records.get(readKey('analysis',report_id));}
 if(!report_row){tell('报告尚未读取成功，请刷新报告后重试。');return;}
 report_bookmark(report_row.value.league,report_id)
 selected_report_id=report_id;$('report_kind').value='all';
 if(state.league!==report_row.value.league)set_report_league(report_row.value.league);
 show_workspace('results');render_analysis_reports();
 $('report_viewer').focus({preventScroll:true});$('report_viewer').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
}

function live_summary(report){
 const check=report.sync_check
 if(!check||report.analysis_mode!=='live_character')return ''
 const number=value=>Number.isFinite(value)?Math.round(value).toLocaleString('zh-CN'):'—'
 const valid=!report.import_gaps&&check.tree_verified
 const metric=(title,value)=>'<div><small>'+title+'</small><strong>'+number(value)+'</strong></div>'
 const sets=(Array.isArray(check.sets)?check.sets:[]).map(row=>'组 '+String(row[0]).slice(-1)+'　'+number(row[1])+'/'+number(row[2])).join('　·　')
 const equipment=Array.isArray(check.weapons)?check.weapons:[]
 const options=Array.isArray(check.options)?check.options:[]
 const profile=report.baseline
 const slot_group=slot=>slot?.endsWith(' Set 3')?3:slot?.endsWith(' Swap')?2:1
 const set_rows=[1,2,3].map(id=>{
  const gear=equipment.filter(item=>slot_group(String(item.slot))===id)
  const values=options.filter(row=>row.weapon_set===id)
  if(!gear.length&&!values.length)return ''
  return '<li><b>第 '+id+' 组</b><span>'+e(gear.map(item=>item.base).join(' + ')||'未装备武器')+'</span><strong>'+(valid&&values.length?number(Math.max(...values.map(row=>row.dps)))+' DPS':'未参与')+'</strong></li>'
 }).join('')
 return '<section class="live-summary"><div class="live-head"><strong>'+e(check.skill||'等待核对主技能')+' · 第 '+number(report.weapon_set)+' 组</strong><small>PoB 2 · '+e(report.engine_version)+' · '+(valid?'装备与技能已核对':'导入待核对')+'</small></div>'+
 '<div class="live-values">'+metric('组合 DPS',profile.CombinedDPS)+metric('有效生命 EHP',profile.TotalEHP)+metric('生命',profile.Life)+metric('剩余精魂',profile.SpiritUnreserved)+'</div>'+
 '<p>'+(check.manual_skill?'指定技能':'自动选择技能')+' · '+(check.manual_set?'指定武器组':'按可用武器组比较')+'。上方为单技能面板。首领循环另计回球与切换时间。</p>'+
 (check.spirit_confirmed?'<p>已计入你确认的剧情奖励 +'+number(check.spirit_confirmed)+' 精魂。原始同步剩余 '+number(check.raw_spirit)+'，校准后 '+number(profile.SpiritUnreserved)+'。</p>':check.spirit_unknown?'<p>本次官网数据未明确列出剧情精魂奖励。</p>':'')+
 '<details><summary>武器组对比</summary><ul>'+set_rows+'</ul></details>'+
 '<details><summary>查看导入核对结果</summary><p>官网记录　装备与药剂等 '+number(check.gear_count)+' 件 · 技能 '+number(check.skill_count)+' 个 · 镶嵌辅助 '+number(check.support_count)+' 个 · 珠宝 '+number(check.jewel_count)+' 颗</p>'+
 '<p>天赋树内基础节点 '+number(check.base_nodes)+' 个 · 武器组已匹配 '+e(sets)+'。树外记录 '+number(check.outside_tree)+' 条，单独处理剧情选项，未当作普通天赋点。</p>'+
 '<p>PoB 主面板与换装计算 '+(check.consistent?'一致':'待复核')+' · 总精魂 '+number(profile.Spirit)+'</p>'+
 '<p>剧情选项 '+number(check.quest_choices)+' 项。未逐项验证所有条件词缀、战斗增益和未知任务奖励。</p></details></section>'
}

function mount_decision_prices(panel,report){
 const league=state.league
 const warning=decision_guard(report,league)
 if(warning){
  panel.innerHTML='<div class="decision-panel decision-warn">'+e(warning)+' <button type="button" data-workspace-tab="simulate">前往重新模拟</button></div>'+
   (report.decisions.blocked||report.import_gaps?'':'<details class="decision-group"><summary>查看历史模拟 · 暂停购买建议</summary>'+render_decisions(report,Infinity)+'</details>')
  return
 }
 panel.innerHTML='<div class="decision-tools"><label>耗材预算 · div<input type="number" min="0" step="any" value="'+e(String(report.budget_divine))+'"></label><label>优先目标<select><option value="balanced">均衡性价比</option><option value="damage">输出增幅</option><option value="defence">生存增幅</option></select></label><button type="button">刷新行情</button></div><p class="helper">使用本次 PoB2 模拟的候选方案，仅按行情重新核价。更换装备或天赋后请重新模拟。</p><div data-ranking aria-live="polite"></div>'
 const target=panel.querySelector('[data-ranking]'),button=panel.querySelector('button')
 const amount=panel.querySelector('input'),goal=panel.querySelector('select')
 let books=null,expiry
 function render(){
  if(!panel.isConnected||league!==state.league||!books)return
  const budget=amount.valueAsNumber
  try{
   const decisions=rerank_decisions(report,league,books,budget,goal.value)
   target.innerHTML=render_decisions({...report,budget_divine:budget,decisions})
  }catch{target.textContent='此报告缺少方案明细，请重新模拟。'}
 }
 async function refresh(){
  button.disabled=true
  clearTimeout(expiry)
  books=null
  target.textContent='正在核对本赛季通货、符文与宝石…'
  const entries=await Promise.all(['Currency','Runes','UncutGems'].map(async type=>[type,await api('/api/market?'+new URLSearchParams({league,type})).catch(()=>null)]))
  if(!panel.isConnected||league!==state.league)return
  books=Object.fromEntries(entries)
  button.disabled=false
  render()
  function expire(){
   if(!panel.isConnected||league!==state.league)return
   const freshness=entries.map(([,book])=>Date.parse(book?.fetchedAt)+3600000)
   const upcoming=[...freshness,Date.parse(report.generated_at)+72*3600000].filter(time=>time>Date.now())
   if(upcoming.length)expiry=setTimeout(()=>{render();expire()},Math.max(1,Math.min(...upcoming)-Date.now()+100))
  }
  expire()
 }
 amount.oninput=render
 goal.onchange=render
 button.onclick=refresh
 refresh()
}

function render_analysis_reports(){
 const all_rows=records('analysis');
 if(report_league!==state.league){
  report_league=state.league
  selected_report_id=''
  $('report_kind').value='all'
 }
 const league_rows=select_report_rows(all_rows,state.league)
 const latest_live=league_rows.find(row=>row.value.analysis_mode==='live_character')
 const report_rows=select_report_rows(all_rows,state.league,$('report_kind').value);
 const selected_row=resolve_report(report_rows,selected_report_id||report_bookmark(state.league));
 $('latest_live_report').hidden=!latest_live||selected_row===latest_live
 $('latest_live_report').onclick=latest_live?()=>open_analysis_report(latest_live.id):null
 selected_report_id=selected_row?.id||'';
 $('report_count').textContent=league_rows.length;
 $('report_summary').textContent=state.recordError||(!state.loadedRecords?'正在读取报告…':(state.league||'请选择赛季')+' · '+report_rows.length+' 份报告 · 选择报告查看详情');
 const other_leagues=[...new Set(all_rows.map(report_row=>report_row.value.league))].filter(league_name=>league_name!==state.league);
 $('report_other_leagues').innerHTML=other_leagues.length?'<span>其他赛季有报告</span>'+other_leagues.map(league_name=>'<button type="button" data-report-league="'+e(league_name)+'">'+e(league_name)+'</button>').join(''):'';
 $('report_index').innerHTML=report_rows.map(report_row=>'<button type="button" class="report-index-item" data-report-id="'+e(report_row.id)+'" aria-pressed="'+(report_row.id===selected_report_id)+'"><span class="report-type">'+e(report_label(report_row.value))+'</span><strong>'+e(report_row.value.build_name)+'</strong><time>'+e(new Date(report_row.value.generated_at).toLocaleString('zh-CN'))+'</time><span>'+e(report_row.value.league)+'</span></button>').join('')||'<div class="empty">此筛选下暂无报告。</div>';
 const report_index=$('report_index')
 const active_button=report_index.querySelector('[aria-pressed=true]')
 if(active_button){
  const area=report_index.getBoundingClientRect()
  const item=active_button.getBoundingClientRect()
  if(item.top<area.top||item.bottom>area.bottom)report_index.scrollTop+=item.top-area.top
  if(item.left<area.left||item.right>area.right)report_index.scrollLeft+=item.left-area.left
 }
 if(!selected_row&&(!state.loadedRecords||league_rows.length)){
  $('report_identity').textContent=state.recordError||(!state.loadedRecords?'正在读取报告…':'该类型下暂无报告，请切换报告类型。')
  $('character_health').innerHTML='';$('analysis_reports').innerHTML='';return
 }
 if(!selected_row){$('report_identity').innerHTML='<div class="report-empty"><p class="eyebrow">READY WHEN YOU ARE</p><h3>你的下一份分析，从这里开始</h3><p>新建本机模拟，或导入已经生成的 JSON 报告。完成后会在这里显示。</p><button type="button" data-workspace-tab="simulate" class="primary">开始模拟</button></div>';$('character_health').innerHTML='';$('analysis_reports').innerHTML='';return;}
 const report_data=selected_row.value;
 $('report_identity').innerHTML='<div class="report-selected-heading"><div><span class="report-type">'+e(report_label(report_data))+'</span><h2>'+e(report_data.build_name)+'</h2><p>'+e(report_data.league)+' · '+e(new Date(report_data.generated_at).toLocaleString('zh-CN'))+'</p></div><span class="status-pill positive">正在查看此报告</span></div>';
 if(report_data.sync_check){
  $('report_identity').innerHTML+=live_summary(report_data);
  try{
   const recovery=render_recovery(report_data)
   const rotation=render_boss(report_data)
   $('report_identity').innerHTML+=recovery+render_directions(report_data)+(recovery?'<details class="decision-group"><summary>30 秒输出优先 · 完整循环、辅助与天赋试算</summary>'+rotation+'</details>':rotation)+(report_data.analysis_mode==='live_character'&&report_data.decisions?'<div id="bd_upgrade_rank"></div>':render_decisions(report_data))}
  catch{$('report_identity').insertAdjacentHTML('beforeend','<p>未能读取升级优先级，请重新同步角色。</p>')}
 }
 else if(report_data.source_notice)$('report_identity').innerHTML+='<p class="helper">'+e(report_data.source_notice)+'</p>';
 const db_items=Object.values(report_data.equipped||{}).map(item=>{
  const unique_name=item.raw?.match(/Rarity: UNIQUE\s*\r?\n([^\r\n]+)/i)?.[1];
  return {kind:unique_name?'unique':'base',q:unique_name||item.base};
 });
 const db_skills=(report_data.current_profile?.skill_names||[]).map(q=>({kind:'skill',q}));
 const db_refs=[...db_items,...db_skills].filter(entry=>typeof entry.q==='string'&&entry.q);
 if(db_refs.length)$('report_identity').insertAdjacentHTML('beforeend','<details class="db-report"><summary>查阅这份报告的装备与技能</summary><div>'+db_refs.map(entry=>'<a href="/database.html?'+e(new URLSearchParams(entry).toString())+'">'+e(entry.q)+'</a>').join('')+'</div></details>');
 const remaining_spirit=report_data.baseline?.SpiritUnreserved;
 if(Number.isFinite(remaining_spirit)&&remaining_spirit<0)$('report_identity').innerHTML+='<p role="alert">精魂不足 '+e(String(-remaining_spirit))+' 点。请先核对启用的光环、技能组和武器组，再评价伤害提升。</p>';
 try{
  if($('bd_upgrade_rank'))mount_decision_prices($('bd_upgrade_rank'),report_data)
  const own_report=!['reference_only','catalog_verify'].includes(report_data.analysis_mode);
  $('character_health').innerHTML=own_report?upgrade_diagnosis(report_data)+'<details class="health-disclosure"><summary>角色体检与升级路线</summary>'+render_character_health(report_data)+'</details>':'';
  $('analysis_reports').innerHTML=report_data.analysis_mode==='catalog_verify'?render_catalog_evidence(report_data.catalog_evidence.catalog_id,report_data.league,[report_data]):(report_data.analysis_mode==='reference_only'?'<p class="reference-notice">这是参考玩家的报告，不是你自己的角色分析。</p>':'')+render_report(report_data);
  $('analysis_reports').insertAdjacentHTML('afterbegin',render_brain_audit(report_data.brain_audit));
  mount_passive_tree($('analysis_reports'),report_data);
  if(report_data.analysis_mode==='catalog_verify')for(const detail_node of $('analysis_reports').querySelectorAll('details'))detail_node.open=true;
 }catch{$('analysis_reports').textContent='此报告格式不兼容，请重新计算或导入。';}
 report_navigation($('report_viewer'))
}

async function import_analysis_report(upload_event){
 const upload_input=upload_event?.target||$('analysis_upload');
 const selected_file=upload_input.files[0];
 if(!selected_file)return;
 try{
  if(!state.loadedRecords)throw new Error(state.recordError||'请等待个人记录加载完成');
  if(selected_file.size>1000000)throw new Error('报告过大');
  const report_data=validate_report(JSON.parse(await selected_file.text()));
  // Keep full local reports on disk; bound the cloud snapshot to the storage limit.
  while(new TextEncoder().encode(JSON.stringify(report_data)).length>150000&&report_data.candidates.length>1)report_data.candidates.pop();
  if(new TextEncoder().encode(JSON.stringify(report_data)).length>150000)throw new Error('报告超出保存限制');
  const imported_id=key(report_data.build_hash,report_data.league);
  await save('analysis',imported_id,report_data);report_bookmark(report_data.league,imported_id);selected_report_id=imported_id;$('report_kind').value='all';show_workspace('results');
  state.league=report_data.league;localStorage.setItem('poe2-league',state.league);$('league').innerHTML=leagueOptions(state.league);
  render_analysis_reports();
  $('analysis_message').textContent='已保存分析报告。价格为报告生成时快照，购买前请核对挂单。';
 }catch(error){$('analysis_message').textContent=error.message;}
 finally{$('health_message').textContent=$('analysis_message').textContent;upload_input.value='';}
}

async function load_mover_windows(league,run,request_id){
 const active=()=>run===dashboard_run&&state.view==='market'&&state.league===league&&request_id===hourly_request
 if(market_comparisons?.league!==league){
  market_comparisons=null
  draw_mover_windows()
 }
 try{
  const result=await api('/api/hourly/windows?'+new URLSearchParams({league,format:'leaders'}))
  if(!active())return
  market_comparisons=result.league===league&&Array.isArray(result.windows)?result:false
 }catch{if(active())market_comparisons=false}
 if(active())draw_mover_windows()
}
function draw_mover_windows(){
 const panel=$('dashboard_movers'),summary=$('mover_coverage'),note=$('mover_note')
 const ranges=$('mover_ranges')
 for(const button of ranges.querySelectorAll('button')){
  button.setAttribute('aria-pressed',String(Number(button.dataset.window)===mover_window))
  button.onclick=()=>{mover_window=Number(button.dataset.window);try{sessionStorage.setItem('market-mover-window',String(mover_window))}catch{}draw_mover_windows()}
 }
 if(!mover_window){
  panel.innerHTML=recent_market
  summary.textContent='近期趋势 · 重点分类 · 按各自交易对统计'
  note.textContent='上游近期走势没有固定时间范围。仅列有活动记录的样本，点击物品查市场报价。'
  return
 }
 const data=market_comparisons
 const selected=data?.windows?.find(row=>row.hours===mover_window)
 panel.replaceChildren()
 note.textContent='两个端点按各自汇率折算 EX，允许与所选时长相差 20 分钟。任一端挂单少于 5 条、成交额低于 10 个计价单位或样本未知均排除。点击物品查看实际时间和价格曲线。'
 if(!selected){
  summary.textContent=data===null?'读取云端分时行情…':'暂缺本赛季有效云端快照，可切换到近期趋势。'
  return
 }
 summary.textContent=date.format(new Date(data.time))+' · '+selected.eligible+' 项可比 · 排除弱样本 '+selected.weak+' · 缺少匹配端点 '+selected.unpaired+' · 缺汇率或过期 '+Math.max(0,data.total-data.priced)
 if(!selected.eligible){
  panel.textContent='本时段暂无合格对照，试试其他周期。'
  return
 }
 const titles=['通货与材料 · 领涨','通货与材料 · 领跌','装备与碑牌 · 领涨','装备与碑牌 · 领跌']
 panel.innerHTML=selected.groups.map((group,index)=>'<section class="mover-panel"><header><h3>'+titles[index]+'</h3><span>EX</span></header>'+
  group.map((item,rank)=>{
   const [,base,variant,corrupted]=JSON.parse(item.identity)
   const label=[item.name,base,variant,corrupted?'腐化':''].filter(Boolean).join(' · ')
   const gap=Math.round((item.time-item.start)/60000)
   return '<button class="mover-row window-quote" data-window-key="'+index+'-'+rank+'"><span class="mover-rank">'+(rank+1)+'</span><span class="mover-name"><strong>'+e(label)+'</strong><small>'+e(categories[item.type]||item.type)+' · '+fmt(item.previous)+' → '+fmt(item.price)+' EX</small></span><span class="delta '+tone(item.change)+'">'+pct(item.change)+'<small>'+Math.floor(gap/60)+' 时 '+gap%60+' 分</small></span></button>'
  }).join('')+(!group.length?'<p class="mover-empty">没有符合条件的变化</p>':'')+'</section>').join('')
 for(const button of panel.querySelectorAll('[data-window-key]'))button.onclick=()=>{
  const [group,rank]=button.dataset.windowKey.split('-')
  const item=selected.groups[group][rank]
  const [,base,variant,corrupted]=JSON.parse(item.identity)
  open_price_history(data.league,{...item,base,variant:[variant,corrupted?'腐化':''].filter(Boolean).join(' · '),unit:'EX'},{...item,hours:selected.hours})
 }
}
