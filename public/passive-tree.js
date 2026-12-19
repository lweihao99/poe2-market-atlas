import {mount_strategy} from './jewel-guide.js'
export function tree_paths(report_data){
 const seen_paths=new Set();
 return (report_data.growth_plan?.budgets||[]).flatMap(budget_row=>budget_row.paths||[]).filter(path_row=>{const path_key=path_row.nodes.map(node_row=>node_row.id).join(',');if(seen_paths.has(path_key))return false;seen_paths.add(path_key);return true;});
}
export function mount_passive_tree(root_node,report_data){
 const panel_node=document.createElement('section');panel_node.className='tree-entry';
 const open_button=document.createElement('button');open_button.type='button';open_button.className='primary';open_button.textContent='打开天赋树 ↗';
 const hint_node=document.createElement('p');hint_node.textContent='查看已点天赋、推荐路线和节点效果；支持缩放与拖动。';
 panel_node.append(open_button,hint_node);const growth_panel=root_node.querySelector('.growth-panel');(growth_panel||root_node).prepend(panel_node);
 const trials=report_data.passive_trials
 const open_tree=async(initial=null,profile=trials?.profiles?.[0])=>{
  const dialog_node=document.createElement('dialog');dialog_node.className='passive-dialog';
  dialog_node.innerHTML='<header><div><h2>天赋树</h2><p data-tree-status>正在读取匹配版本…</p></div><button type="button" data-close aria-label="关闭天赋树">关闭 ×</button></header><div class="tree-toolbar"><label>查看路线 <select data-path><option value="">当前天赋</option></select></label><button data-fit>定位当前 / 路线</button><button data-all>全树</button><button data-plus aria-label="放大天赋树">＋</button><button data-minus aria-label="缩小天赋树">−</button></div><div class="tree-body"><canvas tabindex="0" aria-label="天赋树画布，可拖动、滚轮缩放；方向键平移，加减键缩放。也可在右侧搜索节点。"></canvas><aside><div data-steps></div><label>搜索节点<input data-search placeholder="节点名称或 ID"></label><select data-results size="5" aria-label="节点搜索结果"></select><h3 data-name>点击节点查看</h3><p data-state></p><div data-stats></div><p class="helper">金色为通用点，紫色为武器专属，青色为新增，红色为拟退点。仅供查看，不会修改 PoB 或游戏加点。</p><p class="helper">按 PoB 坐标绘制的简化树图，连线为直线；珠宝改写后的效果请以 PoB 计算为准。</p></aside></div>';
  root_node.append(dialog_node);dialog_node.querySelector('[data-close]').onclick=()=>dialog_node.close();dialog_node.onclose=()=>dialog_node.remove();dialog_node.showModal();
  const status_node=dialog_node.querySelector('[data-tree-status]');
  const tree_version=String(report_data.current_profile?.tree_version||report_data.growth_plan?.tree_version||'').trim().replace('.','_');
  if(!['0_5','1_0'].includes(tree_version)){status_node.textContent=tree_version?'暂未收录 PoB 天赋树 '+tree_version+'，请更新天赋数据。':'报告缺少版本，请重新模拟角色。';return;}
  try{
   const response_data=await fetch('/passive-tree-'+tree_version+'.json');if(!response_data.ok)throw Error('fetch');const tree_data=await response_data.json();if(!dialog_node.isConnected)return;if(tree_data.version!==tree_version)throw Error('version');
   const node_map=new Map(tree_data.nodes.map(node_row=>[node_row.id,node_row]));
   const allocated_nodes=new Set(report_data.current_profile?.allocated_nodes||[]);const weapon_sets=new Map(Object.entries(trials?.sets||{}).flatMap(([key,ids])=>ids.map(id=>[id,key])))
   const routes=profile?[...(initial?[initial]:[]),...profile.paths.map(entry=>entry.route),...(profile.socket?[profile.socket.route]:[])]:[]
   const path_rows=profile?routes.filter((row,index)=>routes.findIndex(other=>other.id===row.id&&other.refund===row.refund)===index).map(route=>({route,name:node_map.get(route.id)?.name,points:route.ids.length,nodes:route.ids.map(id=>node_map.get(id))})):tree_paths(report_data)
   let active_route=null;let selected_nodes=new Set();let focused_id=null;
   const path_select=dialog_node.querySelector('[data-path]');path_rows.forEach((path_row,path_index)=>{const option_node=document.createElement('option');option_node.value=String(path_index);option_node.textContent=(path_row.route?.refund?'等点替换 · ':'')+path_row.name+' · 新增 '+path_row.points+' 点';path_select.append(option_node);});
   status_node.textContent='PoB 树 '+tree_version.replace('_','.')+' · '+tree_data.nodes.length+' 节点 · '+(allocated_nodes.size?'已定位 '+[...allocated_nodes].filter(id=>node_map.has(id)).length+' / '+allocated_nodes.size+' 个已点节点':'旧报告无已点记录，请重新模拟以高亮当前天赋');
   const canvas_node=dialog_node.querySelector('canvas');const context_data=canvas_node.getContext('2d');let zoom_value=0.1,center_x=0,center_y=0;let drag_data=null;
   const draw_tree=()=>{
    const width_value=canvas_node.clientWidth,height_value=canvas_node.clientHeight;canvas_node.width=width_value*devicePixelRatio;canvas_node.height=height_value*devicePixelRatio;context_data.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0);context_data.clearRect(0,0,width_value,height_value);
    const screen_point=node_row=>[(node_row.x-center_x)*zoom_value+width_value/2,(node_row.y-center_y)*zoom_value+height_value/2];
    for(const node_row of tree_data.nodes){const [node_x,node_y]=screen_point(node_row);for(const linked_id of node_row.links){const linked_node=node_map.get(linked_id);if(!linked_node)continue;const [link_x,link_y]=screen_point(linked_node);context_data.strokeStyle=selected_nodes.has(node_row.id)&& (selected_nodes.has(linked_id)||allocated_nodes.has(linked_id))||selected_nodes.has(linked_id)&&allocated_nodes.has(node_row.id)?'#62e6cb':allocated_nodes.has(node_row.id)&&allocated_nodes.has(linked_id)?'#dfb859':'#334258';context_data.lineWidth=2;context_data.beginPath();context_data.moveTo(node_x,node_y);context_data.lineTo(link_x,link_y);context_data.stroke();}}
    for(const node_row of [...tree_data.nodes].sort((left_node,right_node)=>Number(allocated_nodes.has(left_node.id)||selected_nodes.has(left_node.id))-Number(allocated_nodes.has(right_node.id)||selected_nodes.has(right_node.id)))){const [node_x,node_y]=screen_point(node_row);if(node_x< -20||node_y< -20||node_x>width_value+20||node_y>height_value+20)continue;context_data.beginPath();context_data.arc(node_x,node_y,Math.max(allocated_nodes.has(node_row.id)||selected_nodes.has(node_row.id)?2:0.8,Math.min(node_row.kind==='normal'?4:7,zoom_value*(node_row.kind==='normal'?22:38))),0,Math.PI*2);context_data.fillStyle=node_row.id===active_route?.refund?'#ff785f':selected_nodes.has(node_row.id)?'#62e6cb':weapon_sets.has(node_row.id)?'#ba93ff':allocated_nodes.has(node_row.id)?'#dfb859':'#48566b';context_data.fill();if(focused_id===node_row.id){context_data.strokeStyle='white';context_data.lineWidth=3;context_data.stroke();}if(zoom_value>0.35&&(node_row.kind!=='normal'||selected_nodes.has(node_row.id))){context_data.font='12px sans-serif';context_data.fillStyle='#e2e8f0';context_data.fillText(node_row.name,node_x+10,node_y);}}
    if(active_route){
     const ids=[active_route.root,...active_route.ids]
     ids.forEach((id,index)=>{
      const [x,y]=screen_point(node_map.get(id))
      context_data.beginPath();context_data.arc(x,y,11,0,Math.PI*2);context_data.fillStyle=index?'#62e6cb':'#dfb859';context_data.fill()
      context_data.fillStyle='#061524';context_data.font='bold 12px system-ui';context_data.textAlign='center';context_data.fillText(index?String(index):'起',x,y+4);context_data.textAlign='left'
     })
    }
   };
   const fit_nodes=node_ids=>{const node_rows=node_ids.map(node_id=>node_map.get(node_id)).filter(Boolean);if(!node_rows.length)return;const x_rows=node_rows.map(node_row=>node_row.x),y_rows=node_rows.map(node_row=>node_row.y);const min_x=Math.min(...x_rows),max_x=Math.max(...x_rows),min_y=Math.min(...y_rows),max_y=Math.max(...y_rows);center_x=(min_x+max_x)/2;center_y=(min_y+max_y)/2;zoom_value=Math.min(0.7,(canvas_node.clientWidth-70)/Math.max(500,max_x-min_x),(canvas_node.clientHeight-70)/Math.max(500,max_y-min_y));draw_tree();};
   const show_node=node_id=>{const node_row=node_map.get(node_id);if(!node_row)return;focused_id=node_id;dialog_node.querySelector('[data-name]').textContent=node_row.name;dialog_node.querySelector('[data-state]').textContent='#'+node_id+' · '+(active_route?.refund===node_id?'拟退点':selected_nodes.has(node_id)?'推荐新增':weapon_sets.has(node_id)?'武器组 '+weapon_sets.get(node_id):allocated_nodes.has(node_id)?'通用已分配':'未分配 / 旧报告未提供分配');const stats_node=dialog_node.querySelector('[data-stats]');stats_node.replaceChildren();if(trials?.equipped?.[node_id])stats_node.textContent=trials.equipped[node_id];for(const stat_text of node_row.stats){const text_node=document.createElement('p');text_node.textContent=stat_text;stats_node.append(text_node);}draw_tree();};
   const focus_route=()=>fit_nodes(active_route?[active_route.root,...active_route.ids]:selected_nodes.size?[...selected_nodes]:allocated_nodes.size?[...allocated_nodes]:[...node_map.keys()]);
   path_select.onchange=()=>{
    const row=path_select.value===''?null:path_rows[Number(path_select.value)]
    active_route=row?.route||null
    selected_nodes=new Set(row?.nodes.map(node=>node.id)||[])
    const steps=dialog_node.querySelector('[data-steps]')
    steps.replaceChildren()
    const step=(id,label)=>{
     const button=document.createElement('button')
     button.type='button';button.textContent=label+' · '+node_map.get(id)?.name+' #'+id
     button.onclick=()=>{fit_nodes([id]);show_node(id)}
     steps.append(button)
    }
    if(active_route?.refund)step(active_route.refund,'先核对退点 · 武器组 '+(active_route.mode||'通用'))
    if(active_route)step(active_route.root,'已点起点')
    row?.nodes.forEach((node,index)=>step(node.id,'第 '+(index+1)+' 点'))
    focus_route()
    if(row)show_node(row.nodes.at(-1)?.id??active_route.root)
   }
   dialog_node.querySelector('[data-fit]').onclick=focus_route;dialog_node.querySelector('[data-all]').onclick=()=>fit_nodes([...node_map.keys()]);
   const change_zoom=factor_value=>{zoom_value=Math.max(0.015,Math.min(2,zoom_value*factor_value));draw_tree();};
   dialog_node.querySelector('[data-plus]').onclick=()=>change_zoom(1.4);dialog_node.querySelector('[data-minus]').onclick=()=>change_zoom(1/1.4);
   canvas_node.onwheel=event_data=>{event_data.preventDefault();change_zoom(event_data.deltaY<0?1.15:1/1.15);};
   canvas_node.onpointerdown=event_data=>{drag_data={x:event_data.clientX,y:event_data.clientY,start_x:event_data.clientX,start_y:event_data.clientY};canvas_node.setPointerCapture(event_data.pointerId);};
   canvas_node.onpointermove=event_data=>{if(!drag_data)return;center_x-=(event_data.clientX-drag_data.x)/zoom_value;center_y-=(event_data.clientY-drag_data.y)/zoom_value;drag_data.x=event_data.clientX;drag_data.y=event_data.clientY;draw_tree();};
   canvas_node.onpointerup=event_data=>{if(drag_data&&Math.hypot(event_data.clientX-drag_data.start_x,event_data.clientY-drag_data.start_y)<5){const rect_data=canvas_node.getBoundingClientRect();const point_x=(event_data.clientX-rect_data.left-canvas_node.clientWidth/2)/zoom_value+center_x,point_y=(event_data.clientY-rect_data.top-canvas_node.clientHeight/2)/zoom_value+center_y;let closest_node=null,closest_distance=14/zoom_value;for(const node_row of tree_data.nodes){const node_distance=Math.hypot(node_row.x-point_x,node_row.y-point_y);if(node_distance<closest_distance){closest_distance=node_distance;closest_node=node_row;}}if(closest_node)show_node(closest_node.id);}drag_data=null;};canvas_node.onpointercancel=()=>{drag_data=null;};
   canvas_node.onkeydown=event_data=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','='].includes(event_data.key)){event_data.preventDefault();if(event_data.key==='ArrowLeft')center_x-=80/zoom_value;if(event_data.key==='ArrowRight')center_x+=80/zoom_value;if(event_data.key==='ArrowUp')center_y-=80/zoom_value;if(event_data.key==='ArrowDown')center_y+=80/zoom_value;if(['+','='].includes(event_data.key))change_zoom(1.4);if(event_data.key==='-')change_zoom(1/1.4);draw_tree();}};
   const result_select=dialog_node.querySelector('[data-results]');dialog_node.querySelector('[data-search]').oninput=event_data=>{const search_text=event_data.target.value.trim().toLowerCase();result_select.replaceChildren();if(!search_text)return;for(const node_row of tree_data.nodes.filter(node_row=>node_row.name.toLowerCase().includes(search_text)||String(node_row.id)===search_text).slice(0,50)){const option_node=document.createElement('option');option_node.value=node_row.id;option_node.textContent=node_row.name+' #'+node_row.id;result_select.append(option_node);}};
   result_select.onchange=()=>{const node_id=Number(result_select.value);fit_nodes([node_id]);show_node(node_id);};
   const resize_observer=new ResizeObserver(draw_tree);resize_observer.observe(canvas_node);dialog_node.onclose=()=>{resize_observer.disconnect();dialog_node.remove();};if(initial){path_select.value='0';path_select.onchange()}else focus_route();
  }catch{status_node.textContent='树图数据读取失败，请关闭后重试。';}
 };
 open_button.onclick=()=>open_tree()
 if(trials?.profiles?.length){
  const panel=document.createElement('section')
  panel.className='decision-panel jp-panel'
  panel.textContent='正在载入珠宝与天赋对照…'
  const anchor=document.querySelector('#report_identity .direction-panel')
  if(anchor)anchor.after(panel)
  else root_node.prepend(panel)
  fetch('/passive-tree-1_0.json').then(response=>response.json()).then(data=>{
   if(panel.isConnected)mount_strategy(panel,report_data,new Map(data.nodes.map(node=>[node.id,node])),open_tree)
  }).catch(()=>{panel.textContent='加点对照读取失败，请刷新报告。'})
 }
}
