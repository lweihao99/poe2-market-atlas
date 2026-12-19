const escape_text = text_value => String(text_value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const metric_text = metric_value => Number.isFinite(metric_value)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0}).format(metric_value):'待确认';
const code_labels = {totem_per_totem_dps:'图腾按单体计算，非整套总伤害',dps_inflated:'条件增益影响伤害',conditional_support_padding:'辅助技能触发条件待核实',low_player_iir:'角色稀有度偏低',weapon_swap_trap:'副武器属性需求风险',thin_attribute_margin:'属性余量偏低',uncapped_elemental_resistances:'元素抗性未满',low_chaos_resist:'混沌抗性偏低',unsustainable_mana:'魔力循环待核实',low_phys_max_hit:'物理承伤偏低',slow_mobility:'机动性偏低',over_invested_iir:'稀有度投入偏高',high_pob_inflation:'条件增益影响较大',support_padding:'辅助技能配置待核实',needs_skill_confirmation:'需要确认主技能',unselected_quest_rewards:'剧情奖励选择不完整'};
const safe_rows = row_values => Array.isArray(row_values)?row_values.slice(0,20):[];

export function render_brain_audit(audit_data){
 const section_head='<section class="brain-audit"><div class="brain-heading"><div><span class="eyebrow">POE2BRAIN · 独立验证</span><h3>配置审计</h3></div>';
 if(audit_data?.error_type==='MissingTree')return section_head+'<span class="badge">版本不匹配</span></div><p>本机 poe2brain 缺少 1.0 天赋树，已跳过独立审计。下方数值由已安装的 PoB 2 计算，未核实持续攻坚伤害。</p></section>';
 if(!audit_data||audit_data.status!=='completed')return section_head+'<span class="badge">'+(audit_data?.status==='failed'?'审计未完成':'尚无审计')+'</span></div><p>原有模拟报告仍可查看。重新发起本机模拟后，这里会显示条件增益与首领场景核查；本机需要已安装 poe2brain 组件。</p></section>';
 const raw_stats=audit_data.raw_stats||{}, audit_stats=audit_data.sustainable_pinnacle_stats||{};
 const warning_rows=[...new Set([...safe_rows(audit_data.warning_codes),...safe_rows(audit_data.bottleneck_codes)])];
 const flag_rows=safe_rows(audit_data.stripped_flags);
 const dps_value=stats_data=>stats_data.effective_dps_source&&stats_data.effective_dps_source!=='none'?metric_text(stats_data.effective_dps):'待确认';
 const metric_rows=[['选定技能 DPS',dps_value(raw_stats),dps_value(audit_stats)],['有效生命 EHP',metric_text(raw_stats.total_ehp),metric_text(audit_stats.total_ehp)]];
 return section_head+'<span class="badge">已运行 · 待结合机制判断</span></div><p>原配置与收紧条件后的首领场景对照。均由独立引擎估算，不代表实战保证，也不参与换装收益排名。</p>'+
 '<div class="brain-metrics"><table><thead><tr><th>指标</th><th>原配置</th><th>审计场景</th></tr></thead><tbody>'+metric_rows.map(metric_row=>'<tr>'+metric_row.map((cell_text,cell_index)=>cell_index?'<td>'+cell_text+'</td>':'<th>'+cell_text+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>'+
 '<p class="brain-scenario">技能：'+escape_text(audit_data.skill_name||'待确认')+' · 场景：'+escape_text(audit_data.configured_boss||'未指定')+' → '+escape_text(audit_data.audited_boss||'未指定')+' · 调整 '+flag_rows.length+' 项条件 · 未识别词缀 '+metric_text(audit_data.unparsed_count)+'</p>'+
 (warning_rows.length?'<div class="brain-signals">'+warning_rows.map(code_name=>'<span>'+escape_text(code_labels[code_name]||code_name)+'</span>').join('')+'</div>':'<p>未返回分类风险提示；这不等于已证明构筑无风险。</p>')+
 '<details><summary>查看调整依据与原始提示</summary><ul>'+flag_rows.map(flag_row=>'<li><strong>'+escape_text(flag_row?.flag)+'</strong>：'+escape_text(flag_row?.reason)+'</li>').join('')+safe_rows(audit_data.warnings).concat(safe_rows(audit_data.bottlenecks)).map(message_text=>'<li>'+escape_text(message_text)+'</li>').join('')+'</ul></details>'+
 (audit_data.details_truncated?'<p>较长明细已截取前 20 项。</p>':'')+
 '<p class="brain-source">Based on <a href="https://github.com/lifan-builds/poe2brain" target="_blank" rel="noopener noreferrer">poe2brain by lifan-builds</a> · '+escape_text(audit_data.version)+' · '+escape_text(audit_data.checked_at)+'<br>审计代码 '+escape_text(audit_data.source_commit?.slice(0,12))+' · PoB '+escape_text(audit_data.pob_commit?.slice(0,12))+'。版本固定，未验证与当前赛季补丁完全一致。</p></section>';
}
