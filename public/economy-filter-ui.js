import {init_audio,drop_aliases,default_tone,value_tones} from './filter-audio.js';
import {charm_limits,craft_limits,craft_plan,default_craft_notes,merge_filter_base,is_catalyst,drop_plan,drop_limits,render_drops} from './economy-filter.js';
const filter_escape=value_data=>String(value_data??'').replace(/[&<>"']/g,char_value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char_value]));
export function init_economy_filter(get_league){
 const panel_node=document.getElementById('filter_view');
 let current_data=null,base_text='',base_name='',request_sequence=0,loaded_league='';
 const tier_labels=['珍贵','高价值','值得关注','普通'];
 panel_node.innerHTML='<div class="heading"><div><p class="eyebrow">ECONOMY / LOOT FILTER</p><h1>掉落过滤器</h1></div><button id="filter_refresh" type="button">检查更新</button></div><div class="loot_modes" role="group" aria-label="查看过滤器方案"><button type="button" data-loot="value">日常价值</button><button type="button" data-loot="starter">赛季开荒</button><button type="button" data-loot="sound">音效试听与设置</button></div><section id="starter_panel" class="book" hidden><h2>开荒版 · NeverSink 0 级</h2><p>从第一个角色开始使用。保留更多升级装备、药剂和可拆解物品。价格尚未稳定时也能使用。</p><p>文件名　<b>Atlas_Starter.filter</b>　·　版本 1.0.0a</p><a class="primary" href="/Atlas_Starter.filter" download="Atlas_Starter.filter">下载开荒版</a><p class="helper">开荒版不按物价隐藏物品。进入异界、开始按收益刷图后，可在游戏里切换到日常价值版。</p></section><div id="value_panel" class="economy-filter-layout"><section class="book filter-settings"><h2>日常版 · 掉落严格度</h2><label>下载档位<select id="loot_level"><option value="1">1 · 常规｜刚通关</option><option value="2" selected>2 · 半严格｜日常推荐</option><option value="3">3 · 严格｜稳定刷图</option><option value="4">4 · 很严格｜高速刷图</option><option value="5">5 · 极严格｜高收益地图</option><option value="6">6 · 最高严格｜只看重点</option></select></label><p class="helper" id="level_hint" aria-live="polite"></p><p>达到门槛的物品优先高亮。其余掉落按所选档位处理。档位越高，隐藏越多。网页选择只改变下载版，游戏内请选同级文件。</p><form id="filter_settings"><p>价值门槛 · 崇高石 / 件</p><label><input type="checkbox" name="dynamic" checked> 随赛季行情每小时调整</label><p class="helper" id="threshold_note">按神圣石汇率和有成交的非暗金物品价格计算，珍贵档默认 5 号音效。</p><div class="filter-thresholds"><label>珍贵<input name="top" type="number" min="0.01" step="any" value="100" required></label><label>高价值<input name="high" type="number" min="0.01" step="any" value="10" required></label><label>值得关注<input name="medium" type="number" min="0.01" step="any" value="1" required></label></div><details class="filter-options"><summary>指定底材与补价</summary><label>始终高亮的英文底材<textarea name="protected" rows="3" placeholder="每行一个，例如 Attuned Wand"></textarea></label><p class="helper">上述名单保护所有稀有度。</p><label>可选 · 手动补充缺价底材<textarea name="craft_notes" rows="2" placeholder="Greatsword | 1 | 5"></textarea></label><p class="helper">每行填写英文底材 | 最低物等 | 混沌石单价。手动参考价随汇率折算，可删除。优先采用合格的市场报价。</p></details><label class="filter-auto"><input name="enabled" type="checkbox" checked> 每小时自动更新</label><p class="helper">电脑开机且本机助手在线时，关闭网页也会更新。暂停只停止后续自动更新；生成中的任务会完成。</p><button class="primary" type="submit">保存并安排生成</button><p class="helper">普通挑战赛季结束后自动沿用设置更新原文件。行情过期时保留上次版本。</p></form><details class="filter-options"><summary>叠加自己的过滤器</summary><label>原始 PoE 2 过滤器（可选）<input id="filter_base" type="file" accept=".filter"></label><p id="filter_base_status" class="helper">默认使用 2 级半严格底版。选择文件可替换下载版底版。文件只在浏览器组合，不上传。</p><p class="helper">叠加规则优先匹配高价值物品，使用内置音效；原过滤器其余规则与声音文件保留。请勿上传 PoE 1 文件。</p></details></section><section class="book filter-output"><div id="sync_card" aria-live="polite"></div><p id="filter_status" role="status" aria-live="polite">正在读取…</p><div class="actions"><button id="filter_download" type="button" class="primary" disabled>下载日常价值版</button><button id="filter_previous" type="button" disabled>下载上一版</button></div><div id="filter_summary"></div><p class="helper">下载后放入游戏过滤器目录，在游戏中选择并重新加载。普通下载不会自动替换文件。已配置本机同步时，助手自动更新独立 Atlas 文件；游戏内仍需选择／重新加载。未连接 GGG 账号。</p><div id="filter_preview"></div><details><summary>行情覆盖与限制</summary><p>当前覆盖通货、符文、精华、灵魂核心、预兆、暗金武器、防具与首饰。其他物品沿用原过滤器；独立版全部显示。</p><p>暗金按同底材所有变体中的最高参考价保护，不代表每件都值该价格。未鉴定黄装不按词缀估价。低流动性只作提示，不自动降级。</p><p>跌破原门槛 20%，且连续两次小时更新确认后才降级。缺类、缺汇率、源请求失败时保留上次版本并延后 10 分钟重试。</p><p>时间显示的是获取时间；上游更新可能更慢。生成规则已做结构检查，仍需游戏内加载验证。</p><a href="https://poe.ninja/docs/api" target="_blank" rel="noopener noreferrer">行情接口说明</a> · <a href="https://www.filterblade.xyz/" target="_blank" rel="noopener noreferrer">参考 FilterBlade 的分级思路</a></details></section></div>';
 const threshold_form=panel_node.querySelector('#filter_settings');
 function update_thresholds(){
  const artifact=current_data?.artifact;
  const dynamic=threshold_form.elements.dynamic.checked;
  const fields=['top','high','medium'];
  fields.forEach((key,index)=>{
   const field=threshold_form.elements[key];
   field.readOnly=dynamic;
   if(dynamic)field.value=artifact?.thresholds?.[index]??'';
   field.min=dynamic?'0':'0.000001';
  });
  const source_labels={market:'按成交品种价格的第 90、65、35 百分位和神圣石汇率计算',retained:'样本不足，沿用上次门槛',exchange:'样本较少，暂按神圣石汇率估算'};
  panel_node.querySelector('#threshold_note').textContent=(dynamic?(source_labels[artifact?.threshold_source]||'保存后随赛季行情计算'):'手动设定')+(artifact?.divine_price?' · 1 Divine ≈ '+Number(artifact.divine_price.toPrecision(4))+' 崇高':'')+' · 1 / 5 / 50 Divine 分别为游戏原声 #6、双响、上行和弦';
 }
 threshold_form.elements.dynamic.onchange=update_thresholds;
 const refresh_audio=init_audio(panel_node);
 const lineage_node=document.createElement('section');
 lineage_node.className='atlas-bands lineage-bands';
 lineage_node.innerHTML='<h3>血脉宝石</h3><div class="band-key"></div><details><summary>查看宝石价格与默认音效</summary><p class="helper">三角标记代表宝石。单件自定义音效优先。点宝石可设置专属音效。低于当前等级门槛的宝石静音保留。</p><input type="search" aria-label="搜索血脉宝石" placeholder="搜索中文或英文名"><div class="lineage-list"></div></details>';
 const gem_search=lineage_node.querySelector('input');
 const gem_details=lineage_node.querySelector('details');
 let gem_names=null;
 gem_details.ontoggle=async()=>{
  if(!gem_details.open||gem_names)return;
  try{
   const {read_database}=await import('./db-reader.js');
   const {rows}=await read_database();
   gem_names=new Map(rows.filter(item=>item.kind==='support'&&item.zh).map(item=>[item.name,item.zh]));
   gem_search.oninput?.();
  }catch{gem_search.placeholder='搜索英文名';}
 };
 lineage_node.onclick=event=>{
  if(!event.target.matches('[data-gem]'))return;
  show_loot_mode('sound');
 };
 function show_loot_mode(mode_name){
  const starter_mode=mode_name==='starter';
  for(const button_node of panel_node.querySelectorAll('[data-loot]'))button_node.setAttribute('aria-pressed',String(button_node.dataset.loot===mode_name));
  document.getElementById('starter_panel').hidden=!starter_mode;
  document.getElementById('value_panel').hidden=mode_name!=='value';
  panel_node.querySelector('.sound_lab').hidden=mode_name!=='sound';
  document.getElementById('filter_refresh').hidden=starter_mode;
 }
 for(const button_node of panel_node.querySelectorAll('[data-loot]'))button_node.onclick=()=>{
  show_loot_mode(button_node.dataset.loot);
  localStorage.setItem('atlas_filter_preview',button_node.dataset.loot);
 };
 show_loot_mode(['starter','sound'].includes(localStorage.getItem('atlas_filter_preview'))?localStorage.getItem('atlas_filter_preview'):'value');
 const level_node=document.getElementById('loot_level');
 const level_hints=['','保留较多稀有装备、底材和小额通货，适合补装备。','减少低价值杂物，兼顾捡装备和刷图效率。','进一步减少常见装备，适合已有基础装备的角色。','重点关注优质底材与通货，可能错过普通稀有装备。','大幅减少拾取，建议先确认需要的底材已有保护。','隐藏最多，可能漏掉低价装备和小额通货。'];
 level_node.value=localStorage.getItem('atlas_download_level')||'2';
 if(!level_node.value)level_node.value='2';
 function update_level(){
  document.getElementById('level_hint').textContent=level_hints[level_node.value];
  localStorage.setItem('atlas_download_level',level_node.value);
 }
 level_node.onchange=update_level;
 update_level();
 async function default_value_base(level){
  const response_data=await fetch(level==='6'?'/Atlas_Value_Base.filter':'/Atlas_Level_'+level+'.filter');
  if(!response_data.ok)throw Error('严格底版下载失败，请重试');
  return response_data.text();
 }
 function display_filter(){
  refresh_audio(current_data);update_thresholds();
  const {profile:profile_data,artifact:artifact_data,runner:runner_data}=current_data;
  const sync_data=runner_data?.filter_sync;
  const online_state=runner_data&&Date.now()-Date.parse(runner_data.last_seen)<90000;
  const settings_pending=artifact_data&&profile_data&&((profile_data.auto_thresholds??(JSON.stringify(profile_data.thresholds)==="[100,10,1]"))!==!!artifact_data.auto_thresholds||!artifact_data.auto_thresholds&&JSON.stringify(profile_data.thresholds)!==JSON.stringify(artifact_data.thresholds)||JSON.stringify(profile_data.protected_bases)!==JSON.stringify(artifact_data.protected_bases));
  const format_time=value=>value?new Date(value).toLocaleString('zh-CN',{hour12:false}):'—';
  const target=current_data.target||sync_data?.league;
  const bound=target===get_league();
  const expired=artifact_data&&Date.now()-Date.parse(artifact_data.generated_at)>7200000;
  const matched=bound&&online_state&&profile_data?.enabled&&!expired&&artifact_data&&sync_data?.league===target&&sync_data.generated_at===artifact_data.generated_at&&['current','installed'].includes(sync_data.status);
  const reasons={stale:'行情超过两小时，保留原文件',pending:'等待生成或同步已暂停',edited:'文件被手动修改，已停止覆盖',connection:'下载或写入失败',invalid:'规则校验未通过，保留原文件'};
  const title=!bound?'当前查看赛季与本机不同':!profile_data?.enabled?'自动更新已暂停':!online_state?'助手离线 · 无法确认本机文件':sync_data?.status==='failed'?reasons[sync_data.reason]||'同步失败':sync_data?.status==='starter'&&sync_data.league===target?'已安装开荒版 · 等待行情':expired?'行情版本已过期':matched?'本机文件与站点一致':'等待本机同步';
  const card_node=document.getElementById('sync_card');
  card_node.dataset.ready=String(Boolean(matched));
  card_node.innerHTML='<strong>'+filter_escape(title)+'</strong>'+[
   ['自动更新赛季',target||'未设置'],['站点生成',format_time(artifact_data?.generated_at)],['本机检查',format_time(sync_data?.checked_at)],['上次写入',format_time(sync_data?.installed_at)],['上次安装',sync_data?.filename||'暂无记录'],['下次生成尝试',profile_data?.enabled?format_time(profile_data.next_attempt_at):'—']
  ].map(([label,value])=>'<div>'+label+'<b>'+filter_escape(value)+'</b></div>').join('');
  const guard_labels={updating:'游戏更新中，等待安装完成',loaded:'游戏已确认所选过滤器加载成功',pending:'待游戏确认加载',repaired:'本地规则已修复，待游戏重新加载',queued:'当前过滤器异常，退出游戏后切换备用',retry:'加载异常，正在复查和修复',fallback:'已选备用过滤器，全部掉落可见 · 待确认加载',blocked:'未能安全切换，请手选 Atlas_Emergency',external:'未选择受管过滤器',error:'本机检查失败，等待重试'};
  const guard_status=sync_data?.guard_status;
  const guard_label=guard_status?[online_state?'补丁检查':'上次补丁检查',sync_data.guard_build?'Steam '+sync_data.guard_build:'',sync_data.guard_count?'Atlas 已检查 '+sync_data.guard_count+' 份':'',guard_labels[guard_status],sync_data.guard_time?format_time(Number(sync_data.guard_time)):''].filter(Boolean).join(' · '):'';
  const patch_state=sync_data?.patch_status;
  const patch_label=!patch_state?'':patch_state==='checked'?'底材名称已核对 '+format_time(Number(sync_data.patch_checked)):'底材名称核对失败，等待重试';
  const patch_warning=sync_data?.patch_removed?'已暂时移除疑似失效名称 '+sync_data.patch_removed+'，相关掉落可能缺少高亮':'';
  document.getElementById('filter_status').textContent=[guard_label,patch_label,patch_warning,online_state?'助手在线':'助手离线',profile_data?.lock_until>Date.now()?'正在生成':profile_data?.error||(!artifact_data?'等待赛季行情':''),settings_pending?'新规则待生效':'',artifact_data?.missing_categories?.length?'缺少报价 '+artifact_data.missing_categories.join(' / '):'',artifact_data?.excluded_bases?.length?'已跳过 '+artifact_data.excluded_bases.length+' 个未核实底材':'',expired?'下载为历史版本':''].filter(Boolean).join(' · ');
  document.getElementById('filter_download').disabled=!artifact_data;
  document.getElementById('filter_previous').disabled=!current_data.previous;
  if(!artifact_data){document.getElementById('filter_summary').innerHTML='';document.getElementById('filter_preview').innerHTML='';return;}
  const gem_focus=document.activeElement===gem_search;
  const previous_item=document.getElementById('stack_name')?.value;
  const previous_count=document.getElementById('stack_count')?.value;
  const age_hours=(Date.now()-Date.parse(artifact_data.generated_at))/3600000;
  document.getElementById('filter_summary').innerHTML='<div class="brain-kpis">'+tier_labels.slice(0,3).map((label_text,tier_index)=>'<div><strong>'+artifact_data.rows.filter(row_data=>row_data.tier===tier_index).length+'</strong><span>'+label_text+' · ≥ '+artifact_data.thresholds[tier_index]+' 崇高</span></div>').join('')+'</div><p>'+filter_escape(artifact_data.league)+' · '+artifact_data.rows.length+' 个可识别名称 / 底材 · '+artifact_data.changes.length+' 项分级变化'+(age_hours>2?' · 旧版本（超过两小时），请检查更新状态':'')+'</p>';
  const names_to_check=artifact_data.excluded_high||[];
  const limits=artifact_data.thresholds;
  const floors=[limits[2],Math.min(limits[1],limits[2]*1.5),Math.min(limits[1],limits[2]*2.5),Math.min(limits[1],limits[2]*5),limits[1],Math.max(limits[1],limits[0]*0.4)];
  document.getElementById('filter_summary').innerHTML+='<p>行情覆盖 '+artifact_data.sources.length+' 类 · 高价保护中有 '+artifact_data.rows.filter(row=>row.tier===0&&row.alert_tier===1).length+' 条降低了提醒强度</p><p>本机动态高亮门槛　'+floors.map((value,index)=>'L'+(index+1)+' ≥ '+Number(value.toPrecision(4))+' EX').join('　')+'</p><p>低于门槛的传奇护符、催化剂和灵魂核心静音显示。神圣石与镜子保留专属语音，堆叠达到 1 Divine 时切换到高价音效。</p>'+(names_to_check.length?'<details><summary>'+names_to_check.length+' 个高价名称未通过底材验证，依赖基础过滤器</summary><p>'+names_to_check.map(filter_escape).join(' · ')+'</p></details>':'');
  const plan=drop_plan(artifact_data);
  const audit_panel=document.createElement('section');
  audit_panel.className='atlas-bands';
  audit_panel.id='filter_audit';
  const audit_cloud=artifact_data.cloud_audit;
  const local_match=sync_data?.generated_at===artifact_data.generated_at&&sync_data?.league===artifact_data.league;
  const audit_blocked=sync_data?.audit_pass==='blocked'&&bound;
  const audit_ok=local_match&&sync_data?.audit_pass==='ok';
  const audit_title=document.createElement('h3');
  audit_title.textContent=audit_blocked?'自动检查未通过 · 保留原文件':audit_ok?'掉落检查 · '+Number(sync_data.audit_levels)+' 档已通过':'掉落检查 · 等待本机复核';
  audit_panel.append(audit_title);
  const audit_description=document.createElement('p');
  const cloud_text=audit_cloud?.checks?.length?'云端 '+audit_cloud.checks.length+' 档 · '+audit_cloud.checks.reduce((sum,n)=>sum+n,0).toLocaleString()+' 次分档检查 · 修正 '+audit_cloud.fixed+' 组规则':'等待云端更新';
  audit_description.textContent=cloud_text;
  audit_panel.append(audit_description);
  if(audit_ok){
   const audit_details=document.createElement('p');
   audit_details.textContent='本机回放 '+Number(sync_data.audit_checks).toLocaleString()+' 个场景 · 恢复显示 '+Number(sync_data.audit_hidden||0)+' 处 · 修正音效 '+Number(sync_data.audit_alerts||0)+' 处'+(Number(sync_data.audit_skipped)?' · 跳过 '+Number(sync_data.audit_skipped)+' 个失效名称':'')+' · '+format_time(sync_data.checked_at);
   audit_panel.append(audit_details);
  }
  const discovery=artifact_data.discovery;
  if(discovery&&discovery.league===artifact_data.league){
   const reference_panel=document.createElement('details');
   reference_panel.id='season_discovery';
   const reference_title=document.createElement('summary');
   const extra=discovery.added.length+discovery.from_db.length+discovery.bases.length;
   const source_label=discovery.version?'NeverSink '+discovery.version+(discovery.stale?' · 缓存':''):'NeverSink 暂不可用';
   reference_title.textContent=source_label+' · 自动收录 '+extra+' 项 · 无价保护 '+discovery.watch.length+' 项';
   reference_panel.append(reference_title);
   const report_line=text=>{
    const node=document.createElement('p');
    node.textContent=text;
    reference_panel.append(node);
   };
   const reference_origin={desktop:'本机助手核验',github:'GitHub 直连',cdn:'GitHub 镜像'}[discovery.source]||'上次核对';
   if(discovery.version)report_line(reference_origin+' '+format_time(discovery.checked)+' · 3 档参考共 '+discovery.total+' 个名称 · 与当季行情同名 '+discovery.matched+' 个');
   if(discovery.stale)report_line('公开参考暂未更新。最多沿用同赛季 24 小时内的核验结果。');
   if(!discovery.db_count)report_line('站内底材索引暂不可用，未用数据库扩展名称。');
   const show_names=(label,names)=>{
    if(names.length)report_line(label+' · '+names.join('、'));
   };
   show_names('NeverSink 与行情匹配',discovery.added);
   show_names('PoE2DB 与行情匹配',discovery.from_db);
   show_names('按物等补充白底',discovery.bases);
   show_names('尚无行情，仅静音显示',discovery.watch.map(([name,rarity])=>name+(rarity?'（仅传奇）':'')));
   show_names('暂未核实，保留基础规则',artifact_data.excluded_bases||[]);
   report_line('样本不足的报价不会触发神圣石提示音。无价物品须有至少两档明确的显示规则，行情到位后再按价格分级。');
   audit_panel.append(reference_panel);
  }
  const audit_note=document.createElement('small');
  audit_note.textContent='每次更新复查单件、堆叠总价和白底物等。保留自定义单件语音，游戏加载状态请看上方提示。';
  audit_panel.append(audit_note);
  document.getElementById('filter_summary').prepend(audit_panel);
  const catalysts=artifact_data.rows.filter(is_catalyst).sort((a,b)=>b.price_exalted-a.price_exalted);
  const material_limit=drop_limits(artifact_data).material_focus;
  const band_names=['巅峰 · 粉色','极珍贵 · 红色','珍贵 · 橙色','高价值 · 黄色','关注 · 青色'];
  const band_prices=drop_limits(artifact_data).bands;
  const material_names={divine:'神圣 · 紫色',focus:'重点 · 琥珀',watch:'静音 · 青灰',quiet:'静音 · 灰色'};
  function rule_label(rule){
   return rule?(material_names[rule.style]||band_names[rule.rank])+(rule.sound_id?' · '+default_tone(rule,rule.sizes.some(size=>size>1)&&!rule.sizes.includes(1)):''):'沿用基础规则';
  }
  const summary=document.getElementById('filter_summary');
  const gem_rows=artifact_data.rows.filter(row=>row.category==='LineageSupportGems').sort((a,b)=>b.price_exalted-a.price_exalted);
  const gem_tiers=new Map(plan.filter(rule=>rule.shape==='Triangle').map(rule=>[rule.name,[]]));
  for(const entry of plan)if(entry.shape==='Triangle')gem_tiers.get(entry.name).push(entry);
  summary.append(lineage_node);
  const draw_gems=()=>{
   const level=base_text?1:Number(level_node.value)||1;
   const groups=new Map();
   const query=gem_search.value.trim().toLowerCase();
   for(const gem of gem_rows){
    const rule=gem_tiers.get(gem.base_name)?.find(entry=>entry.sizes[level-1]===1);
    if(!rule)continue;
    const style=rule.style;
    if(!groups.has(style))groups.set(style,{rule,items:[],total:0});
    const group=groups.get(style);
    group.total++;
    const zh=gem_names?.get(gem.base_name)||'';
    if(!(zh+' '+gem.base_name).toLowerCase().includes(query))continue;
    const rate=artifact_data.divine_price;
    const value=rate&&gem.price_exalted>=rate?Number((gem.price_exalted/rate).toPrecision(4))+' div':Number(gem.price_exalted.toPrecision(4))+' EX';
    const note=gem.missing_quote?' · 旧价':gem.uncertain?' · 样本少':'';
    group.items.push('<button type="button" data-audition data-gem="'+filter_escape(gem.base_name)+'">'+filter_escape(zh?zh+' · '+gem.base_name:gem.base_name)+' <strong>'+value+note+'</strong></button>');
   }
   const order=[0,1,'divine',2,'focus',3,4,'watch','quiet'];
   const sorted=order.map(style=>groups.get(style)).filter(Boolean);
   const count=sorted.reduce((sum,group)=>sum+group.total,0);
   lineage_node.querySelector('h3').textContent='血脉宝石 · L'+level+' · '+count+' 种';
   lineage_node.querySelector('.band-key').innerHTML=sorted.map(({rule,total})=>'<span class="atlas-band-'+rule.style+'">'+(rule.style==='focus'?'重点 · 琥珀':material_names[rule.style]||band_names[rule.rank])+'　'+total+'</span>').join('')||'暂无可核对的血脉宝石行情';
   lineage_node.querySelector('.lineage-list').innerHTML=sorted.filter(group=>group.items.length).map(({rule,items})=>'<div class="catalyst-group"><span class="atlas-band-'+rule.style+'">'+rule_label(rule).replace('重点材料','重点 · 琥珀')+'</span><div>'+items.join('')+'</div></div>').join('')||'没有匹配的血脉宝石';
  };
  gem_search.oninput=draw_gems;
  draw_gems();
  if(gem_focus)gem_search.focus({preventScroll:true});
  const charm_panel=document.createElement('section');
  charm_panel.className='atlas-bands';
  charm_panel.id='charm_bands';
  summary.append(charm_panel);
  const charm_aliases={Golden:'黄金',Silver:'白银',Stone:'岩石',Thawing:'解冻',Amethyst:'紫晶',Dousing:'灭火',Grounding:'接地',Staunching:'止血',Ruby:'红玉',Antidote:'解毒',Sapphire:'蓝玉',Topaz:'黄玉'};
  const charm_title=name=>(charm_aliases[name.split(' ')[0]]||name)+'护符';
  function draw_charms(level,guards){
   const current=guards.filter(rule=>rule.kind==='charm'||rule.kind==='guard'&&rule.name.endsWith(' Charm'));
   const labels=current.filter(rule=>rule.price>0).sort((a,b)=>b.price-a.price).map(rule=>{
    const band=rule.upper===rule.level?rule.level:rule.upper?rule.level+'–'+rule.upper:rule.level+'+';
    const value=rule.price>=artifact_data.divine_price?Number((rule.price/artifact_data.divine_price).toPrecision(3))+' div':Number(rule.price.toPrecision(3))+' ex';
    return '<span class="atlas-band-'+(rule.divine?'divine':rule.rank)+'">'+filter_escape(charm_title(rule.name))+' · i'+band+' · '+value+'</span>';
   });
   const uniques=artifact_data.rows.filter(row=>row.category==='UniqueCharms').map(row=>{
    const entry=plan.find(rule=>rule.row===row&&rule.sizes[level-1]===1);
    return '<tr><td>'+filter_escape(charm_title(row.base_name))+' · '+filter_escape(row.base_name)+'</td><td>'+Number(row.price_exalted.toPrecision(4))+' ex</td><td>'+rule_label(entry)+'</td></tr>';
   });
   charm_panel.innerHTML='<h3>护符 · L'+level+'　白底有声提示 ≥ '+Number(charm_limits(artifact_data)[level-1].toPrecision(3))+' ex</h3>'+
    '<div class="band-key">'+(labels.join('')||'本档暂无满足条件的白底报价')+'</div>'+
    '<p>按物等统计 14 天挂单下四分位价，每档至少 10 条。达到提示线的对应魔法护符和缺样本的相邻高物等只做静音保护，词缀价值需单独判断。高品质保留原有提醒。</p>'+
    '<details><summary>查看护符保护范围和传奇音效</summary>'+
    current.filter(rule=>!rule.price).map(rule=>'<p>'+filter_escape(charm_title(rule.name))+' · i'+rule.level+(rule.upper?'':'+')+' · '+filter_escape(rule.source)+'</p>').join('')+
    '<div class="table-scroll"><table><thead><tr><th>传奇底材</th><th>参考单价</th><th>默认提示</th></tr></thead><tbody>'+uniques.join('')+'</tbody></table></div></details>';
  }
  const craft_node=document.createElement('section');
  craft_node.className='atlas-bands';
  summary.append(craft_node);
  function preview_bases(){
   const level=base_text?1:Number(level_node.value)||1;
   const all_bases=craft_plan(artifact_data,level);
   draw_charms(level,all_bases);
   const guards=all_bases.filter(rule=>rule.kind!=='charm'&&!rule.name.endsWith(' Charm')).sort((a,b)=>a.rank-b.rank||b.price-a.price);
   const alarm=guards.filter(row=>row.rank<=3).length;
   const price=value=>Number(value.toPrecision(4))+' EX';
   const range=rule=>rule.upper?(rule.upper===rule.level?rule.level:rule.level+'–'+rule.upper):rule.level+'+';
   const style=['粉色方标 · 上行和弦','红色方标 · 双响','橙色方标 · 短木击','黄色方标 · 提示','青边 · 无额外提示音'];
   const health=artifact_data.base_health;
   const source_info=health?'<div id="base_health"><p><strong>'+filter_escape(artifact_data.craft_status)+'</strong> · '+format_time(health.checked)+' 核对 · '+artifact_data.craft_samples+' 组报价</p>'+
    '<p><a href="https://meetthemarket.gg/" target="_blank" rel="noopener noreferrer">Meet the Market ↗</a>'+(health.local_82?'（本机核验）':'')+' · '+health.n82+' 组有效 i82 最低挂价，补充保护 '+health.extra+' 组 · 历史保护 '+(health.protected-health.extra)+' 组</p>'+
    (health.primary||health.fallback?'<p>上次直连 · '+filter_escape([health.primary&&'POE2WAY '+health.primary,health.fallback&&'Meet the Market '+health.fallback].filter(Boolean).join(' · '))+'</p>':'')+'</div>':'';
   craft_node.innerHTML='<h3>白底精选 · '+(base_text?'自定义叠加':'L'+level)+' · '+alarm+' 组有声 / '+(guards.length-alarm)+' 组低调显示</h3>'+
    source_info+'<p>实测白底静音保护 ≥ '+price(limits[1])+' · 其他白底行情门槛 '+price(craft_limits(artifact_data)[level-1])+' · 黄色 ≥ '+price(Math.max(limits[1],limits[0]*.5))+' · 橙色 ≥ '+price(limits[0])+'</p>'+
    '<p>Greatsword 全物等和手动指定底材保留。'+(level<4?'含 82+ 优先底材。':'不再按 82 物等批量高亮。')+' 低价普通装备的超品质、额外插槽仍由基础规则处理。数量只统计行情叠加层，个人音效设置优先。</p>'+
    '<details><summary>查看物等、估价和提示样式</summary><p>'+filter_escape(artifact_data.craft_status||'等待白装行情')+' · 核验 '+(artifact_data.craft_samples||0)+' 组 · <a href="https://www.poe2way.com/market/bases?league='+encodeURIComponent(artifact_data.league)+'" target="_blank" rel="noopener noreferrer">POE2WAY ↗</a> · 14 天挂牌下四分位价，每组至少 10 条。备用源仅取 24 小时内的 i82 白底最低挂价。缺价时同赛季已确认的高价物等继续静音显示，直到该档有新报价。</p>'+
    guards.map(rule=>'<p>'+filter_escape(rule.name)+' · '+range(rule)+' · '+filter_escape(rule.source)+(rule.price?' ≈ '+price(rule.price):'')+' · '+(rule.divine?'紫色方标 · 游戏原声 #6':style[rule.rank])+'</p>').join('')+'</details>';
  }
  preview_bases();
  const legend=[0,1,'divine',2,3,4].map(grade=>{
   const style=grade==='divine'?'紫色 · 游戏原声 #6':band_names[grade]+(grade===0?' · 上行和弦':grade===1?' · 双响':grade===2?' · 短木击':'');
   const price=grade==='divine'?'1 Div':grade===0?'50 Div':grade===1?'5 Div':Number(band_prices[grade].toPrecision(4))+' EX';
   return '<span class="atlas-band-'+grade+'">'+style+' ≥ '+price+'</span>';
  }).join('');
  summary.insertAdjacentHTML('beforeend','<section class="atlas-bands"><h3>整组价值与掉落提示</h3><div class="band-key">'+[5,6,10,9].map(id=>id===6?'<span class="atlas-band-divine">1 Div · NeverSink #6 · 游戏内播放</span>':'<button type="button" data-tone="'+id+'">▶ '+value_tones[id][2]+' · '+value_tones[id][1]+'</button>').join('')+'</div><p id="value_listen" class="helper" role="status">点击试听自定义档位，1 Div 使用游戏内置音效</p><div class="band-key">'+legend+'</div><label>物品 <select id="stack_name"></select></label> <label>数量 <input id="stack_count" type="number" min="1" max="5000" value="1"></label> <output id="stack_result" aria-live="polite"></output><p class="helper">按当前等级和整组估价试算。1 Div 使用 NeverSink 同款游戏内置音效，神圣及以上音量 300，普通行情提示最高 200。其他档位的自定义音效由本机助手安装。单件保留自定义语音，堆叠达到 1 Divine 后优先播报价值档。</p><div id="catalyst_bands"></div></section>');
  const picker=document.getElementById('stack_name'),quantity=document.getElementById('stack_count');
  const choices=[...new Set(plan.filter(entry=>entry.sizes.some(size=>size>1)||entry.name.endsWith(' Catalyst')).map(entry=>entry.name))].sort();
  for(const name of choices)picker.add(new Option(name,name));
  if(choices.includes(previous_item))picker.value=previous_item;
  else if(catalysts.length&&choices.includes(catalysts[0].base_name))picker.value=catalysts[0].base_name;
  else if(choices.includes('Chaos Orb'))picker.value='Chaos Orb';
  if(previous_count)quantity.value=previous_count;
  const catalyst_node=document.getElementById('catalyst_bands');
  function preview_catalysts(level,count){
   if(!catalysts.length){catalyst_node.textContent='本次没有可核对的催化剂行情';return;}
   const groups=new Map();
   for(const item of catalysts){
    const rule=plan.find(entry=>entry.name===item.base_name&&entry.sizes[level-1]>0&&entry.sizes[level-1]<=count);
    const key=rule_label(rule);
    if(!groups.has(key))groups.set(key,{style:rule?.style,items:[]});
    const note=item.missing_quote?' · 旧价':item.uncertain?' · 样本少':'';
    groups.get(key).items.push('<button type="button" data-catalyst="'+filter_escape(item.base_name)+'" aria-pressed="'+(picker.value===item.base_name)+'">'+filter_escape(item.base_name.replace(/ Catalyst$/,''))+' <strong>'+Number((item.price_exalted*count).toPrecision(3))+' EX</strong>'+note+'</button>');
   }
   catalyst_node.innerHTML='<h3>催化剂 · L'+level+' · '+count+' 个</h3><p class="helper">重点材料从 '+Number(Math.max(material_limit,drop_limits(artifact_data).floors[level-1]).toPrecision(4))+' EX 起。价格与门槛随行情更新，旧价和样本不足的物品不按堆叠升档。点名称可切换上方试算。</p>'+
    [...groups].map(([label,group])=>'<div class="catalyst-group"><span class="atlas-band-'+group.style+'">'+label+'</span><div>'+group.items.join('')+'</div></div>').join('');
  }
  catalyst_node.onclick=event=>{
   const name=event.target.closest('button[data-catalyst]')?.dataset.catalyst;
   if(name){picker.value=name;preview_stack();}
  };
  const shapes={Star:'星形 · 通货',Diamond:'菱形 · 传奇',Circle:'圆形 · 材料',Triangle:'三角 · 宝石',Hexagon:'六边形 · 碎片或碑牌',Square:'方形 · 白底'};
  function preview_stack(){
   const row=artifact_data.rows.find(item=>item.base_name===picker.value);
   const count=Number(quantity.value),level=base_text?1:Number(level_node.value)||1;
   const node=document.getElementById('stack_result');
   node.className='';
   if(!row||!Number.isInteger(count)||count<1||count>5000){catalyst_node.replaceChildren();node.textContent='请选择物品并输入 1–5000 的整数';return;}
   const rule=plan.find(entry=>entry.name===picker.value&&entry.sizes[level-1]>0&&entry.sizes[level-1]<=count);
   const total=row.price_exalted*count;
   const value=artifact_data.divine_price&&total>=artifact_data.divine_price?Number((total/artifact_data.divine_price).toPrecision(4))+' Div':Number(total.toPrecision(4))+' EX';
   node.textContent='L'+level+' · '+value+' · '+rule_label(rule)+(rule?.sound_id?' · '+shapes[rule.shape]:'');
   if(rule)node.className='atlas-band-'+rule.style;
   preview_catalysts(level,count);
  }
  picker.onchange=quantity.oninput=preview_stack;
  level_node.onchange=()=>{update_level();preview_stack();preview_bases();draw_gems();draw_prices();refresh_audio(current_data);};
  preview_stack();
  const rules_by_row=new Map();
  for(const entry of plan){
   if(!rules_by_row.has(entry.row))rules_by_row.set(entry.row,[]);
   rules_by_row.get(entry.row).push(entry);
  }
  const display_name=row=>filter_escape(row.base_name+(row.gem_level?' · Lv '+row.gem_level:row.rarity?' · '+row.rarity:''));
  const preview=document.getElementById('filter_preview');
  const previous_query=preview.querySelector('#drop_search')?.value||'';
  preview.innerHTML='<h3>掉落标签预览</h3><p class="helper">按当前严格度显示单件默认颜色和提示音。自定义设置优先。共用底材的传奇显示最高观察价，按低价变体限制高价音效。</p><div class="filter-loot"></div><label>查物品分级 <input type="search" id="drop_search" placeholder="深淵、预兆、Omen、英文底材…"></label> <span id="drop_count" aria-live="polite"></span><div class="table-scroll" id="drop_matches"><table><thead><tr><th>物品 / 底材</th><th>参考单价</th><th>默认提示</th><th>依据</th></tr></thead><tbody></tbody></table></div><details><summary>本次变化与来源时间</summary><ul>'+artifact_data.changes.slice(0,50).map(change_data=>'<li>'+filter_escape(change_data.base_name)+'：'+(change_data.from===null?'新增':tier_labels[change_data.from])+' → '+tier_labels[change_data.to]+'</li>').join('')+'</ul><p>最多显示 50 项；无法映射条目 '+artifact_data.skipped_count+'。</p><ul>'+artifact_data.sources.map(source_data=>'<li>'+filter_escape(source_data.category)+' · 获取于 '+filter_escape(source_data.fetched_at)+'</li>').join('')+'</ul></details>';
  const search_node=preview.querySelector('#drop_search');
  search_node.value=previous_query;
  function draw_prices(){
   const level=base_text?1:Number(level_node.value)||1;
   const query=search_node.value.trim().toLowerCase();
   const matches=artifact_data.rows.filter(row=>
    [row.base_name,row.category,row.category==='UniqueCharms'?charm_title(row.base_name):'',drop_aliases[row.base_name],gem_names?.get(row.base_name),row.rarity,row.gem_level].join(' ').toLowerCase().includes(query));
   const tiles=[];
   const table_rows=matches.map(row=>{
    const rule=rules_by_row.get(row)?.find(entry=>entry.sizes[level-1]===1);
    const label=display_name(row);
    const style=rule?'atlas-band-'+rule.style:'';
    if(rule&&tiles.length<8)tiles.push('<button type="button" class="'+style+'" data-audition data-price-name="'+filter_escape(row.base_name)+'">'+label+'</button>');
    const rate=artifact_data.divine_price;
    const value=rate&&row.price_exalted>=rate?Number((row.price_exalted/rate).toPrecision(4))+' div':Number(row.price_exalted.toPrecision(4))+' ex';
    const note=row.missing_quote?'沿用旧价':row.pending_downgrade?'降级待确认':row.floor_price<row.price_exalted?'同底材多价 · 低至 '+Number(row.floor_price.toPrecision(4))+' ex':row.uncertain?'样本不足':row.unique_mode?'同底材最高价':row.category;
    const alias=drop_aliases[row.base_name]?.split(' ').slice(0,2).join(' · ');
    return '<tr><td>'+label+(alias?'<br><small>'+filter_escape(alias)+'</small>':'')+'</td><td>'+value+'</td><td><span class="'+style+'">'+rule_label(rule)+'</span></td><td>'+filter_escape(note)+'</td></tr>';
   });
   preview.querySelector('.filter-loot').innerHTML=tiles.join('');
   preview.querySelector('#drop_count').textContent='L'+level+' · '+matches.length+' 项';
   preview.querySelector('tbody').innerHTML=table_rows.join('')||'<tr><td colspan="4">未匹配名称，可尝试英文物品名。</td></tr>';
  }
  search_node.oninput=draw_prices;
  draw_prices();
 }
 async function load_filter(){
  if(location.hash!=='#filter'||!get_league())return;
  const sequence_id=++request_sequence,league_name=get_league();
  try{
   const response_data=await fetch('/api/economy-filter?league='+encodeURIComponent(league_name));const payload_data=await response_data.json();
   if(sequence_id!==request_sequence||league_name!==get_league())return;
   if(!response_data.ok||!Object.keys(payload_data??{}).length)throw new Error(payload_data?.error||'暂未获取过滤器数据，请稍后点击「检查更新」。');
   current_data=payload_data;
   if(loaded_league!==league_name){const profile_data=payload_data.profile;const form_node=document.getElementById('filter_settings');['top','high','medium'].forEach((field_name,field_index)=>form_node.elements[field_name].value=(profile_data?.thresholds??[100,10,1])[field_index]);form_node.elements.dynamic.checked=profile_data?.auto_thresholds??(!profile_data?.thresholds||JSON.stringify(profile_data.thresholds)==="[100,10,1]");form_node.elements.craft_notes.value=(profile_data?.craft_notes??default_craft_notes(league_name)).map(row=>[row.name,row.level,row.chaos].join(' | ')).join('\n');form_node.elements.protected.value=(profile_data?.protected_bases??[]).join('\n');form_node.elements.enabled.checked=profile_data?.enabled??true;loaded_league=league_name;}
   display_filter();
  }catch(error_data){if(sequence_id===request_sequence){document.getElementById('sync_card').replaceChildren();document.getElementById('filter_status').textContent=error_data.message;}}
 }
 async function download_filter(previous_mode){
  const artifact_data=previous_mode?current_data?.previous:current_data?.artifact;if(!artifact_data||artifact_data.league!==get_league())return;
  try{const level=base_text?'Custom':level_node.value;const output_text=merge_filter_base(render_drops(artifact_data,Number(level)||1),base_text||await default_value_base(level));const blob_url=URL.createObjectURL(new Blob([output_text],{type:'text/plain;charset=utf-8'}));const link_node=document.createElement('a');link_node.href=blob_url;link_node.download='Atlas_Value_'+level+'_'+artifact_data.league.replace(/[^A-Za-z0-9_-]/g,'_')+(previous_mode?'_previous':'')+'.filter';link_node.click();setTimeout(()=>URL.revokeObjectURL(blob_url),1000);}catch(error_data){document.getElementById('filter_status').textContent=error_data.message;}
 }
 document.getElementById('filter_settings').onsubmit=async submit_event=>{
  submit_event.preventDefault();const league_name=get_league(),form_data=new FormData(submit_event.target);const submit_button=submit_event.target.querySelector('button');submit_button.disabled=true;
  try{const response_data=await fetch('/api/economy-filter?league='+encodeURIComponent(league_name),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({auto_thresholds:form_data.has('dynamic'),thresholds:form_data.has('dynamic')?undefined:['top','high','medium'].map(field_name=>Number(form_data.get(field_name))),craft_notes:String(form_data.get('craft_notes')).split('\n').filter(line=>line.trim()).map(line=>{const [name,level,chaos]=line.split('|').map(v=>v.trim());return {name,level:Number(level),chaos:Number(chaos)};}),protected_bases:String(form_data.get('protected')).split('\n').map(line_text=>line_text.trim()).filter(Boolean),enabled:form_data.has('enabled')})});const payload_data=await response_data.json();if(!response_data.ok)throw new Error(payload_data.error);loaded_league='';await load_filter();}catch(error_data){if(league_name===get_league())document.getElementById('filter_status').textContent=error_data.message;}finally{submit_button.disabled=false;}
 };
 document.getElementById('filter_base').onchange=async input_event=>{base_text='';base_name='';level_node.disabled=false;document.getElementById('filter_base_status').textContent='使用所选档位';try{const file_data=input_event.target.files[0];if(!file_data)return;if(!file_data.name.endsWith('.filter')||file_data.size>2000000)throw new Error('请选择不超过 2 MB 的 .filter 文件');const file_text=await file_data.text();merge_filter_base('',file_text);base_text=file_text;base_name=file_data.name;level_node.disabled=true;document.getElementById('filter_base_status').textContent='下载时叠加到 '+base_name+'；原文件不修改。';}catch(error_data){input_event.target.value='';document.getElementById('filter_base_status').textContent=error_data.message;}finally{level_node.onchange();}};
 document.getElementById('filter_refresh').onclick=async click_event=>{
  const button_node=click_event.currentTarget;
  button_node.disabled=true;button_node.textContent='检查中…';
  await load_filter();button_node.textContent='已查询 '+new Date().toLocaleTimeString();button_node.disabled=false;
 };
 document.getElementById('filter_download').onclick=()=>download_filter(false);
 document.getElementById('filter_previous').onclick=()=>download_filter(true);
 window.addEventListener('filter-view-ready',load_filter);
 document.getElementById('league').addEventListener('change',()=>{++request_sequence;current_data=null;loaded_league='';gem_search.value='';gem_names=null;document.getElementById('sync_card').replaceChildren();document.getElementById('filter_summary').innerHTML='';document.getElementById('filter_preview').innerHTML='';document.getElementById('filter_download').disabled=true;document.getElementById('filter_previous').disabled=true;load_filter();});
 setInterval(()=>{if(!document.hidden)load_filter();},15000);
}
