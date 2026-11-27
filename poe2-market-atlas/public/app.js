
const $ = id => document.getElementById(id);
const categories = {
 Currency:'通货', Fragments:'碎片', Abyss:'深渊', UncutGems:'未切割宝石', LineageSupportGems:'传承辅助宝石',
 Essences:'精华', SoulCores:'灵魂核心', Idols:'神像', Runes:'符文', Ritual:'预兆', Expedition:'探险',
 Delirium:'谵妄', Breach:'催化剂', Verisium:'Verisium', UniqueWeapons:'暗金武器', UniqueArmours:'暗金防具',
 UniqueAccessories:'暗金首饰', UniqueFlasks:'暗金药剂', UniqueCharms:'暗金护符', UniqueJewels:'暗金珠宝',
 UniqueSanctumRelics:'暗金圣物', UniqueTablets:'暗金石板', PrecursorTablets:'先驱石板'
};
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
  const url = new URL(value,'https://poe.ninja');
  return ['https://poe.ninja','https://web.poecdn.com'].includes(url.origin) && url.pathname.startsWith('/gen/image/') ? url.href : '';
 } catch {return '';}
}
function tradeUrl(league,item) {
 const url = new URL('https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league));
 if (!item?.name || item.type === 'PrecursorTablets') return url.href;
 const filters = {};
 if (item.corrupted === true || item.corrupted === false) filters.misc_filters={filters:{corrupted:{option:String(item.corrupted)}}};
 const query={status:{option:'online'},name:item.name,stats:[{type:'and',filters:[]}],filters};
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
  return {id,type,name,cn:isItem?'':currencyNames[id],base:line.baseType,variant:line.variant,
   corrupted:line.corrupted,icon:art(line.icon??item?.image),unit,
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
function renderRows() {
 const query=$('query').value.trim().toLowerCase();
 const direction=$('direction').value, sort=$('sort').value;
 const visible=state.rows.filter(row=>
  (!query||[row.name,row.cn,row.base,row.variant].some(value=>value?.toLowerCase().includes(query))) &&
  (direction==='all'||direction===tone(row.change)));
 visible.sort((a,b)=>{
  if(sort==='name')return group.compare(a.cn||a.name,b.cn||b.name);
  if(sort==='gain'||sort==='loss')return compareValue(a,b,'change',sort==='loss');
  if(state.view==='watch' && (a.type!==b.type || a.unit!==b.unit))return group.compare(a.type+a.unit,b.type+b.unit);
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
  const add=isItem&&row.type!=='PrecursorTablets'?'<button type="button" data-add-gear="'+e(id)+'">加入 BD</button>':'';
  return '<tr><td>'+itemName(row)+'</td><td>'+e(row.price===null?'暂无报价':fmt(row.price)+' '+row.unit)+'</td><td>'+e(activity)+'</td><td class="'+tone(row.change)+'">'+e(pct(row.change))+(row.pair?' <small class="flat">/ '+e(row.pair)+'</small>':'')+'</td><td>'+spark(row)+'</td><td><div class="actions"><button type="button" class="star" data-favorite="'+e(id)+'" aria-pressed="'+saved+'" aria-label="'+(saved?'取消收藏':'收藏')+e(row.name)+'">'+(saved?'★':'☆')+'</button>'+action+add+'</div></td></tr>';
 }).join('');
 if(state.rows.length)$('marketStatus').textContent=visible.length?(state.marketWarning||''):'没有符合当前筛选的物品。';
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
 state.rows=[];
 state.marketWarning='';
 $('stamp').textContent='';
 $('marketStatus').textContent=state.recordError&&watch?state.recordError:'正在读取行情…';
 $('activityTitle').textContent=watch?'成交额 / 挂单':(type===allUniques||unique(type))?'挂单数':'成交额';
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
  } else if(type===allUniques){
   const types=['UniqueWeapons','UniqueArmours','UniqueAccessories','UniqueFlasks','UniqueCharms','UniqueJewels','UniqueSanctumRelics','UniqueTablets'];
   const outcomes=await books(league,types);
   const available=outcomes.filter(result=>result.status==='fulfilled').map(result=>result.value);
   failed=types.length-available.length;
   if(!available.length)throw new Error('暗金行情暂时无法获取');
   data={rows:available.flatMap(result=>result.rows),fetchedAt:available.map(result=>result.fetchedAt).sort()[0]};
  } else data=await book(league,type);
  if(run!==state.run)return;
  state.rows=data.rows;
  state.marketWarning=failed?'部分分类行情未能加载。':'';
  $('stamp').textContent=data.fetchedAt?'行情获取 '+date.format(new Date(data.fetchedAt)):'';
  $('marketStatus').textContent=state.rows.length?state.marketWarning:'当前分类暂无可用报价。';
  renderRows();
  renderAnalysis(data);
 }catch(error){
  if(run!==state.run)return;
  $('marketStatus').textContent=error.message+'。可稍后刷新重试。';
 }
}
function showView() {
 state.view=['watch','builds'].includes(location.hash.slice(1))?location.hash.slice(1):'market';
 state.limit=45;
 const isBuild=state.view==='builds', watch=state.view==='watch';
 $('marketView').hidden=isBuild;
 $('buildView').hidden=!isBuild;
 $('marketTitle').textContent=watch?'我的收藏':'市场行情';
 $('category').parentElement.hidden=watch;
 document.querySelectorAll('[data-tab]').forEach(a=>a.dataset.tab===state.view?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 if(isBuild){state.run++;renderBuilds();} else loadMarket();
}
function categoryOptions() {
 const choices=Object.entries(categories);
 return '<optgroup label="通货交易">'+choices.filter(([id])=>!unique(id)).map(([id,label])=>'<option value="'+id+'">'+label+'</option>').join('')+'</optgroup>'+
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
 $('category').innerHTML=categoryOptions();
 $('category').onchange=()=>{state.category=$('category').value;state.limit=45;loadMarket();};
 for(const id of ['query','direction','sort'])$(id).addEventListener(id==='query'?'input':'change',()=>{state.limit=45;renderRows();});
 $('more').onclick=()=>{state.limit+=45;renderRows();};
 $('refresh').onclick=()=>{if(!state.league){loadLeagues();return;}loadMarket();};
 $('league').onchange=()=>{state.league=$('league').value;localStorage.setItem('poe2-league',state.league);showView();};
 window.addEventListener('hashchange',showView);
 $('rows').onclick=async event=>{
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
 showView();
 await Promise.allSettled([loadLeagues(),loadRecords()]);
}
async function loadLeagues(){
 try{
  const result=await api('/api/leagues');
  state.leagues=result.data.filter(league=>typeof league.id==='string'&&league.id);
  if(!state.leagues.length)throw new Error('没有可用赛季');
  const saved=localStorage.getItem('poe2-league');
  state.league=state.leagues.some(league=>league.id===saved)?saved:state.leagues[0].id;
  $('league').innerHTML=leagueOptions(state.league);
  $('league').disabled=false;
  showView();
 }catch(error){
  $('league').innerHTML='<option>赛季列表暂不可用</option>';
  $('marketStatus').textContent=error.message+'。可点刷新行情重试。';
 }
}
async function loadRecords(){
 try{
  const list=await api('/api/records');
  for(const row of list)state.records.set(readKey(row.kind,row.id),row);
  state.loadedRecords=true;
 }catch(error){state.recordError=error.message;}
 if(state.view==='builds')renderBuilds();
 else if(state.view==='watch'&&state.league)loadMarket();
 else renderRows();
}
init();
