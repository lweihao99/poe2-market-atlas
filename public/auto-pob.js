import {report_labels} from './workbench.js';
export function init_auto_pob(get_league,on_report_ready,on_open_report){
 const form_node=document.getElementById('auto_pob_form');
 const message_node=document.getElementById('auto_pob_message');
 const status_node=document.getElementById('auto_pob_status');
 let refresh_busy=false;
 let refresh_pending=false;
 const seen_reports=new Set();
 document.addEventListener('click',click_event=>{
  if(click_event.target.id!=='start_import')return;
  document.querySelector('[data-workspace-tab="simulate"]').click();
  preset_node.value='character_import';preset_node.dispatchEvent(new Event('change'));
  document.getElementById('import_text').focus();
 });
 const preset_node=document.getElementById('auto_pob_preset');
 const listing_workspace=document.getElementById('listing_workspace');
 const listing_inputs=document.getElementById('listing_inputs');
 const preset_labels={...report_labels,game_guide:'游戏天赋指引'};
 const slot_options=[['Helmet','头盔'],['Body Armour','胸甲'],['Gloves','手套'],['Boots','鞋子'],['Amulet','项链'],['Belt','腰带'],['Ring 1','戒指 1'],['Ring 2','戒指 2'],['Weapon 1','主手'],['Weapon 2','副手']];
 let listing_sequence=0;
 function update_listing_controls(){
  document.querySelector('#auto_pob_form button[type=submit]').textContent=preset_node.value==='character_import'?'导入角色或安装指引':preset_node.value==='live_character'?'同步角色并模拟':'提交自动模拟';
  document.getElementById('live_hint').hidden=preset_node.value!=='live_character';
  document.getElementById('save_hint').hidden=preset_node.value!=='latest_save';
  const preset_help={
   current_peer:'使用本机登记的存档。跨赛季时仅分析历史角色，不进行玩家对比。',
   reference_only:'仅验证参考玩家的存档。跨赛季时按历史存档分析，不生成购买建议。',
   listing_compare:'使用本机登记的角色试算挂单，登记存档和所选赛季必须一致。'
  };
  const preset_hint=document.getElementById('preset_hint');
  preset_hint.textContent=preset_help[preset_node.value]||'';
  preset_hint.hidden=!preset_hint.textContent;
  const listing_mode=preset_node.value==='listing_compare';
  document.getElementById('auto_pob_budget').disabled=preset_node.value==='character_import';
  document.getElementById('import_panel').hidden=preset_node.value!=='character_import';
  listing_workspace.hidden=!listing_mode;
  for(const field_node of listing_inputs.querySelectorAll('input,textarea,select'))field_node.disabled=!listing_mode;
  document.getElementById('add_listing').disabled=listing_inputs.children.length>=5;
 }
 function add_listing(){
  if(listing_inputs.children.length>=5)return;
  listing_sequence++;
  const listing_node=document.createElement('fieldset');listing_node.className='listing-input';
  listing_node.innerHTML='<legend>候选 '+listing_sequence+'</legend><div class="listing-fields"><label>替换部位<select data-listing-slot>'+slot_options.map(([slot_value,slot_label])=>'<option value="'+slot_value+'">'+slot_label+'</option>').join('')+'</select></label><label>报价（div）<input data-listing-price type="number" min="0.001" step="any" required placeholder="例如 2.5"></label><label class="listing-link">官方链接（可选）<input data-listing-url type="url" maxlength="2000" placeholder="当前赛季的交易搜索链接"></label></div><label>完整装备文本<textarea data-listing-raw required minlength="20" maxlength="20000" rows="5" placeholder="Rarity: Rare&#10;装备名称、底材与全部词缀"></textarea></label><button type="button" data-remove-listing>移除此候选</button>';
  listing_node.querySelector('[data-remove-listing]').onclick=()=>{listing_node.remove();update_listing_controls();};
  listing_inputs.append(listing_node);update_listing_controls();
 }
 document.getElementById('add_listing').onclick=add_listing;
 preset_node.addEventListener('change',()=>{if(preset_node.value==='listing_compare'&&!listing_inputs.children.length)add_listing();update_listing_controls();});
 update_listing_controls();
 const escape_text=text_value=>String(text_value??'').replace(/[&<>"']/g,char_value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char_value]));
 const status_labels={queued:'排队等待本机',running:'本机模拟中',succeeded:'计算完成',failed:'模拟失败'};
 document.getElementById('auto_pob_jobs').addEventListener('click',click_event=>{const report_button=click_event.target.closest('[data-job-report]');if(report_button)on_open_report(report_button.dataset.jobReport);});
 async function refresh_jobs(){
  if(document.hidden||location.hash!=='#builds')return;
  if(refresh_busy){refresh_pending=true;return;}
  refresh_busy=true;
  try{
   const response=await fetch('/api/pob/jobs');
   if(!response.ok)throw new Error('任务状态暂时无法读取');
   const response_data=await response.json();
   response_data.jobs=response_data.jobs.filter(job_row=>!job_row.preset.startsWith('brain_')&&job_row.preset!=='season_meta');
   const runner_data=response_data.runner;
   const online=runner_data&&Date.now()-Date.parse(runner_data.last_seen)<90000;
   status_node.textContent=online?(runner_data.state==='busy'?'本机在线 · 正在计算':'本机在线 · 可接收任务'):'本机离线或尚未连接 · 新任务会等待';
   document.getElementById('auto_pob_jobs').innerHTML=response_data.jobs.filter(job_row=>job_row.league===get_league()).map(job_row=>'<li data-status="'+escape_text(job_row.status)+'"><strong>'+escape_text(preset_labels[job_row.preset]||job_row.preset)+'</strong><span>'+escape_text((job_row.preset==='game_guide'?{queued:'等待本机',running:'安装中',succeeded:'安装完成',failed:'安装失败'}:status_labels)[job_row.status]||job_row.status)+(job_row.cache_hit?' · 复用 6 小时内结果':'')+'</span><small>'+(job_row.preset==='game_guide'?escape_text(job_row.guide_name)+' · '+job_row.node_count+' 节点 · '+(job_row.installed_file?'已安装至 BuildPlanner / '+escape_text(job_row.installed_file)+' · ':''):escape_text(job_row.league)+' · 预算 '+escape_text(job_row.budget)+' div · ')+escape_text(new Date(job_row.created_at).toLocaleString('zh-CN'))+'</small>'+(job_row.error?'<p>'+escape_text(job_row.error)+'</p>':'')+(job_row.status==='succeeded'&&job_row.report_id?'<button type="button" class="primary" data-job-report="'+escape_text(job_row.report_id)+'">查看本次报告</button>':'')+'</li>').join('')||'<li>当前赛季暂无模拟任务。</li>';
   const completed_jobs=response_data.jobs.filter(job_row=>job_row.status==='succeeded'&&job_row.report_id);
   const unseen_jobs=completed_jobs.filter(job_row=>!seen_reports.has(job_row.report_id));
   if(unseen_jobs.length){
    const reports_loaded=await on_report_ready(unseen_jobs);
    if(reports_loaded)for(const job_row of unseen_jobs)seen_reports.add(job_row.report_id);
    else message_node.textContent='计算完成，但报告暂未读取成功。可点击“查看本次报告”重试。';
   }
   const latest_job=completed_jobs.filter(job_row=>job_row.league===get_league()).sort((left_row,right_row)=>String(right_row.finished_at||right_row.created_at).localeCompare(String(left_row.finished_at||left_row.created_at)))[0];
   const notice_node=document.getElementById('report_notice');notice_node.hidden=!latest_job;
   if(latest_job)notice_node.innerHTML='<div><strong>分析已完成</strong><span>'+escape_text(preset_labels[latest_job.preset]||latest_job.preset)+' · '+escape_text(latest_job.league)+' · '+escape_text(new Date(latest_job.finished_at||latest_job.created_at).toLocaleString('zh-CN'))+'</span></div><button type="button" data-report-id="'+escape_text(latest_job.report_id)+'">查看本次报告</button>';
  }catch(error){status_node.textContent=error.message;}finally{refresh_busy=false;if(refresh_pending){refresh_pending=false;queueMicrotask(refresh_jobs);}}
 }
 form_node.onsubmit=async submit_event=>{
  submit_event.preventDefault();
  const submit_button=form_node.querySelector('button[type=submit]');submit_button.disabled=true;
  message_node.textContent='正在提交…';
  try{
   const candidates=[...listing_inputs.children].map(listing_node=>({slot:listing_node.querySelector('[data-listing-slot]').value,price_divine:Number(listing_node.querySelector('[data-listing-price]').value),source_url:listing_node.querySelector('[data-listing-url]').value.trim(),raw:listing_node.querySelector('[data-listing-raw]').value.trim()}));
   if(preset_node.value==='listing_compare'&&!candidates.length)throw new Error('请至少添加一件装备');
   const build_code=preset_node.value==='character_import'?await read_character():undefined;
   const guide_mode=build_code?.startsWith('{');
   const response=await fetch('/api/pob/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preset:guide_mode?'game_guide':preset_node.value,build_code,live_options:preset_node.value==='live_character'?{skill:document.getElementById('live_skill').value.trim(),weapon_set:Number(document.getElementById('live_set').value)}:undefined,include_bundle:preset_node.value==='listing_compare'&&document.getElementById('include_bundle').checked,candidates:preset_node.value==='listing_compare'?candidates:undefined,league:get_league(),budget:guide_mode?1:Number(document.getElementById('auto_pob_budget').value)||1})});
   const response_data=await response.json();
   if(!response.ok)throw new Error(response_data.error||'提交失败');
   message_node.textContent=guide_mode?'已提交安装，任务列表显示「已安装」后，在游戏天赋树中选择该指引。':response_data.reused?'已有同类任务正在等待或计算，本次填写未提交；请在完成后再次提交。':'任务已提交。完成后点击“查看本次报告”，或进入“我的分析”。';
   await refresh_jobs();
  }catch(error){message_node.textContent=error.message;}finally{submit_button.disabled=false;}
 };
 setInterval(refresh_jobs,15000);
 window.addEventListener('hashchange',refresh_jobs);
 window.addEventListener('pob-task-submitted',refresh_jobs);
 document.addEventListener('visibilitychange',refresh_jobs);
 document.getElementById('league').addEventListener('change',()=>queueMicrotask(refresh_jobs));
 const league_observer=new MutationObserver(refresh_jobs);
 league_observer.observe(document.getElementById('league'),{childList:true});
 refresh_jobs();
}
const import_text=document.getElementById('import_text');
const import_file=document.getElementById('import_file');
async function read_character(){
 const file_data=import_file.files[0];
 if((file_data?.size||import_text.value.length)>2000000)throw Error('角色文件超过 2 MB');
 const raw_data=file_data?new Uint8Array(await file_data.arrayBuffer()):new TextEncoder().encode(import_text.value);
 let xml_text=new TextDecoder().decode(raw_data).trim();
 if(!xml_text)throw Error('请先粘贴分享码或选择文件');
 if(xml_text.startsWith('{')){
  let guide_data;
  try{guide_data=JSON.parse(xml_text);}catch{throw Error('游戏指引 JSON 不完整');}
  if(!guide_data.name||!Array.isArray(guide_data.passives)||!guide_data.passives.length)throw Error('请选择包含天赋节点的游戏 .build 文件');
  const guide_text=JSON.stringify(guide_data);
  if(new TextEncoder().encode(JSON.stringify(guide_text)).length>140000)throw Error('指引过大，请精简至 140 KB 以内');
  return guide_text;
 }
 if(!xml_text.startsWith('<')){
  try{
   const bytes=raw_data[0]===120&&((120*256+raw_data[1])%31===0)?raw_data:Uint8Array.from(atob(xml_text.replace(/\s/g,'').replace(/-/g,'+').replace(/_/g,'/')),symbol=>symbol.charCodeAt(0));
   const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
   const chunks=[];let total_size=0;
   while(true){
    const {value,done}=await reader.read();if(done)break;
    total_size+=value.length;if(total_size>2000000){await reader.cancel();throw Error();}
    chunks.push(value);
   }
   xml_text=(await new Blob(chunks).text()).trim();
  }catch{throw Error('无法解码，请使用完整的 PoB 2 分享码或 XML 文件，解压后不超过 2 MB');}
 }
 if(/<!DOCTYPE|<!ENTITY/i.test(xml_text)||!new DOMParser().parseFromString(xml_text,'application/xml').querySelector(':root:is(PathOfBuilding2) > Build'))throw Error('未识别到 PoB 2 角色，请检查文件内容');
 const packed_data=await new Response(new Blob([xml_text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
 if(packed_data.byteLength>105000)throw Error('压缩后超过 105 KB，请精简构筑');
 return btoa(Array.from(new Uint8Array(packed_data),byte_data=>String.fromCharCode(byte_data)).join('')).replace(/\+/g,'-').replace(/\//g,'_');
}
if(import_text&&import_file){
 import_text.oninput=()=>{import_file.value='';document.querySelector('#auto_pob_form button[type=submit]').textContent='导入角色或安装指引';};
 import_file.onchange=async()=>{
  const selected_file=import_file.files[0];
  if(selected_file)import_text.value='';
  const game_file=selected_file&&(await selected_file.slice(0,256).text()).trimStart().startsWith('{');
  if(import_file.files[0]!==selected_file)return;
  document.querySelector('#auto_pob_form button[type=submit]').textContent=game_file?'安装游戏天赋指引':'提交自动模拟';
 };
}
