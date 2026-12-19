const escape_text=value=>String(value??'').replace(/[&<>"']/g,char_value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char_value]));
const dimension_names={ascendancy:'职业 / 升华',main_skill:'主技能',archetype:'机制流派',active_skill:'携带技能（多选）',ninja_main_skill:'天梯主技能标签（多选）',item_usage:'装备使用率（多选）'};
export function validate_meta_snapshot(snapshot_data){
 if(!snapshot_data||snapshot_data.game!=='poe2')throw new Error('需要 PoE 2 快照');
 for(const field_name of ['league','mode','population_scope','sampling_method','metric_definition','skill_counting'])if(typeof snapshot_data[field_name]!=='string'||!snapshot_data[field_name].trim()||snapshot_data[field_name].length>300)throw new Error('缺少统计口径：'+field_name);
 if(!['public_page','user_snapshot','authorized_feed'].includes(snapshot_data.source_kind))throw new Error('来源类型无效');
 const source_url=new URL(snapshot_data.source_url);if(source_url.protocol!=='https:'||source_url.username||source_url.password)throw new Error('来源必须是 HTTPS 页面');
 if(!Number.isInteger(snapshot_data.level_floor)||snapshot_data.level_floor<1||snapshot_data.level_floor>100)throw new Error('等级门槛无效');
 if(snapshot_data.sample_size!==null&&(!Number.isInteger(snapshot_data.sample_size)||snapshot_data.sample_size<=0))throw new Error('需要准确样本量，不能由百分比反推');
 if(snapshot_data.snapshot_at!==null&&(!/(Z|[+-]\d\d:\d\d)$/.test(snapshot_data.snapshot_at)||!Number.isFinite(Date.parse(snapshot_data.snapshot_at))||Date.parse(snapshot_data.snapshot_at)>Date.now()+300000))throw new Error('快照时间须包含时区且不能在未来');
 if(snapshot_data.snapshot_at===null&&(!/(Z|[+-]\d\d:\d\d)$/.test(snapshot_data.observed_at)||!Number.isFinite(Date.parse(snapshot_data.observed_at))||Date.parse(snapshot_data.observed_at)>Date.now()+300000))throw new Error('缺少带时区的实际读取时间');
 if(!snapshot_data.dimensions||typeof snapshot_data.dimensions!=='object'||!Object.keys(snapshot_data.dimensions).length)throw new Error('缺少统计数据');
 if(snapshot_data.analysis){
  if(typeof snapshot_data.analysis.summary!=='string'||snapshot_data.analysis.summary.length>3000)throw new Error('分析摘要无效');
  for(const field_name of ['quality_notes','demand_notes','market_notes'])if(!Array.isArray(snapshot_data.analysis[field_name])||snapshot_data.analysis[field_name].length>20||snapshot_data.analysis[field_name].some(note_text=>typeof note_text!=='string'||note_text.length>2000))throw new Error('分析条目无效');
 }
 if(snapshot_data.skills_used&&(!Array.isArray(snapshot_data.skills_used)||snapshot_data.skills_used.length>10||snapshot_data.skills_used.some(skill_name=>typeof skill_name!=='string'||skill_name.length>100)))throw new Error('分析技能记录无效');
 for(const [dimension_name,dimension_rows] of Object.entries(snapshot_data.dimensions)){
  if(!dimension_names[dimension_name]||!Array.isArray(dimension_rows)||dimension_rows.length>500)throw new Error('统计分类无效');
  const seen_keys=new Set();let total_count=0;
  for(const row_data of dimension_rows){if(!row_data||typeof row_data.key!=='string'||!row_data.key.trim()||row_data.key.length>160||seen_keys.has(row_data.key)||!(row_data.count===undefined?Number.isFinite(row_data.share_pct)&&row_data.share_pct>=0&&row_data.share_pct<=100:Number.isInteger(row_data.count)&&snapshot_data.sample_size!==null&&row_data.count>=0&&row_data.count<=snapshot_data.sample_size))throw new Error('分类名称重复或人数无效');seen_keys.add(row_data.key);total_count+=row_data.count??0;}
  if(!['active_skill','ninja_main_skill','item_usage'].includes(dimension_name)&&total_count>snapshot_data.sample_size)throw new Error('单选分类人数超过样本量');
 }
 return snapshot_data;
}
export function compare_meta_snapshots(current_data,previous_data){
 validate_meta_snapshot(current_data);
 const comparison_fields=['game','league','mode','population_scope','level_floor','sampling_method','metric_definition','skill_counting','source_kind','source_url'];
 const comparable=!!previous_data&&!!current_data.snapshot_at&&!!previous_data.snapshot_at&&comparison_fields.every(field_name=>current_data[field_name]===previous_data[field_name])&&Date.parse(current_data.snapshot_at)>Date.parse(previous_data.snapshot_at);
 if(previous_data)validate_meta_snapshot(previous_data);
 return Object.fromEntries(Object.entries(current_data.dimensions).map(([dimension_name,dimension_rows])=>[dimension_name,dimension_rows.map(row_data=>{
  const previous_row=comparable?previous_data.dimensions[dimension_name]?.find(old_row=>old_row.key===row_data.key):null;
  const share=row_data.count===undefined?row_data.share_pct:100*row_data.count/current_data.sample_size;
  return {...row_data,share,change_pp:previous_row&&row_data.count!==undefined&&previous_row.count!==undefined?share-100*previous_row.count/previous_data.sample_size:null};
 }).sort((left_row,right_row)=>right_row.share-left_row.share)]));
}
export function init_season_meta(get_league){
 const panel_node=document.getElementById('meta_view');let record_rows=[],load_sequence=0,refresh_busy=false;
 panel_node.innerHTML='<header class="workspace-section-heading"><div><p class="eyebrow">SEASON INTELLIGENCE</p><h1>赛季生态</h1><p>先看谁在玩，再判断需求。热门不等于最强。</p></div><a href="https://poe.ninja/poe2/builds" target="_blank" rel="noopener noreferrer">查看公开天梯</a></header><div class="meta-actions"><button id="meta_refresh" class="primary" type="button">获取 / 更新分析</button><span>切换赛季自动运行 · 需要本机助手在线</span></div><p id="meta_status" role="status" aria-live="polite"></p><div id="meta_results"></div><details><summary>备用导入与数据说明</summary><label>导入汇总快照 <input id="meta_import" type="file" accept=".json,application/json"></label><button id="meta_template" type="button">下载填写模板</button><p>切换赛季会自动获取对应公开页面，并由本机 Codex 调用赛季生态、数据质量、构筑需求和市场雷达四项 Skills 分析。需要本机助手在线及 Codex 已登录；会使用你的 Codex 额度。成功结果复用一小时，失败后冷却十分钟。不会请求天梯内部 API；遇到访问限制会明确失败。页面刷新不能保证来源本身更新。导入为备用入口。</p><p>机制流派依据主技能、触发、图腾、召唤和转伤等机制归类。装备不同不会自动判定为不同 BD。携带技能是多选统计，不能当作主技能热度。</p></details>';
 panel_node.addEventListener('click',click_event=>{const market_button=click_event.target.closest('[data-meta-market]');if(market_button)window.dispatchEvent(new CustomEvent('meta-market-open',{detail:{item_name:market_button.dataset.metaMarket}}));});
 function render_meta(){
  const league_name=get_league();const current_rows=record_rows.filter(row_data=>row_data.kind==='meta_snapshot'&&row_data.value.league===league_name).sort((left_row,right_row)=>Date.parse(right_row.value.snapshot_at||right_row.value.observed_at)-Date.parse(left_row.value.snapshot_at||left_row.value.observed_at));
  const result_node=document.getElementById('meta_results');
  if(!current_rows.length){result_node.innerHTML='<div class="brain-empty"><h2>这个赛季还没有可信快照</h2><p>正在自动安排对应赛季的数据采集与分析。无需手动导入。电脑离线时任务会排队；有结果后此处自动更新。</p></div>';return;}
  const current_data=current_rows[0].value;validate_meta_snapshot(current_data);
  const previous_data=current_rows.slice(1).map(row_data=>row_data.value).find(row_data=>Object.values(compare_meta_snapshots(current_data,row_data)).some(dimension_rows=>dimension_rows.some(item_row=>item_row.change_pp!==null)));
  const comparison_data=compare_meta_snapshots(current_data,previous_data);
  const analysis_data=current_data.analysis;
  const report_age=Date.now()-Date.parse(current_data.observed_at||current_data.snapshot_at);
  const analysis_html=analysis_data?'<section class="brain-result-card meta-analysis"><p class="eyebrow">自动分析 · '+escape_text(current_data.skills_used?.length||0)+' 项 Skills</p><h2>本赛季看点</h2><p>'+escape_text(analysis_data.summary)+'</p>'+[['demand_notes','需求观察'],['market_notes','市场观察'],['quality_notes','数据质量']].map(([field_name,label_text])=>'<details '+(field_name==='demand_notes'?'open':'')+'><summary>'+label_text+'</summary><ul>'+ (analysis_data[field_name]||[]).map(note_text=>'<li>'+escape_text(note_text)+'</li>').join('')+'</ul></details>').join('')+'<details><summary>本次执行的 Skills</summary><p>'+escape_text((current_data.skills_used||[]).join(' · '))+'</p></details></section>':'';
  result_node.innerHTML='<p class="meta-freshness">'+(current_data.acquisition==='automatic_local_codex'?'自动采集':'手动导入')+' · '+(report_age>3600000?'旧结果（超过一小时），更新完成前继续显示':'一小时内获取')+'</p>'+analysis_html+'<div class="brain-kpis"><div><strong>'+(current_data.sample_size?.toLocaleString()||'未知')+'</strong><span>当前样本角色</span></div><div><strong>'+escape_text(current_data.mode)+'</strong><span>模式 · Lv '+current_data.level_floor+'+</span></div><div><strong>'+(previous_data?'可比历史':'单次快照')+'</strong><span>'+(previous_data?'前次样本 '+previous_data.sample_size:'不计算趋势')+'</span></div></div><p>'+escape_text(current_data.league)+' · '+escape_text(current_data.population_scope)+' · '+escape_text(current_data.snapshot_at||('源更新时间未知；页面读取于 '+current_data.observed_at))+' · <a target="_blank" rel="noopener noreferrer" href="'+escape_text(current_data.source_url)+'">数据来源</a></p>'+(previous_data?'<p>比较时间：'+escape_text(previous_data.snapshot_at)+' → '+escape_text(current_data.snapshot_at||('源更新时间未知；页面读取于 '+current_data.observed_at))+'</p>':'')+'<div class="meta-grid">'+Object.entries(comparison_data).map(([dimension_name,dimension_rows])=>'<section class="brain-result-card"><h2>'+dimension_names[dimension_name]+'</h2><table><thead><tr><th>分类</th><th>份额</th><th>变化</th></tr></thead><tbody>'+dimension_rows.slice(0,20).map(row_data=>'<tr><td>'+escape_text(row_data.key)+(dimension_name==='item_usage'?'<br><button type="button" data-meta-market="'+escape_text(row_data.key)+'">查看行情</button>':'')+'</td><td>'+row_data.share.toFixed(1)+'%<small> '+(row_data.count===undefined?'页面百分比 · 人数未知':row_data.count+' 人')+'</small></td><td>'+(row_data.change_pp===null?'暂无':(row_data.change_pp>0?'+':'')+row_data.change_pp.toFixed(1)+' pp')+'</td></tr>').join('')+'</tbody></table></section>').join('')+'</div><section class="brain-result-card"><h2>如何理解装备需求</h2><p>热度只是需求线索。装备使用率来自同一页面样本，属于观察线索，尚未建立与具体技能的因果关联。先在 BD 工作台核对必要机制、替代装备和启动门槛，再查看行情及流动性。当前尚未核实各技能与装备的联合使用率，不把这些榜单直接转成购买建议。</p><a href="#builds">核对构筑机制</a> · <a href="#market">查看行情与涨跌</a></section>';
 }
 async function refresh_meta(manual_retry=false){
  const league_name=get_league();if(!league_name)return;
  const request_sequence=++load_sequence;
  document.getElementById('meta_status').textContent='正在检查 '+league_name+' 的自动分析任务…';
  try{
   const response_rows=await Promise.all([fetch('/api/records'),fetch('/api/pob/jobs')]);
   if(response_rows.some(response_data=>!response_data.ok))throw new Error('暂时无法读取任务与结果，请重试');
   const [loaded_rows,jobs_data]=await Promise.all(response_rows.map(response_data=>response_data.json()));
   if(request_sequence!==load_sequence||league_name!==get_league())return;
   record_rows=loaded_rows;render_meta();
   let job_data=jobs_data.jobs.find(row_data=>row_data.preset==='season_meta'&&row_data.league===league_name);
   const job_age=job_data?Date.now()-Date.parse(job_data.finished_at||job_data.created_at):Infinity;
   const pending_job=job_data&&['queued','running'].includes(job_data.status);
   if(!pending_job&&(!job_data||manual_retry&&job_data.status==='failed'||job_age>=(job_data.status==='succeeded'?3600000:600000))){
    const queue_response=await fetch('/api/pob/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preset:'season_meta',league:league_name,budget:1,retry_failed:manual_retry===true})});
    const queued_data=await queue_response.json();if(!queue_response.ok)throw new Error(queued_data.error||'自动分析排队失败');
    if(request_sequence!==load_sequence||league_name!==get_league())return;
    job_data={...job_data,...queued_data};
   }
   const runner_online=jobs_data.runner&&Date.now()-Date.parse(jobs_data.runner.last_seen)<90000;
   const status_text=job_data?.status==='running'?'自动读取公开页并调用 Skills 分析中，通常需要几分钟':job_data?.status==='queued'?(runner_online?'已排队，本机将自动处理':'已排队 · 本机离线，启动电脑上的助手后会自动继续'):job_data?.status==='failed'?'上次失败：'+(job_data.error||'请稍后重试')+'（处理原因后可点更新重试）':'自动分析已完成 · 一小时内复用，过期后自动获取';
   document.getElementById('meta_status').textContent=league_name+' · '+status_text;
   document.getElementById('meta_refresh').disabled=['queued','running'].includes(job_data?.status);
  }catch(error_data){if(request_sequence===load_sequence&&league_name===get_league())document.getElementById('meta_status').textContent=error_data.message;}
 }
 document.getElementById('meta_refresh').onclick=()=>refresh_meta(true);
 setInterval(()=>{if(!document.hidden&&location.hash==='#meta'&&!refresh_busy){refresh_busy=true;refresh_meta().finally(()=>{refresh_busy=false;});}},15000);
 document.getElementById('meta_import').onchange=async input_event=>{const file_data=input_event.target.files[0];if(!file_data)return;try{if(file_data.size>150000)throw new Error('文件超过 150 KB');const snapshot_data=validate_meta_snapshot(JSON.parse(await file_data.text()));if(snapshot_data.league!==get_league())throw new Error('快照赛季与顶部选择不符，请先切换赛季');const response_data=await fetch('/api/records?kind=meta_snapshot&id='+crypto.randomUUID(),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot_data)});if(!response_data.ok)throw new Error('保存失败，请重试');await refresh_meta();}catch(error_data){document.getElementById('meta_status').textContent=error_data.message;}finally{input_event.target.value='';}};
 document.getElementById('meta_template').onclick=()=>{const template_data={game:'poe2',league:get_league(),mode:'SC Trade',population_scope:'请填写页面筛选范围',level_floor:1,sampling_method:'公开页面人工汇总',metric_definition:'角色计数',skill_counting:'main_skill_exclusive',source_kind:'public_page',source_url:'https://poe.ninja/poe2/builds',snapshot_at:'请填写源快照时间，如 2026-12-04T12:00:00Z',sample_size:0,dimensions:{ascendancy:[],main_skill:[],archetype:[]}};const blob_url=URL.createObjectURL(new Blob([JSON.stringify(template_data,null,2)],{type:'application/json'}));const link_node=document.createElement('a');link_node.href=blob_url;link_node.download='season-snapshot-template.json';link_node.click();setTimeout(()=>URL.revokeObjectURL(blob_url),1000);};
 window.addEventListener('meta-view-ready',()=>refresh_meta());if(location.hash==='#meta')refresh_meta();
}

