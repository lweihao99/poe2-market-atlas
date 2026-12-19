const escape_html=value=>String(value??'').replace(/[&<>"']/g,char_value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char_value]));
const slot_labels={'Weapon 1':'主手','Weapon 2':'副手',Helmet:'头盔','Body Armour':'胸甲',Gloves:'手套',Boots:'鞋子',Amulet:'项链',Belt:'腰带','Ring 1':'戒指 1','Ring 2':'戒指 2'};
const fresh_at=(time_value,now_value)=>Number.isFinite(Date.parse(time_value))&&now_value-Date.parse(time_value)>=0&&now_value-Date.parse(time_value)<=6*3600000;
const amount_text=value=>Number(value.toFixed(3)).toLocaleString('zh-CN');

// A successful engine run is evidence, never automatic approval to buy or transition.
export function stage_decision(report_data,budget_value,now_value=Date.now()){
 const valid_budget=Number.isFinite(budget_value)&&budget_value>=1;
 const action_rows=[];
 if(!report_data)return {status:'missing',headline:'先核实这个阶段',actions:['导入该阶段的完整 PoB 分享码；其他阶段的结果不能代替。'],budget_text:valid_budget?'尚无报价，无法判断预算':'请输入至少 1 div 的预算',coverage_text:'尚无装备报价',issues:[],missing_slots:[],fresh_report:false};
 const evidence_data=report_data.catalog_evidence||{};
 const cost_data=evidence_data.gear_cost||{};
 const fresh_report=fresh_at(report_data.generated_at,now_value);
 const fresh_quote=fresh_at(cost_data.quoted_at,now_value);
 const issues=[...new Set([...(evidence_data.configuration_issues||[]),...(report_data.warnings||[])])];
 if(!fresh_report)action_rows.push('重新计算本阶段：报告超过 6 小时、时间异常或未记录时间。');
 if(evidence_data.stage!=='leveling'&&!evidence_data.skill_match)action_rows.push('核对主技能与机制；当前代码不能作为所选攻略阶段的通过证据。');
 if(evidence_data.custom_mods)action_rows.push('先核对 PoB 自定义修正，再评估伤害与防御。');
 if(issues.length)action_rows.push('先处理下方配置与数据问题，再比较装备收益。');
 if(evidence_data.source_binding!=='author_link_observed')action_rows.push('核对分享码与作者具体变体的对应关系。');
 const missing_slots=cost_data.missing_slots||[];
 const priced_count=cost_data.priced_slots?.length||0;
 const subtotal_value=cost_data.subtotal_divine;
 const known_subtotal=Number.isFinite(subtotal_value)&&subtotal_value>=0&&priced_count>0;
 const complete_quote=known_subtotal&&!missing_slots.length&&Number.isFinite(cost_data.equipped_total_divine);
 let budget_text='尚无报价，无法判断预算';
 if(!valid_budget)budget_text='请输入至少 1 div 的预算';
 else if(known_subtotal&&!fresh_quote)budget_text='报价已过期或时间未知，需要重新核价';
 else if(known_subtotal&&subtotal_value>budget_value){
  budget_text='已知装备报价已超预算 '+amount_text(subtotal_value-budget_value)+' div';
  action_rows.push('在保持技能机制与防御需求的前提下，寻找更便宜的候选；有实际装备文本后再试算。');
 }else if(complete_quote)budget_text='已报价装备后余 '+amount_text(budget_value-subtotal_value)+' div；其他启动费用尚未计入';
 else if(known_subtotal)budget_text='已知 '+amount_text(subtotal_value)+' div，尚有 '+missing_slots.length+' 个部位缺价；不能判断总预算';
 if(missing_slots.length||!priced_count)action_rows.push('先补齐实际装备报价，再评估可负担性；未知价格不按零计算。');
 else if(!fresh_quote)action_rows.push('核对当前挂单价格并重新提交报价。');
 action_rows.push('另核对技能、珠宝、药剂、涂油与制作等成本；完整启动总价仍待核价。');
 const needs_review=!!issues.length||!!evidence_data.custom_mods||(evidence_data.stage!=='leveling'&&!evidence_data.skill_match);
 return {status:!fresh_report?'stale':needs_review?'review':'pending',headline:!fresh_report?'报告需要重算':needs_review?'先解决配置与数据问题':'已计算，仍需核实启动条件',actions:action_rows,budget_text,coverage_text:priced_count+' / '+(priced_count+missing_slots.length)+' 个已装备部位有报价',issues,missing_slots,fresh_report};
}

export function render_stage_decision(report_data,budget_value,now_value=Date.now()){
 const decision_data=stage_decision(report_data,budget_value,now_value);
 return '<div class="decision-result" data-state="'+decision_data.status+'"><div class="decision-metrics"><div><span>下一步</span><strong>'+escape_html(decision_data.headline)+'</strong></div><div><span>报价覆盖</span><strong>'+escape_html(decision_data.coverage_text)+'</strong></div><div><span>预算判断</span><strong>'+escape_html(decision_data.budget_text)+'</strong></div></div>'+(decision_data.missing_slots.length?'<p>待补报价：'+decision_data.missing_slots.map(slot_name=>escape_html(slot_labels[slot_name]||slot_name)).join('、')+'</p>':'')+'<ol class="decision-actions">'+decision_data.actions.map(action_text=>'<li>'+escape_html(action_text)+'</li>').join('')+'</ol>'+(decision_data.issues.length?'<details><summary>查看 '+decision_data.issues.length+' 项具体问题</summary><ul>'+decision_data.issues.map(issue_text=>'<li>'+escape_html(issue_text)+'</li>').join('')+'</ul></details>':'')+'<p class="helper">预算变化只重新计算报价差额，不重跑 PoB。报价由你填写，未确认挂单仍在售；此面板不自动判定可启动或推荐购买。</p></div>';
}
