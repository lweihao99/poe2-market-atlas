const html_escape = value => String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const stat_labels = {TotalDPS:'主技能 DPS',FullDPS:'总 DPS',CombinedDPS:'综合 DPS',TotalEHP:'有效生命 EHP',Life:'生命',EnergyShield:'护盾',FireResist:'火抗',ColdResist:'冰抗',LightningResist:'电抗',ChaosResist:'混沌抗',SpiritUnreserved:'剩余精魂',PhysicalMaximumHitTaken:'物理最大承伤',FireMaximumHitTaken:'火焰最大承伤',ColdMaximumHitTaken:'冰冷最大承伤',LightningMaximumHitTaken:'闪电最大承伤',ChaosMaximumHitTaken:'混沌最大承伤'};
const format_number = value => Number.isFinite(value)?new Intl.NumberFormat('zh-CN',value!==0&&Math.abs(value)<0.01?{maximumSignificantDigits:4}:{maximumFractionDigits:2}).format(value):'—';
const format_delta = value => Number.isFinite(value)?(value>0?'+':'')+format_number(value)+'%':'—';

export function validate_report(report_data) {
 if(report_data?.schema_version!==1||report_data.report_type!=='pob_upgrade_analysis'||typeof report_data.build_name!=='string'||typeof report_data.league!=='string'||!report_data.baseline||!Array.isArray(report_data.candidates)||report_data.candidates.length>40||!Array.isArray(report_data.warnings))throw new Error('不是受支持的 PoB 分析报告');
 if(!/^[a-f0-9]{64}$/.test(report_data.build_hash)||!Number.isFinite(Date.parse(report_data.generated_at)))throw new Error('报告标识或时间无效');
 for(const candidate_row of report_data.candidates){
  if(!candidate_row.stats||!Array.isArray(candidate_row.blocked_reasons)||typeof candidate_row.slot!=='string'||typeof candidate_row.name!=='string'||(candidate_row.price_divine!==null&&(!Number.isFinite(candidate_row.price_divine)||candidate_row.price_divine<=0)))throw new Error('候选装备数据无效');
 }
 if(report_data.mechanism_version===2&&(!Array.isArray(report_data.references)||!Array.isArray(report_data.gear_comparisons)||!Array.isArray(report_data.locked_slots)))throw new Error('机制参考信息不完整');
 return report_data;
}

export function filter_role(condition_text){
 if(/trigger|convert|grants|allocates|totem|spirit|reservation|level of|level to|cannot|can only|instead|charge.*(consume|require)|sacrifice/i.test(condition_text))return 'core';
 if(/rarity of items|light radius|stun threshold/i.test(condition_text))return 'skip';
 return 'flex';
}

export function build_trade_query(search_data,ratio=0.85,roles=[]){
 if(!search_data?.query?.query?.stats?.[0]?.filters?.length)return null;
 ratio=Number.isFinite(ratio)&&ratio>=0.5&&ratio<=1?ratio:0.85;
 const query_data=JSON.parse(JSON.stringify(search_data.query));
 const source_filters=query_data.query.stats[0].filters;
 const result_filters=[];
 source_filters.forEach((filter_data,filter_index)=>{
  const condition_text=search_data.conditions?.[filter_index]||'';
  const role_name=roles[filter_index]||filter_role(condition_text);
  if(role_name==='skip')return;
  const stat_value=filter_data.value?.min;
  if(Number.isFinite(stat_value)&&stat_value>=0&&!/reduced|less|cost|duration|cooldown/i.test(condition_text)){
   filter_data.value={min:Number.isInteger(stat_value)?Math.ceil(stat_value*(role_name==='core'?1:ratio)):Math.ceil(stat_value*(role_name==='core'?1:ratio)*100)/100};
  }
  result_filters.push(filter_data);
 });
 if(!result_filters.length)return null;
 query_data.query.stats[0].filters=result_filters;
 return query_data;
}

