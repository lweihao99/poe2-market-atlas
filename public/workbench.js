export const report_labels={live_character:'官方角色同步',latest_save:'本机最新存档',character_import:'导入角色模拟',current_peer:'我的角色分析',listing_compare:'装备换装试算',reference_only:'参考玩家分析',catalog_verify:'攻略阶段核实'};
export function report_label(report_data){return report_labels[report_data.analysis_mode]||'导入的角色分析';}
export function select_report_rows(report_rows,league,kind='all'){
 return report_rows.filter(report_row=>report_row.value.league===league&&(kind==='all'||(kind==='mine'?!['reference_only','catalog_verify'].includes(report_row.value.analysis_mode):report_row.value.analysis_mode===kind))).sort((left_row,right_row)=>String(right_row.value.generated_at).localeCompare(String(left_row.value.generated_at))||left_row.id.localeCompare(right_row.id));
}
export function resolve_report(report_rows,selected_id){return report_rows.find(report_row=>report_row.id===selected_id)||report_rows[0];}

export function report_bookmark(league,report_id){
 if(!league)return ''
 const key='report-selection:v1:'+league
 try{
  if(report_id)sessionStorage.setItem(key,report_id)
  return sessionStorage.getItem(key)||''
 }catch{return ''}
}

export function report_navigation(viewer){
 const heading=viewer.querySelector('.report-selected-heading')
 if(!heading)return
 const links=document.createElement('nav')
 links.className='report-jumps'
 links.setAttribute('aria-label','报告快捷操作')
 for(const [selector,label] of [['.direction-panel','提升方向'],['#bd_upgrade_rank','升级优先级'],['#recovery_plan','攻坚续航'],['.health-disclosure','角色体检'],['.tree-entry button','打开天赋树'],['.db-report','查装备与技能']]){
  const target=viewer.querySelector(selector)
  if(!target)continue
  const button=document.createElement('button')
  button.type='button'
  button.textContent=label
  button.onclick=()=>{
   if(target.tagName==='BUTTON'){target.click();return}
   if(target.tagName==='DETAILS')target.open=true
   target.tabIndex=-1
   target.focus({preventScroll:true})
   target.scrollIntoView({block:'start'})
  }
  links.append(button)
 }
 if(links.childElementCount)heading.after(links)
}

export function show_workspace(panel_name){
 const allowed_panels=['results','simulate','guides','library','brain'];
 if(!allowed_panels.includes(panel_name))return;
 if(location.hash==='#builds'){
  const url=new URL(location.href)
  url.searchParams.set('workspace',panel_name)
  history.replaceState(history.state,'',url)
 }
 for(const panel_node of document.querySelectorAll('[data-workspace-panel]'))panel_node.hidden=panel_node.dataset.workspacePanel!==panel_name;
 for(const button_node of document.querySelectorAll('[data-workspace-tab]'))button_node.setAttribute('aria-pressed',String(button_node.dataset.workspaceTab===panel_name));
}
export function init_workbench(){
 const build_view=document.getElementById('buildView');
 const old_header=build_view.querySelector('.heading');
 old_header.innerHTML='<div><p class="eyebrow">ATLAS / BUILD WORKSPACE</p><h1>BD 工作台</h1></div><button id="open_build_library" type="button">我的装备库</button>';
 const workspace_node=document.createElement('div');workspace_node.className='workspace-shell';
 workspace_node.innerHTML='<nav class="workspace-nav" aria-label="构筑工作区"><button type="button" data-workspace-tab="results" aria-pressed="true">我的分析 <span id="report_count">0</span></button><button type="button" data-workspace-tab="simulate" aria-pressed="false">模拟任务</button><button type="button" data-workspace-tab="guides" aria-pressed="false">构筑探索</button><button type="button" data-workspace-tab="library" aria-pressed="false">装备库</button><button type="button" data-workspace-tab="brain" aria-pressed="false">Brain 搜索</button></nav><div id="report_notice" class="report-notice" role="status" hidden></div><section data-workspace-panel="results" id="workspace_results"><header class="workspace-section-heading"><div><p class="eyebrow">YOUR REPORTS</p><h2>分析报告</h2><p id="report_summary">正在读取报告…</p></div><div class="actions"><button type="button" data-workspace-tab="simulate" class="primary">新建模拟</button><button type="button" id="start_import">导入角色</button><button type="button" id="refresh_reports">刷新报告</button></div></header><div class="report-controls"><button type="button" id="latest_live_report" hidden>最新角色报告</button><label>报告类型<select id="report_kind"><option value="all">全部报告</option><option value="mine">我的角色与换装</option><option value="reference_only">参考玩家</option><option value="catalog_verify">攻略核实</option></select></label><div id="report_other_leagues"></div></div><div class="report-layout"><aside id="report_index" aria-label="报告列表"></aside><div id="report_viewer" tabindex="-1"><div id="report_identity"></div></div></div></section><section data-workspace-panel="simulate" id="workspace_simulate" hidden><header class="workspace-section-heading"><div><p class="eyebrow">LOCAL SIMULATION</p><h2>模拟任务</h2><p>提交任务后可离开此页。完成后点击“查看本次报告”直达结果。</p></div></header></section><section data-workspace-panel="guides" id="workspace_guides" hidden></section><section data-workspace-panel="library" id="workspace_library" hidden></section><section data-workspace-panel="brain" id="workspace_brain" hidden></section>';
 old_header.after(workspace_node);
 const result_panel=document.getElementById('workspace_results');
 result_panel.querySelector('.actions').append(document.getElementById('health_upload').closest('label'));
 result_panel.querySelector('.workspace-section-heading').after(document.getElementById('health_message'));
 document.getElementById('report_viewer').append(document.getElementById('character_health'),document.getElementById('analysis_reports'));
 document.getElementById('workspace_simulate').append(build_view.querySelector('.auto-pob-panel'),build_view.querySelector('.advisor-section'));
 document.getElementById('workspace_guides').append(document.getElementById('build_discovery'));
 document.getElementById('workspace_library').append(document.getElementById('my_build_library'),document.getElementById('buildStatus'),document.getElementById('buildList'));
 build_view.querySelector('.character-section').remove();
 build_view.addEventListener('click',click_event=>{const tab_node=click_event.target.closest('[data-workspace-tab]');if(tab_node)show_workspace(tab_node.dataset.workspaceTab);});
 const deep_workspace=new URLSearchParams(location.search).get('workspace');
 if(deep_workspace&&location.hash==='#builds')show_workspace(deep_workspace);
 const file_label=document.getElementById('health_upload').closest('label');file_label.classList.add('compact-upload');
}
