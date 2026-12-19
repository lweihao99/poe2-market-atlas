const el=id=>document.getElementById(id);
const endpoint='/api/pob/companion';
const stamp=value=>value&&Number(value)!==0?new Date(isNaN(Number(value))?value:Number(value)*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'暂无记录';
let dirty=false,loading=false;
function preview_effects(){
 const mode=el('effects').value;
 el('sample_details').hidden=mode==='off';
 el('sample_title').textContent='传奇效果 · Wiki 整理　F6 档次与依据';
 document.querySelector('.effect-sample').style.fontSize=el('font').value+'pt';
}
for(const field of ['seconds','font','effects'])el(field).onchange=()=>{dirty=true;preview_effects();};
function disable(value){el('sync').disabled=el('save').disabled=value;}
const reasons={corrupt:'缺少腐化版本报价',stale:'行情过期或未就绪',base:'底材不匹配',variant:'缺少该稀有度报价',partial:'行情分类加载不完整',missing:'未匹配名称或版本'};
let history_data=null;
function render_history(){
 const list=el('history_rows');
 list.replaceChildren();
 if(!Array.isArray(history_data)){el('summary').textContent='等待本机同步';return;}
 const pending=history_data.filter(row=>!row.resolved);
 const retry=pending.filter(row=>row.retry_price).length;
 el('summary').textContent=(pending.length-retry)+' 组待排查 · '+retry+' 组现可匹配 · '+(history_data.length-pending.length)+' 组已恢复';
 const scope=el('scope').value;
 const rows=history_data.filter(row=>scope==='all'||(scope==='resolved'?row.resolved:!row.resolved&&(scope==='retry'?row.retry_price:scope==='open'||!row.retry_price&&['base','variant','missing'].includes(row.reason))));
 if(!rows.length){list.textContent=history_data.length?'当前筛选下没有记录':'暂无记录 · 下次仓库查价未匹配时会自动显示';return;}
 function add(parent,tag,value,style=''){
  const node=document.createElement(tag);
  node.textContent=value;
  node.className=style;
  parent.append(node);
  return node;
 }
 for(const row of rows){
  const line=add(list,'div','','history_row');
  const item=add(line,'div',row.name);
  if(row.canonical&&['通貨','通货','currency','stackable currency'].includes(row.rarity)){
   add(item,'span',row.canonical,'fixed');
  }else if(row.canonical){
   const link=add(item,'a',row.canonical+' ↗','fixed');
   link.href='/database.html?'+new URLSearchParams({kind:row.rarity==='unique'?'unique':'support',q:row.canonical});
   link.target='_blank';link.rel='noopener noreferrer';
  }
  add(item,'span',[row.base,row.rarity==='中'?'普通':row.rarity==='uncut'?'未切割宝石':row.rarity,row.corrupt?'已腐化':''].filter(Boolean).join(' · '));
  let explanation=reasons[row.reason];
  if(row.reason==='corrupt'&&!row.base)explanation='缺少暗金全名或底材，请鉴定后重新复制';
  if(row.reason==='missing'&&!row.canonical&&/宝石|寶石|gem/i.test(row.rarity))explanation='未匹配宝石译名或当季报价';
  if(row.reason==='missing'&&['Inscribed Ultimatum','Djinn Barya'].includes(row.name))explanation='未找到对应试炼等级报价';
  if(row.reason==='missing'&&row.name==='Lavish Wombgift')explanation='采集时行情源未收录';
  if(row.reason==='variant'&&/^iLv /.test(row.base))explanation='对应物等暂无可靠报价';
  if(row.rarity==='中'&&!row.base)explanation='旧记录缺少物等，请在仓库重新复制';
  const reason=add(line,'div',row.retry_price?'复核报价 · '+row.retry_price:row.reference||explanation,'reason');
  add(reason,'span',row.league);
  add(line,'div',row.count+' 次');
  const when=add(line,'div',stamp(row.last));
  add(when,'span',row.resolved?'已恢复 '+stamp(row.resolved):row.retry_price?'现可匹配 · 请复查':'最近未匹配',row.resolved||row.retry_price?'fixed':'');
 }
}
el('scope').onchange=render_history;
async function update(action){
 if(loading)return;
 loading=true;
 try{
  if(action){
   disable(true);
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,seconds:+el('seconds').value,font:+el('font').value,effects:el('effects').value})});
   if(!response.ok)throw Error((await response.json()).error||'请求未送达');
   el('notice').textContent='已提交，等待本机助手确认…';
  }
  const response=await fetch(endpoint,{cache:'no-store'});
  if(!response.ok)throw Error('无法读取状态，请确认已登录私人站点');
  const {agent,command,now,misses}=await response.json();
  history_data=Array.isArray(misses)?misses.filter(row=>row.reason!=='affixes'&&!/^you cannot use this item\./i.test(row.name)):misses;
  const data=agent?.companion||{};
  const online=!!agent?.companion&&now-Date.parse(agent.last_seen)<90000;
  if(Array.isArray(history_data)){
   for(const row of history_data){
    if(!online||row.league!==data.league||now-data.quote_time*1000>7200000)delete row.retry_price;
   }
  }
  render_history();
  const done=command&&command.id===data.ack;
  const pending=command&&!done&&now<command.expires;
  el('seen').textContent=(online?'助手在线':'助手未连接 · 显示最近记录')+'　上次上报 '+stamp(agent?.last_seen);
  el('tray').textContent=!online?'状态未知':data.tray==='true'?'托盘运行中':'托盘未运行';
  el('tray').dataset.off=!online||data.tray!=='true';
  el('overlay').textContent=!online?'等待心跳':data.overlay!=='true'?'浮窗未运行':({armed:'浮窗已就绪 · Alt + Q',hotkey_busy:'快捷键被占用',ocr_error:'屏幕识别异常 · 仍可用 Ctrl+C 查价',price_error:'行情获取失败'}[data.stage]||'浮窗运行中 · 等待游戏前台');
  el('price').textContent=stamp(data.quote_time);
  const coverage=data.coverage+(Number(data.expected)?'/'+data.expected:'');
  const delayed=Number(data.retained)||0;
  const incomplete=Number(data.coverage)<Number(data.expected)||delayed||!Number(data.base_count);
  const freshness=now-data.quote_time*1000>7200000?' · 已过期':incomplete?' · '+(delayed?delayed+' 类沿用缓存，':'')+(online&&data.overlay==='true'?'5 分钟后重试':'等待浮窗启动'):'';
  el('league').textContent=data.league?data.league+' · '+coverage+' 类 · 底材 '+(data.base_count||0)+' 组'+(Number(data.label_count)?' · 中文别名 '+data.label_count+' 个':'')+freshness+(Number(data.lineage_count)?' · 血脉宝石 '+Number(data.lineage_count)+' 种有报价，'+Number(data.lineage_localized||0)+' 种支持简繁中文':'')+(Number(data.reference_count)?' · MTM 历史参考 '+data.reference_count+' 种':''):'尚未获取';
  const fresh_labels=online&&Number(data.label_total)>0&&now-data.quote_time*1000<=7200000;
  el('label_audit').hidden=!fresh_labels;
  if(fresh_labels){
   const bases=Number(data.base_total)?' · 白底 '+Number(data.base_ready)+'/'+Number(data.base_total):'';
   el('label_summary').textContent='简繁中文匹配 '+Number(data.label_ready)+'/'+Number(data.label_total)+bases;
   el('label_detail').textContent='名称表检查于 '+stamp(data.labels_updated)+'。按有报价的物品版本统计，白底按名称单独统计。'+
    (Number(data.label_retry)?Number(data.label_retry)+' 个目录正在沿用缓存，助手将自动重试。':'')+
    (data.label_gaps?'待补全分类　'+data.label_gaps+'。':'')+
    (data.base_conflicts?'底材重名　'+data.base_conflicts+'。遇到重名请用英文物品名。':'');
  }
  el('file').textContent=stamp(data.modified);
  el('filename').textContent=data.filename||'未检测到已选文件';
  const filter=agent?.filter_sync;
  const filter_season=filter?.league?(data.league&&data.league!==filter.league?'⚠ 过滤器与物价赛季不一致 · ':'')+filter.league+' · ':'';
  el('check').textContent=filter_season+'上次检查 '+stamp(filter?.checked_at)+' · '+({installed:'已写入',current:'已是最新',failed:'同步失败',starter:'开荒版',disabled:'已停用'}[filter?.status]||'待确认');
  el('notice').textContent=pending?'已提交，等待本机确认（通常约 20 秒）':done?stamp(data.finished)+'　'+data.result:command?'请求已超时，尚未收到确认':'';
  if(done&&command.action==='settings'&&+el('seconds').value===+data.seconds&&+el('font').value===+data.font&&el('effects').value===data.effects)dirty=false;
  if(!dirty&&data.seconds){el('seconds').value=data.seconds;el('font').value=data.font;el('effects').value=data.effects||'brief';preview_effects();}
  el('effect_status').textContent=Number(data.effect_count)?(online?'本机已收录 ':'上次上报 ')+data.effect_count+' 件传奇'+(Number(data.roll_count)?' · '+Number(data.roll_count)+' 件有数值范围 · '+(Number(data.signal_count)||0)+' 件有高价组偏好':' · 资料来自站内数据库'):'等待助手同步本机词典';
  disable(!online||pending);
 }catch(error){disable(true);el('seen').textContent='连接异常 · 状态未刷新';el('notice').textContent=error.message;}
 finally{loading=false;}
}
el('sync').onclick=()=>update('sync');
el('save').onclick=()=>update('settings');
update();
setInterval(()=>{if(!document.hidden)update();},10000);