export function trade_link(league,candidate_row,ratio=0.85,roles=[]){
 const trade_url=new URL('https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league));
 if(candidate_row.source_type==='listing_input'&&candidate_row.source_url){
  try{const listing_url=new URL(candidate_row.source_url);if(listing_url.origin===trade_url.origin&&listing_url.pathname.startsWith(trade_url.pathname+'/'))return listing_url.href;}catch{}
 }
 const search_data=candidate_row.trade_search;
 if(search_data&&search_data.league!==league)return null;
 let query_data=build_trade_query(search_data,ratio,roles);
 if(!query_data){
  const base_name=search_data?.query?.query?.type||candidate_row.base;
  if(!base_name)return null;
  query_data=search_data?.query?JSON.parse(JSON.stringify(search_data.query)):{query:{status:{option:'online'},type:base_name},sort:{price:'asc'}};
  query_data.query.stats=[{type:'and',filters:[]}];
 }
 query_data.query.status={option:'securable'};
 trade_url.searchParams.set('q',JSON.stringify(query_data));
 return trade_url.href;
}

function threshold_label(search_data,filter_index,role_name,ratio){
 const source_filter=search_data.query.query.stats[0].filters[filter_index];
 const query_data=build_trade_query({conditions:[search_data.conditions[filter_index]],query:{query:{stats:[{filters:[source_filter]}]}}},ratio,[role_name]);
 if(!query_data)return '不参与筛选';
 const value_data=query_data.query.stats[0].filters[0].value;
 return !value_data?'必须存在':value_data.max!==undefined?'保持 '+format_number(value_data.min)+'–'+format_number(value_data.max):'至少 '+format_number(value_data.min);
}

function render_trade_search(league,candidate_row){
 if(candidate_row.source_type==='bundle_input')return '<ul class="bundle-members">'+(candidate_row.members||[]).map(member_data=>'<li>'+html_escape(member_data.slot)+' · '+html_escape(member_data.name||'装备')+' · '+format_number(member_data.price_divine)+' div</li>').join('')+'</ul><p class="helper">组合结果来自整组重新计算。各件原链接可在对应单件卡片查看。</p>';
 const search_data=candidate_row.trade_search;
 const search_url=trade_link(league,candidate_row);
 const conditions=search_data?.conditions||[];
 const filter_rows=conditions.map((condition_text,filter_index)=>{
  const role_name=filter_role(condition_text);
  return '<label class="filter-row"><span>'+html_escape(condition_text)+'<small data-threshold-index="'+filter_index+'">'+threshold_label(search_data,filter_index,role_name,0.85)+'</small></span><select data-filter-index="'+filter_index+'" aria-label="'+html_escape(condition_text)+' 筛选方式">'+[['core','必要 · 保留'],['flex','弹性 · 85%'],['skip','不筛选']].map(([role_value,role_label])=>'<option value="'+role_value+'"'+(role_name===role_value?' selected':'')+'>'+role_label+'</option>').join('')+'</select></label>';
 }).join('');
 const partial_search=(search_data?.unmapped||[]).length>0;
 const search_button=search_url?'<a class="search-cta" data-search-link target="_blank" rel="noopener noreferrer" href="'+html_escape(search_url)+'">'+(candidate_row.source_type==='listing_input'?'查看原挂单 ↗':partial_search?'搜索并手动补充 ↗':!build_trade_query(search_data)?'按底材搜索 ↗':'搜索相近装备 ↗')+'</a>':'<span class="search-disabled">缺少可用筛选条件</span>';
 return '<div class="search-workbench" data-search-state="'+html_escape(JSON.stringify({league,candidate_row:{source_type:candidate_row.source_type,base:candidate_row.base,source_url:candidate_row.source_type==='listing_input'&&search_url?search_url:undefined,trade_search:search_data}}))+'">'+search_button+'<p class="helper">Instant Buyout · 即时买断</p>'+(partial_search?'<p class="manual-filter-note">到交易站手动补充：'+html_escape(search_data.unmapped.join('；'))+'</p>':'')+(candidate_row.source_type==='listing_input'?'':'<details class="search-settings"><summary>调整搜索条件 <span>默认 85%</span></summary><div class="search-toolbar"><label>弹性词缀下限 <select data-search-ratio aria-label="弹性词缀下限"><option value="0.7">70% · 更宽松</option><option value="0.85" selected>85% · 均衡</option><option value="1">100% · 不降数值</option></select></label><button type="button" data-core-only>只看必要词缀</button><button type="button" data-search-reset>重置</button></div><p class="helper">必要条件为初步建议，可逐条调整。负值及方向不明确的数值保持原值。</p>'+filter_rows+'<p class="search-feedback" role="status">已应用 85% 下限；稀有度等非关键属性默认不筛选。</p>'+(search_data?.unmapped?.length?'<p class="missing">未映射：'+html_escape(search_data.unmapped.join('；'))+'。链接已保留其他条件，请在交易站补充这些词缀。</p>':'')+'</details>')+'</div>';
}

function update_search_controls(workbench_node){
 const search_state=JSON.parse(workbench_node.dataset.searchState);
 const ratio=Number(workbench_node.querySelector('[data-search-ratio]')?.value||0.85);
 const roles=[...workbench_node.querySelectorAll('[data-filter-index]')].map(select_node=>select_node.value);
 const search_url=trade_link(search_state.league,search_state.candidate_row,ratio,roles);
 let link_node=workbench_node.querySelector('[data-search-link],.search-disabled');
 if(search_url){
  if(link_node.tagName!=='A'){const next_node=document.createElement('a');next_node.className='search-cta';next_node.dataset.searchLink='';next_node.target='_blank';next_node.rel='noopener noreferrer';next_node.textContent='搜索相近装备 ↗';link_node.replaceWith(next_node);link_node=next_node;}
  link_node.href=search_url;
 }else if(link_node.tagName==='A'){const next_node=document.createElement('span');next_node.className='search-disabled';next_node.textContent='请至少保留一个可用筛选条件';link_node.replaceWith(next_node);}
 const feedback_node=workbench_node.querySelector('.search-feedback');
 if(link_node.tagName==='A'&&search_state.candidate_row.source_type!=='listing_input')link_node.textContent=(search_state.candidate_row.trade_search?.unmapped||[]).length?'搜索并手动补充 ↗':!build_trade_query(search_state.candidate_row.trade_search,ratio,roles)?'按底材搜索 ↗':'搜索相近装备 ↗';
 if(feedback_node)feedback_node.textContent=search_url?'已更新：'+roles.filter(role_name=>role_name==='core').length+' 项必要 · '+roles.filter(role_name=>role_name==='flex').length+' 项弹性（'+Math.round(ratio*100)+'%） · '+roles.filter(role_name=>role_name==='skip').length+' 项不筛选。'+((search_state.candidate_row.trade_search?.unmapped||[]).length?'未识别词缀请到交易站手动补充。':'')+(!build_trade_query(search_state.candidate_row.trade_search,ratio,roles)?'当前仅按底材等基础条件搜索。':'')+'搜索结果需重新试算。':'无法生成链接：请检查报告赛季和装备底材。';
 for(const select_node of workbench_node.querySelectorAll('[data-filter-index]')){select_node.querySelector('option[value="flex"]').textContent='弹性 · '+Math.round(ratio*100)+'%';const filter_index=Number(select_node.dataset.filterIndex);workbench_node.querySelector('[data-threshold-index="'+filter_index+'"]').textContent=threshold_label(search_state.candidate_row.trade_search,filter_index,select_node.value,ratio);}
}

if(typeof document!=='undefined'){
 document.addEventListener('change',change_event=>{const workbench_node=change_event.target.closest('.search-workbench');if(workbench_node)update_search_controls(workbench_node);});
 document.addEventListener('click',click_event=>{
  const action_node=click_event.target.closest('[data-core-only],[data-search-reset]');
  if(!action_node)return;
  const workbench_node=action_node.closest('.search-workbench');
  const search_state=JSON.parse(workbench_node.dataset.searchState);
  for(const select_node of workbench_node.querySelectorAll('[data-filter-index]')){
   const default_role=filter_role(search_state.candidate_row.trade_search.conditions[Number(select_node.dataset.filterIndex)]||'');
   select_node.value=action_node.hasAttribute('data-core-only')?(select_node.value==='core'?'core':'skip'):default_role;
  }
  if(action_node.hasAttribute('data-search-reset'))workbench_node.querySelector('[data-search-ratio]').value='0.85';
  update_search_controls(workbench_node);
 });
}

function incomplete_import(report_data){
 return Boolean(report_data.import_gaps||report_data.analysis_mode==='live_character'&&!(report_data.baseline?.CombinedDPS>0));
}
export function upgrade_value(row){
 if(!Number.isFinite(row.price_divine)||row.price_divine<=0||!Number.isFinite(row.damage_gain)||!Number.isFinite(row.defence_gain))return -Infinity;
 return (row.damage_gain+row.defence_gain)*0.5/row.price_divine;
}
function compare_upgrades(left,right){
 return upgrade_value(right)-upgrade_value(left)||(right.damage_gain+right.defence_gain)-(left.damage_gain+left.defence_gain);
}
export function assess_character(report_data,now_value=Date.now()) {
 validate_report(report_data);
 const baseline_data=report_data.baseline;
 const issue_rows=[],unknown_rows=[];
 if(incomplete_import(report_data))issue_rows.push('武器或技能数据不完整，请先核对 PoB 导入结果');
 for(const [stat_key,stat_label] of [['Str','力量'],['Dex','敏捷'],['Int','智慧']]) {
  const current_value=baseline_data[stat_key],required_value=baseline_data['Req'+stat_key];
  if(!Number.isFinite(current_value)||!Number.isFinite(required_value))unknown_rows.push(stat_label+'需求数据缺失');
  else if(current_value<required_value)issue_rows.push(stat_label+'差 '+format_number(required_value-current_value)+' 点，先满足技能／装备需求');
 }
 for(const [stat_key,stat_label] of [['ManaUnreserved','剩余魔力'],['SpiritUnreserved','剩余精魂']]) {
  if(!Number.isFinite(baseline_data[stat_key]))unknown_rows.push(stat_label+'数据缺失');
  else if(baseline_data[stat_key]<0)issue_rows.push(stat_label+'为负，先检查预留配置');
 }
 const matching_references=(report_data.references||[]).filter(reference_row=>reference_row.matched);
 const mechanisms_known=report_data.mechanism_version===2&&report_data.current_profile?.mechanisms_available===true&&matching_references.length>0;
 if(!mechanisms_known)unknown_rows.push('缺少完整机制解析或同主技能参考，升级方向需先复核');
 unknown_rows.push('触发阈值、转伤与魔力持续回复尚未通过实战验证');
 const report_age=now_value-Date.parse(report_data.generated_at);
 const stale_report=report_age>6*3600000||report_age<0;
 const shortlist_rows=report_data.candidates.filter(candidate_row=>mechanisms_known&&!(Math.abs(report_data.saved_comparison?.TotalDPS)>10)&&issue_rows.length===0&&Number.isFinite(candidate_row.damage_gain)&&Number.isFinite(candidate_row.defence_gain)&&candidate_row.damage_gain>=-5&&candidate_row.defence_gain>=-5&&(candidate_row.damage_gain+candidate_row.defence_gain)>0&&(candidate_row.eligible||candidate_row.blocked_reasons.length===1&&candidate_row.blocked_reasons[0]==='无有效神圣石报价')&&(candidate_row.price_divine===null||Number.isFinite(report_data.budget_divine)&&candidate_row.price_divine<=report_data.budget_divine)).sort(compare_upgrades).slice(0,3);
 return {issue_rows,unknown_rows,matching_references,mechanisms_known,stale_report,shortlist_rows};
}

export function upgrade_diagnosis(report_data){
 const base=report_data.baseline||{},plan=report_data.growth_plan||{};
 const labels={Str:'力量',Dex:'敏捷',Int:'智慧',SpiritUnreserved:'精魂',FireResist:'火抗',ColdResist:'冰抗',LightningResist:'电抗',ChaosResist:'混沌抗性',Life:'生命',EnergyShield:'护盾'};
 const issues=[];
 const resistance_gaps=['FireResist','ColdResist','LightningResist'].filter(key=>Number.isFinite(base[key])&&base[key]<75).sort((a,b)=>base[a]-base[b]).map(key=>labels[key]+'缺 '+format_number(75-base[key])+' 点');
 const gap_note=resistance_gaps.length?'<p>以 75% 为参考目标，'+html_escape(resistance_gaps.join('、'))+'。按游戏面板实际抗性上限复核。</p>':'';
 if(incomplete_import(report_data)){
  const gaps=report_data.import_gaps;
  const detail=gaps?[...(gaps.items||[]),...(gaps.skills||[])].join('、'):report_data.warnings?.find(line=>line.includes('未完整导入'));
  return '<section class="growth-panel"><h3>先修复 PoB 导入 · 暂停装备排名</h3><p>'+html_escape(detail||'没有有效的主技能伤害')+'</p><p>先在 PoB 核对主副手、当前武器组、主技能和精魂预留。若游戏面板完整，请导入已核对的 PoB 分享码重新模拟。当前精魂与抗性仅作排查线索。</p>'+gap_note+'</section>';
 }
 const drift=report_data.saved_comparison?.TotalDPS;
 if(Number.isFinite(drift)&&Math.abs(drift)>10)issues.push('重算总 DPS 与存档相差 '+format_delta(drift)+'。在 PoB 核对第 '+(Number(report_data.main_socket_group)||'?')+' 组主技能、武器组、敌人和增益配置。');
 for(const key of ['Str','Dex','Int']){
  const need=base['Req'+key];
  if(Number.isFinite(base[key])&&need>base[key])issues.push(labels[key]+' '+base[key]+' / '+need+'，还差 '+(need-base[key])+'。先检查宝石等级和属性天赋，再考虑换装。');
 }
 for(const [key,label] of [['SpiritUnreserved','精魂'],['ManaUnreserved','魔力']])if(base[key]<0)issues.push(label+'缺口 '+(-base[key])+'。核对同时启用的预留技能，关闭非必要技能后重新计算。');
 const audit=plan.skill_audit||{};
 const groups=Array.isArray(audit.groups)?audit.groups:[];
 const offensive=groups.filter(row=>row.total>0);
 const selected=groups.find(row=>row.index===audit.selected);
 const saved=audit.saved_dps;
 const near=offensive.filter(row=>row.index!==audit.selected&&saved>0&&Math.abs(row.total/saved-1)<0.05);
 if(Math.abs(drift)>10&&groups.length){
  issues.push(near.length?'这些技能组的总 DPS 与存档相差不到 5%，请核对是否为实际主技能：'+near.map(row=>'#'+row.index+' '+row.name).join('、')+'。未自动切换。':'已试算的其他启用组未匹配存档总 DPS，请核对技能阶段、敌人状态和配置。');
 }
 const change=(before,after)=>before>0&&Number.isFinite(after)?(after/before-1)*100:null;
 const options=groups.filter(row=>Number.isFinite(row.remaining)).map(row=>{
  const damage=change(base.CombinedDPS,row.after_dps),defence=change(base.TotalEHP,row.after_ehp);
  const score=damage===null||defence===null?-Infinity:(damage+defence)/2;
  return {...row,damage,defence,score};
 }).sort((a,b)=>Number(b.remaining>=0)-Number(a.remaining>=0)||(a.remaining<0?b.remaining-a.remaining:0)||b.score-a.score);
 const skill_html=groups.length?'<p>当前技能组 '+html_escape(selected?'#'+selected.index+' '+selected.name:'未匹配')+' · 存档总 DPS '+format_number(saved)+' · 重算 '+format_number(base.TotalDPS)+'</p>'+
 '<details><summary>逐组核对伤害 · '+offensive.length+' 个有输出的技能组</summary>'+offensive.map(row=>'<p>'+html_escape('#'+row.index+' '+row.name)+' · 总 DPS '+format_number(row.total)+' · 综合 DPS '+format_number(row.combined)+'</p>').join('')+'<p>各组独立计算，不可相加。触发、辅助和清图技能不按最高伤害自动替换。</p></details>':'';
 const reserve_html=options.length?'<h4>精魂调整试算 · '+(options[0].remaining>=0?'优先列出能补足缺口的组合':'当前试算仍有缺口')+'</h4>'+options.slice(0,5).map(row=>'<p>停用 '+html_escape(row.name)+' → 精魂余额 '+format_number(row.remaining)+' · 综合伤害 '+format_delta(row.damage)+' · EHP '+format_delta(row.defence)+'</p>').join('')+'<p>同为可行方案时按伤害与 EHP 等权排序。先核对触发、回蓝和手感，未修改角色配置。</p>':base.SpiritUnreserved<0?'<p>'+(groups.length?'没有找到可释放精魂的非主技能组。':'重新模拟可检查各技能组的精魂占用。')+'</p>':'';
 const rows=Array.isArray(plan.probes)?plan.probes:[];
 const repair=rows.find(row=>row.id==='repair');
 const positive=rows.filter(row=>row.id!=='repair'&&Number.isFinite(row.damage_gain)&&Number.isFinite(row.defence_gain)&&row.damage_gain>=0&&row.defence_gain>=0);
 const cards=[];
 const card=(title,body)=>'<article class="growth-card"><h4>'+html_escape(title)+'</h4><p>'+html_escape(body)+'</p></article>';
 for(const [metric,label] of [['damage_gain','伤害'],['defence_gain','生存']]){
  const best=positive.filter(row=>row[metric]>0.01).sort((a,b)=>b[metric]-a[metric])[0];
  if(best)cards.push(card(label+'实验 · '+best.name,'伤害 '+format_delta(best.damage_gain)+' · EHP '+format_delta(best.defence_gain)+(best.checks_passed?'':' · 未通过完整校验')));
 }
 const hits=['Physical','Fire','Cold','Lightning','Chaos'].map((key,i)=>({name:['物理','火焰','冰霜','闪电','混沌'][i],value:base[key+'MaximumHitTaken'],key})).filter(row=>Number.isFinite(row.value)&&row.value>0).sort((a,b)=>a.value-b.value);
 if(hits.length){
  const first=hits[0],res=base[first.key+'Resist'];
  const chaos=rows.find(row=>row.id==='chaos_resist')?.stats?.ChaosMaximumHitTaken;
  cards.push(card('最低单次承伤 · '+first.name,Math.round(first.value)+' 点'+(Number.isFinite(res)?' · 抗性 '+res+'%':'')+(first.key==='Chaos'&&chaos>first.value?' · 加 20% 混沌抗性后 '+Math.round(chaos)+' 点':' · 请结合实际死因判断')));
 }
 const slots=[];
 const rolls=Array.isArray(plan.rolls)?plan.rolls:[];
 const ranked=rolls.filter(row=>row.checks_passed&&Number.isFinite(row.damage_gain)&&Number.isFinite(row.defence_gain)&&row.damage_gain>=0&&row.defence_gain>=0);
 const slot_labels={'Body Armour':'胸甲','Helmet':'头盔','Amulet':'项链','Boots':'鞋子','Belt':'腰带','Gloves':'手套','Ring 1':'戒指 1','Ring 2':'戒指 2','Weapon 1':'主手','Weapon 2':'副手'};
 const roll_text=row=>row.before+' → '+row.after+' · 伤害 '+format_delta(row.damage_gain)+' · EHP '+format_delta(row.defence_gain);
 const winners=new Map();
 for(const [mode,title] of [['balanced','均衡优先'],['dps','输出优先'],['ehp','生存优先']]){
  const score=row=>row.brain_scores?.[mode]??(mode==='balanced'?row.balanced_gain:mode==='dps'?row.damage_gain:row.defence_gain);
  const best=ranked.filter(row=>score(row)>0).sort((a,b)=>score(b)-score(a))[0];
  if(best)winners.set(best,[...(winners.get(best)||[]),title]);
 }
 const repairs=ranked.map(row=>{
  const gains=Object.entries(row.changes||{}).filter(([key,value])=>['FireResist','ColdResist','LightningResist'].includes(key)&&value>0&&base[key]<75);
  const closed=gains.reduce((total,[key,value])=>total+Math.min(value,75-base[key]),0);
  return {row,closed,gains};
 }).filter(entry=>entry.closed>0).sort((a,b)=>b.closed-a.closed||b.row.balanced_gain-a.row.balanced_gain);
 const fix=repairs[0];
 const repair_card=fix&&!issues.length?card('补抗优先 · '+(slot_labels[fix.row.slot]||fix.row.slot),roll_text(fix.row)+' · '+fix.gains.map(([key,value])=>labels[key]+' '+base[key]+' → '+(base[key]+value)).join('，')):'';
 const experiments=Array.isArray(plan.rolls)?'<h3>原装备词缀对照 · '+rolls.length+' 项</h3><p>'+html_escape(plan.rank_engine||'PoB 收益排序')+' · 每次只提高一条现有显性词缀约 10%，向上取整。仅比较本轮变化，不代表可洗出数值或市场性价比。</p>'+
 (issues.length?'<p>基准异常，暂不推荐升级部位。先修正上方问题。</p>':winners.size?'<div class="growth-grid">'+[...winners].map(([row,titles])=>card(titles.join(' / ')+' · '+(slot_labels[row.slot]||row.slot),roll_text(row))).join('')+'</div>':'<p>本轮未找到通过校验且攻防均不下降的提升。</p>')+
 '<details><summary>查看各部位试算与限制</summary>'+rolls.map(row=>card(slot_labels[row.slot]||row.slot,roll_text(row)+(row.checks_passed?'':' · '+(row.blocked_reasons||[]).join('、')))).join('')+
 html_escape(plan.roll_skips?.length?'解析或回装校验未通过：'+plan.roll_skips.join('、'):'仅测试可解析的魔法、稀有装备数值词缀。')+'</details>':'<p>重新模拟可逐件比较现有词缀的增益。</p>';
 for(const [slot,item] of Object.entries(report_data.equipped||{})){
  const after=item?.without;
  if(!Number.isFinite(after?.TotalEHP)||!(base.TotalEHP>0))continue;
  const losses=Object.keys(labels).filter(key=>Number.isFinite(after[key])&&base[key]>after[key]).map(key=>labels[key]+' −'+Math.round(base[key]-after[key]));
  const delta=(after.TotalEHP/base.TotalEHP-1)*100;
  const dps=base.CombinedDPS>0&&Number.isFinite(after.CombinedDPS)?' · 伤害 '+format_delta((after.CombinedDPS/base.CombinedDPS-1)*100):'';
  slots.push({delta,html:card(slot+' · '+item.base,'卸下后 EHP '+format_delta(delta)+dps+'。'+losses.join('、'))});
 }
 const path=(plan.budgets||[]).flatMap(group=>group.paths||[]).filter(row=>row.checks_passed&&row.gain_per_point>0).sort((a,b)=>b.gain_per_point-a.gain_per_point)[0];
 if(!report_data.passive_trials&&path&&!issues.length)cards.push(card('每点综合收益最高 · '+path.points+' 点',path.name+' · 伤害 '+format_delta(path.damage_gain)+' · EHP '+format_delta(path.defence_gain)));
 return '<section class="growth-panel"><h3>'+(issues.length?'先校准角色 · 暂缓购买':'升级方向 · 当前 PoB 配置')+'</h3>'+
 gap_note+issues.map(line=>'<p>'+html_escape(line)+'</p>').join('')+skill_html+reserve_html+repair_card+experiments+
 (repair?card('补足缺口试算 · 非装备报价',repair.modifier+' → 剩余精魂 '+(repair.stats?.SpiritUnreserved??'未知')+' · 伤害 '+format_delta(repair.damage_gain)+' · EHP '+format_delta(repair.defence_gain)):'')+
 '<p>以下比较本轮独立试算的词缀，收益不能叠加，未计入价格。'+(issues.length?'修复后需重新排名。':'')+'</p><div class="growth-grid">'+cards.join('')+'</div>'+
 (slots.length?'<details><summary>换装前要保住什么 · '+slots.length+' 个部位</summary><p>按卸装后 EHP 损失排序。包含连带失效和抗性上限影响，不能直接当作新装备的词缀要求。</p><div class="growth-grid">'+slots.sort((a,b)=>a.delta-b.delta).map(row=>row.html).join('')+'</div></details>':'<p>重新运行本机模拟可查看逐件卸装影响。</p>')+'</section>';
}

export function render_character_health(report_data){
 if(!report_data)return '<div class="empty">当前赛季还没有分析报告。导入本机 PoB 分析报告后，这里会显示角色体检和升级路线；不会使用其他赛季的数据代替。</div>';
 const health_data=assess_character(report_data);
 const baseline_data=report_data.baseline;
 const resource_rows=[['Life','生命'],['EnergyShield','护盾'],['ManaUnreserved','剩余魔力'],['SpiritUnreserved','剩余精魂'],['FireResist','火抗 %'],['ColdResist','冰抗 %'],['LightningResist','电抗 %'],['ChaosResist','混沌抗 %']];
 const next_steps=health_data.shortlist_rows.map(candidate_row=>'<li><strong>'+html_escape(candidate_row.slot+' · '+(candidate_row.base||candidate_row.name))+'</strong><p>伤害 '+format_delta(candidate_row.damage_gain)+' · EHP '+format_delta(candidate_row.defence_gain)+' · '+(candidate_row.price_divine===null?'报价待补充':format_number(candidate_row.price_divine)+' div（报告快照）')+'</p><span>'+ (health_data.stale_report?'先刷新报告，再查当前挂单':candidate_row.price_divine===null?'先找到实际挂单，再录入词缀和报价试算':'核对挂单仍在售，并用实际词缀重新试算')+'</span></li>').join('');
 return '<div class="health-dashboard"><div class="health-title"><div><h3>'+html_escape(report_data.build_name)+'</h3><p>'+html_escape(report_data.league)+' · 报告 '+html_escape(new Date(report_data.generated_at).toLocaleString('zh-CN'))+'</p></div><span class="status-pill">'+(health_data.stale_report?'快照需刷新':'6 小时内快照')+'</span></div><p class="helper">仅基于导入报告；换装、改天赋或技能后请重新计算。</p><div class="health-stats">'+resource_rows.map(([stat_key,stat_label])=>'<div><span>'+stat_label+'</span><strong>'+format_number(baseline_data[stat_key])+'</strong></div>').join('')+'</div><div class="health-stages"><section><h3>当前短板</h3>'+(health_data.issue_rows.length?'<ul>'+health_data.issue_rows.map(issue_text=>'<li>'+html_escape(issue_text)+'</li>').join('')+'</ul>':'<p>已提供的属性／预留数据未发现负值或需求不足；不代表完整体检通过。</p>')+'<p>同主技能参考 '+health_data.matching_references.length+' 份 · 单件试算锁定 '+(report_data.locked_slots||[]).length+' 个部位</p><details><summary>待验证项目与报告提醒</summary><ul>'+[...health_data.unknown_rows,...report_data.warnings].map(warning_text=>'<li>'+html_escape(warning_text)+'</li>').join('')+'</ul></details></section><section><h3>优先升级方向</h3>'+(next_steps?'<ol>'+next_steps+'</ol>':'<p>暂无满足条件的升级方向。先补齐机制参考或处理配置问题；也可查看工作台中的配套调整方案。</p>')+'<p class="helper">按参考换装的伤害与 EHP 均衡收益排序，不是实时性价比排名。每项是独立单件试算，不能相加或直接整套购买。</p></section><section><h3>待验证 · 配套调整</h3><p>涉及已锁定部位、核心暗金或技能机制的调整，需要将装备、天赋与技能一起重算。</p><p>先比较最大承伤、抗性与资源循环，再决定是否接受伤害提升。当前报告未验证完整成型套装。</p></section></div></div>';
}

export function render_growth_plan(report_data){
 if(incomplete_import(report_data))return '<p>导入不完整，已暂停天赋与词缀推荐。</p>';
 const growth_plan=report_data.growth_plan;
 if(!growth_plan||growth_plan.version!==1)return '<section class="growth-panel"><h3>天赋与词缀优化</h3><p>此报告尚无成长诊断，请在本机模拟中重新分析当前角色。</p></section>';
 const render_gains=(row_data)=>'<p class="growth-gains">伤害 <strong>'+format_delta(row_data.damage_gain)+'</strong> · EHP <strong>'+format_delta(row_data.defence_gain)+'</strong></p>';
 const budget_cards=(growth_plan.budgets||[]).map(budget_row=>'<article class="growth-card"><span class="eyebrow">最多 '+html_escape(budget_row.budget)+' 点</span>'+((budget_row.paths||[]).length?(budget_row.paths||[]).map(path_row=>'<h4>'+html_escape(path_row.name)+'</h4><span class="status-pill">新增 '+html_escape(path_row.points)+' 点 · '+(path_row.checks_passed?'数值检查通过':'需复核')+'</span>'+render_gains(path_row)+'<details><summary>查看加点顺序与限制</summary><ol>'+(path_row.nodes||[]).map(node_row=>'<li>'+html_escape(node_row.name)+' <small>#'+html_escape(node_row.id)+'</small><p>'+html_escape((node_row.stats||[]).join('；'))+'</p></li>').join('')+'</ol><p>'+html_escape((path_row.blocked_reasons||[]).join('；'))+'</p></details>').join(''):'<p>未找到本档可试算路径。</p>')+'</article>').join('');
 const probe_cards=(growth_plan.probes||[]).map(probe_row=>'<article class="growth-card"><h4>'+html_escape(probe_row.name)+'</h4>'+render_gains(probe_row)+'<p class="helper">'+(probe_row.checks_passed?'在当前配置下有均衡收益':'未通过均衡收益检查；不等于属性无用')+'</p><details><summary>试算条件</summary><code>'+html_escape(probe_row.modifier)+'</code><p>'+html_escape((probe_row.blocked_reasons||[]).join('；'))+'</p></details></article>').join('');
 return '<section class="growth-panel"><header><p class="eyebrow">CHARACTER GROWTH</p><h3>天赋与词缀优化</h3><p>PoB 树 '+html_escape(growth_plan.tree_version)+' · 已试算 '+html_escape(growth_plan.simulated_paths)+' / '+html_escape(growth_plan.considered_paths)+' 条候选路径</p></header>'+(report_data.passive_trials?'<p>加点请看报告上方的攻坚对比。下方保留单项属性实验。</p>':'<p class="helper">独立候选，未验证可用点数或洗点。</p><div class="growth-grid">'+budget_cards+'</div>')+'<details class="growth-probes" open><summary>哪些属性值得加强？</summary><p class="helper">每次只增加下方指定数值；增量不同，不能当作每点属性或每 div 的价值排名。</p><div class="growth-grid">'+probe_cards+'</div></details><details><summary>阶段过渡与试算范围</summary><p>导入包含 '+html_escape(growth_plan.stage_count)+' 个天赋页。'+html_escape(growth_plan.stage_status)+'</p><ul>'+(growth_plan.limitations||[]).map(limit_text=>'<li>'+html_escape(limit_text)+'</li>').join('')+'</ul><p>'+html_escape((growth_plan.errors||[]).join('；'))+'</p></details></section>';
}

export function render_report(report_data){
 validate_report(report_data);
 const protected_report=report_data.mechanism_version===2;
 const report_warnings=[...report_data.warnings,...(!protected_report?['旧版报告：请重新计算机制检查。']:[]),...(Date.now()-Date.parse(report_data.generated_at)>6*3600000?['快照已超过 6 小时。']:[])];
 const priority_rows=report_data.candidates.filter(candidate_row=>protected_report&&!incomplete_import(report_data)&&(candidate_row.price_divine==null||Number.isFinite(upgrade_value(candidate_row))&&upgrade_value(candidate_row)>0&&candidate_row.price_divine<=(report_data.budget_divine??Infinity))&&!(Math.abs(report_data.saved_comparison?.TotalDPS)>10||report_data.baseline.SpiritUnreserved<0||report_data.baseline.ManaUnreserved<0||['Str','Dex','Int'].some(key=>report_data.baseline[key]<report_data.baseline['Req'+key]))&&(candidate_row.eligible||(candidate_row.blocked_reasons.length===1&&candidate_row.blocked_reasons[0]==='无有效神圣石报价'))).sort(compare_upgrades);
 const priced=priority_rows.filter(row=>row.eligible&&Number.isFinite(upgrade_value(row)));
 const first_choice=priced[0];
 const decision=first_choice?card_decision(first_choice,priced.length):'';
 function card_decision(row,count){
  return '<p class="value-score">本批 '+count+' 个有报价的合格方案中，优先核对 '+html_escape(row.slot+' · '+(row.base||row.name))+'，报价 '+format_number(row.price_divine)+' div · 伤害 '+format_delta(row.damage_gain)+' · EHP '+format_delta(row.defence_gain)+'。按伤害与 EHP 增幅各占一半，再除以报价。仅比较本批输入，未验证在售。</p>';
 }
 const review_rows=report_data.candidates.filter(candidate_row=>!priority_rows.includes(candidate_row));
 const render_candidate=(candidate_row)=>{
  const needs_review=!priority_rows.includes(candidate_row);
  const reason_rows=candidate_row.blocked_reasons.filter(reason_text=>reason_text!=='无有效神圣石报价');
  const detail_rows=Object.entries(stat_labels).filter(([stat_name])=>report_data.baseline[stat_name]!=null||candidate_row.stats[stat_name]!=null).map(([stat_name,stat_label])=>'<tr><td>'+stat_label+'</td><td>'+format_number(report_data.baseline[stat_name])+'</td><td>'+format_number(candidate_row.stats[stat_name])+'</td></tr>').join('');
  return '<article class="upgrade-card '+(needs_review?'needs-review':'priority-card')+'"><div class="upgrade-top"><span class="slot-label">'+html_escape(candidate_row.slot)+'</span><span class="status-pill '+(needs_review?'caution':'positive')+'">'+(needs_review?'待验证':candidate_row.eligible?'优先升级 · 已录报价':'优先找挂单')+'</span></div><h3>'+html_escape(candidate_row.base||candidate_row.name)+'</h3><p class="item-subtitle">'+html_escape(candidate_row.name)+'</p><div class="upgrade-gains"><div><span>换装后伤害</span><strong class="'+(candidate_row.damage_gain>=0?'up':'down')+'">'+format_delta(candidate_row.damage_gain)+'</strong></div><div><span>换装后 EHP</span><strong class="'+(candidate_row.defence_gain>=0?'up':'down')+'">'+format_delta(candidate_row.defence_gain)+'</strong></div><div><span>实际报价</span><strong>'+(candidate_row.price_divine===null?'待询价':format_number(candidate_row.price_divine)+' div')+'</strong></div></div>'+(needs_review?'<p class="risk-preview">'+html_escape(reason_rows[0]||'需要核对机制与配置')+'</p>':candidate_row.eligible?'<p class="value-score">每 div 均衡收益 '+format_number(upgrade_value(candidate_row))+' 个百分点</p><p class="helper">仅在本次候选中比较；报价由你录入，购买前确认仍在售。</p>':'<p class="target-note">值得寻找相近词缀挂单；尚不能评定性价比</p>')+render_trade_search(report_data.league,candidate_row)+'<details class="evidence-panel"><summary>试算依据与风险 <span>'+reason_rows.length+' 项待核对</span></summary><p>'+html_escape(candidate_row.price_basis||'参考装备试算，非实时挂单')+'</p><p>参考：'+html_escape((candidate_row.reference_evidence||[]).map(reference_item=>reference_item.name).join('、')||'未提供')+'</p>'+reason_rows.map(reason_text=>'<p class="missing">'+html_escape(reason_text)+'</p>').join('')+'<div class="table-scroll"><table><thead><tr><th>指标</th><th>当前</th><th>参考换装</th></tr></thead><tbody>'+detail_rows+'</tbody></table></div><details><summary>原始装备词缀</summary><pre class="item-raw">'+html_escape(candidate_row.raw)+'</pre></details></details></article>';
 };
 return '<section class="upgrade-dashboard"><header class="upgrade-header"><div><p class="eyebrow">BUILD UPGRADE LAB</p><h2>'+html_escape(report_data.current_profile?.skill_names?.join(' + ')||report_data.build_name)+'</h2><p>'+html_escape(report_data.league)+' <span>·</span> 预算 '+format_number(report_data.budget_divine)+' div <span>·</span> '+html_escape(new Date(report_data.generated_at).toLocaleString('zh-CN'))+'</p></div><span class="status-pill">'+(report_data.analysis_mode==='listing_compare'?'实际装备试算':'参考换装试算')+'</span></header><div class="upgrade-brief"><strong>'+priority_rows.length+' 个优先目标</strong><span>'+review_rows.length+' 个需调整</span><span>默认弹性下限 85%</span></div><p class="simulation-note">'+(report_data.analysis_mode==='listing_compare'?'按录入的实际词缀独立换装计算；均衡收益 =（伤害提升% + EHP 提升%）÷ 2 ÷ 报价。不同单件收益不能相加。':'收益来自参考装备原值。放宽后的搜索结果需录入实际词缀和报价重新试算。')+'</p>'+render_growth_plan(report_data)+decision+'<div class="upgrade-grid">'+priority_rows.map(render_candidate).join('')+'</div>'+(!priority_rows.length?'<div class="empty">暂无直接升级目标。展开下方配套方案查看原因。</div>':'')+(review_rows.length?'<details class="review-group"><summary>待验证装备与淘汰原因 <span>'+review_rows.length+'</span></summary><div class="upgrade-grid">'+review_rows.map(render_candidate).join('')+'</div></details>':'')+'<details class="report-context"><summary>角色基准、参考机制与计算说明 <span>'+report_warnings.length+' 条提醒</span></summary><p>'+html_escape(report_data.build_name)+' · PoB '+html_escape(report_data.engine_version)+'</p><div class="metrics">'+['TotalDPS','TotalEHP','SpiritUnreserved'].map(stat_name=>'<div class="metric"><small>'+stat_labels[stat_name]+'</small><strong>'+format_number(report_data.baseline[stat_name])+'</strong></div>').join('')+'</div>'+report_warnings.map(warning_text=>'<p class="missing">'+html_escape(warning_text)+'</p>').join('')+(protected_report?render_peer_context(report_data):'')+''+(report_data.skipped?.length?'<h3>未能完成的试算</h3><ul>'+report_data.skipped.map(skipped_row=>'<li>'+html_escape((skipped_row.name||'候选装备')+'：'+skipped_row.error)+'</li>').join('')+'</ul>':'')+'<p>'+html_escape(report_data.coverage)+'</p></details></section>';
}

function render_peer_context(report_data){
 const reference_cards=report_data.references.map(reference_item=>'<li>'+html_escape(reference_item.name)+' · '+html_escape(reference_item.league||'参考赛季未提供')+' · 等级 '+format_number(reference_item.level)+' · '+(reference_item.matched?'同主技能参考':'排除：'+html_escape(reference_item.reasons.join('；')))+' · 辅助重合 '+format_number(reference_item.support_overlap*100)+'%'+(reference_item.support_differences?.length?'；不同辅助：'+html_escape(reference_item.support_differences.join(' / ')):'')+'<p>共同关键天赋：'+html_escape((reference_item.shared_keystones||[]).join('、')||'未解析')+'</p><p>'+html_escape((reference_item.review_notes||[]).join('；'))+'</p></li>').join('');
 const slot_rows=report_data.gear_comparisons.map(slot_row=>'<tr><td>'+html_escape(slot_row.slot)+'</td><td>'+html_escape(slot_row.current_name)+'</td><td>'+html_escape(slot_row.reference_item)+'</td><td>'+(!slot_row.matched?'参考不匹配':slot_row.locked?'单件试算已锁定':slot_row.branch_change?'组合改造，不作单件推荐':'逐件验证')+'</td></tr>').join('');
 return '<section class="advisor-section"><h3>同流派参考与机制保护</h3><p>主技能：'+html_escape(report_data.current_profile?.skill_names?.join(' + '))+'；锁定槽位：'+html_escape(report_data.locked_slots.join('、'))+'</p><ul>'+reference_cards+'</ul><p>以主技能、施放载体和机制判断参考关系，不以装备一致判定流派。装备差异可能是预算、攻防目标或配套需求不同；单件试算保护不代表其他装备不适合该 BD。参考玩家的整体输出不能当作你的换装收益。</p><details><summary>查看当前与参考玩家的装备差异</summary><div class="table-scroll"><table><thead><tr><th>槽位</th><th>当前</th><th>参考玩家</th><th>处理方式</th></tr></thead><tbody>'+slot_rows+'</tbody></table></div></details></section>';
}
