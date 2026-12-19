import {render_report} from '/advisor.js';
const get_element=element_id=>document.getElementById(element_id);
const csrf_token=document.querySelector('meta[name="csrf-token"]').content;
let download_url;
async function read_json(request_url,request_options){
 const response_data=await fetch(request_url,request_options);
 const response_body=await response_data.json();
 if(!response_data.ok)throw new Error(response_body.error||'请求失败');
 return response_body;
}
async function initialize_local(){
 try{
  const setup_data=await read_json('/info');
  for(const build_item of setup_data.builds){const option_node=new Option(build_item.name,build_item.id);get_element('build_id').add(option_node);}
  if(setup_data.defaults?.build_id){get_element('build_id').value=setup_data.defaults.build_id;get_element('peer_code').value=setup_data.defaults.peer_code;get_element('peer_name').value=setup_data.defaults.peer_name;get_element('peer_url').value=setup_data.defaults.peer_url||'';}
  get_element('league_id').add(new Option('请选择实际游玩赛季',''));
  if(!setup_data.defaults?.peer_code)get_element('reference_settings').open=true;
  for(const league_item of setup_data.leagues)get_element('league_id').add(new Option(league_item.name,league_item.id));
  get_element('league_id').value=setup_data.defaults?.league||localStorage.getItem('pob-league')||'';
 }catch(error){get_element('analysis_status').textContent=error.message;get_element('run_analysis').disabled=true;}
}
get_element('analysis_form').addEventListener('submit',async submit_event=>{
 submit_event.preventDefault();get_element('run_analysis').disabled=true;
 get_element('analysis_status').textContent='正在运行 PoB 换装模拟…';get_element('run_analysis').textContent='计算中…';get_element('analysis_result').setAttribute('aria-busy','true');
 get_element('analysis_result').replaceChildren();get_element('download_report').hidden=true;
 try{
  if(!get_element('league_id').value)throw new Error('请选择实际游玩赛季，不能使用列表默认值');
  localStorage.setItem('pob-league',get_element('league_id').value);
  const item_raw=get_element('item_raw').value.trim();
  const references=[];
  if(get_element('peer_code').value.trim())references.push({name:get_element('peer_name').value||'参考玩家',source_url:get_element('peer_url').value,code:get_element('peer_code').value});
  for(const peer_file of get_element('peer_files').files){if(peer_file.size>2000000)throw new Error('参考文件过大');references.push({name:peer_file.name,code:await peer_file.text(),source_url:''});}
  if(references.length>10)throw new Error('最多导入 10 份参考 BD');
  const request_body={references,locked_slots:get_element('locked_slots').value.split(',').map(slot_name=>slot_name.trim()).filter(Boolean),required_lines:get_element('required_lines').value.split('\n').map(mod_line=>mod_line.trim()).filter(Boolean),build_id:get_element('build_id').value,code:get_element('build_code').value,league:get_element('league_id').value,budget:Number(get_element('budget_value').value),auto_market:get_element('auto_market').checked,manual_candidates:item_raw?[{raw:item_raw,name:'手动候选',price_divine:Number(get_element('item_price').value),source_url:get_element('item_url').value}]:[]};
  const report_data=await read_json('/analyze',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf_token},body:JSON.stringify(request_body)});
  get_element('analysis_result').innerHTML=render_report(report_data);
  if(download_url)URL.revokeObjectURL(download_url);
  download_url=URL.createObjectURL(new Blob([JSON.stringify(report_data,null,2)],{type:'application/json'}));
  get_element('download_report').href=download_url;get_element('download_report').download='pob-analysis.json';get_element('download_report').hidden=false;
  get_element('analysis_status').textContent='计算完成 · 已生成升级目标';get_element('analysis_result').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
 }catch(error){get_element('analysis_status').textContent=error.message;}
 finally{get_element('run_analysis').disabled=false;get_element('run_analysis').textContent='计算均衡升级';get_element('analysis_result').setAttribute('aria-busy','false');}
});
initialize_local();
