import {init_affix_search} from './affix-search.js';

const escape_text=text_value=>String(text_value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const number_text=number_value=>Number.isFinite(number_value)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(number_value):'未知';
const safe_rows=row_values=>Array.isArray(row_values)?row_values:[];
// Legacy report renderer remains available for previously saved results.
function safe_source(source_url){try{const parsed_url=new URL(source_url);return parsed_url.protocol==='https:'&&['poe.ninja','pobb.in'].includes(parsed_url.hostname)?parsed_url.href:'';}catch{return '';}}
function note_list(note_rows){return safe_rows(note_rows).length?'<details><summary>依据与限制</summary><ul>'+safe_rows(note_rows).slice(0,30).map(note_text=>'<li>'+escape_text(note_text)+'</li>').join('')+'</ul></details>':'';}
function result_cards(card_rows){return '<div class="brain-result-grid">'+card_rows.join('')+'</div>';}

export function render_tool_result(report_data){
 const data=report_data.data||{};
 const result_meta='<p class="brain-result-meta">'+escape_text(report_data.league)+' · 生成于 '+escape_text(new Date(report_data.generated_at).toLocaleString('zh-CN'))+' · poe2brain '+escape_text(report_data.version)+' · 数据规则 '+escape_text(data.patch||'0.5.5')+'</p>';
 let result_html='';
 if(report_data.task==='regex'){
  const regex_names={brick_regex:'标出危险地图',safe_runnable_regex:'排除已识别危险',juicing_regex:'地图收益词缀',tablet_regex:'洗碑牌',vendor_regex:'逛商店',relic_regex:'挑圣物',custom_stash_regex:'整理仓库'};
  result_html='<p>“排除已识别危险”不代表地图一定安全。模型只能覆盖已识别机制；在英文客户端搜索栏粘贴，先用已知物品检查。</p>'+result_cards(Object.entries(regex_names).filter(([field_name])=>data[field_name]).map(([field_name,label_text])=>{
   const regex_data=data[field_name],valid_value=regex_data.within_client_limit===true&&typeof regex_data.regex==='string'&&regex_data.regex.length<=50;
   return '<article class="brain-result-card"><h4>'+label_text+'</h4><code>'+escape_text(regex_data.regex)+'</code><p>'+escape_text(regex_data.char_length)+' / 50 字符 · '+(valid_value?'长度检查通过':'超出限制，禁止复制')+'</p><p>样本覆盖 '+number_text(regex_data.matched_target_count)+' / '+number_text(regex_data.total_targets)+' · 漏配 '+number_text(regex_data.false_negatives)+' · 误配 '+number_text(regex_data.false_positives)+'</p><button type="button" data-copy-regex="'+field_name+'" '+(valid_value?'':'disabled')+'>复制搜索词</button></article>';
  }))+note_list(data.atlas_warnings);
 }else if(report_data.task==='filter'){
  const validation_data=data.validation||{},context_data=data.build_context;
  result_html='<div class="brain-kpis"><div><strong>'+number_text(validation_data.error_count)+'</strong><span>结构错误</span></div><div><strong>'+number_text(validation_data.warning_count)+'</strong><span>校验警告</span></div><div><strong>'+number_text(validation_data.total_blocks)+'</strong><span>过滤规则</span></div></div><p>角色：'+escape_text(context_data?.ascendancy_name||'未识别')+' · '+escape_text(context_data?.main_skill||'技能待确认')+'</p><p>偏好底材：'+escape_text(safe_rows(context_data?.equipped_bases).join('、')||'未识别')+'</p><p>使用离线参考价格分层；校验针对上游 0.5.5 规则，不等于当前游戏已加载成功。此版本使用内置声音，尚未接入自定义语音包与浏览器试听。</p><button type="button" class="primary" data-download-filter '+(validation_data.valid&&context_data?'':'disabled')+'>下载独立 .filter</button>'+note_list(safe_rows(validation_data.diagnostics).map(row_data=>row_data.message))+'<details><summary>查看实际过滤规则</summary><pre class="brain-filter-text">'+escape_text(data.filter_text)+'</pre></details>';
 }else if(report_data.task==='sleeper'){
  result_html='<p>已审计索引样本 '+number_text(data.corpus_total_builds)+' · 命中 '+number_text(data.matched_builds)+' · 索引时间 '+escape_text(data.index_updated_at||'未知')+'</p>';
  result_html+=safe_rows(data.builds).length?result_cards(data.builds.map(build_data=>{
   const source_url=safe_source(build_data.ninja_url);
   return '<article class="brain-result-card"><span class="eyebrow">'+escape_text(build_data.ascendancy_name||build_data.class_name)+'</span><h4>'+escape_text(build_data.main_skill||'主技能待确认')+'</h4><p>'+escape_text(build_data.character)+' · Lv '+number_text(build_data.level)+'</p><p>关键机制：'+escape_text(safe_rows(build_data.keystones).join('、')||'未标记，需看 PoB')+'</p><p>辅助技能：'+escape_text(safe_rows(build_data.support_gems).slice(0,5).join('、'))+'</p><p>审计 DPS '+number_text(build_data.dewatered_dps)+' · EHP '+number_text(build_data.dewatered_ehp)+'</p><p>上游黑马分 '+number_text(build_data.sleeper_score)+' · 不同技能口径不可直接比较</p>'+(source_url?'<a target="_blank" rel="noopener noreferrer" href="'+escape_text(source_url)+'">查看角色与来源</a>':'')+'</article>';
  })):'<div class="brain-empty">该赛季没有符合条件的已审计样本。不会用其他赛季补齐；可更换筛选或等待索引更新。</div>';
  result_html+=note_list(data.notes);
 }else if(report_data.task==='farming'){
  result_html=(safe_rows(data.strategies).length?'':'<p class="brain-empty">没有足够报价支持路线排名，请稍后刷新。</p>')+'<p>行情快照获取时间 '+escape_text(data.market_fetched_at||'未知')+' · 实际聚合物品 '+number_text(data.market_item_count)+'</p><p>按市场流动性和角色适配评分，不是 div/小时或利润保证。生成时间不等于行情源更新时间，交易前仍需确认价格和成交量。</p>'+result_cards(safe_rows(data.strategies).map(strategy_data=>'<article class="brain-result-card"><span class="eyebrow">模型评分 '+number_text(strategy_data.score)+'</span><h4>'+escape_text(strategy_data.zh_name||strategy_data.name)+'</h4><p>预估门票 '+number_text(strategy_data.estimated_input_cost_exalted)+' 崇高 · 有报价物品 '+number_text(strategy_data.market_summary?.priced_count)+'</p><p>重点产出：'+escape_text(strategy_data.top_payout_item||'暂无可靠报价')+'</p><p>'+escape_text(strategy_data.tablet_setup)+'</p>'+note_list([...(strategy_data.fit_reasons||[]),...(strategy_data.build_warnings||[]),...(strategy_data.execution_steps||[])])+'</article>'));
 }else if(report_data.task==='craft'){
  const budget_known=Number.isFinite(data.p80_cost_exalted)&&Number.isFinite(data.budget_exalted);
  const over_budget=budget_known&&data.p80_cost_exalted>data.budget_exalted;
  result_html='<h4>'+escape_text(data.base_type)+' · 物等 '+number_text(data.item_level)+'</h4><p>'+escape_text(safe_rows(data.target_descriptions).join(' + '))+'</p><div class="brain-kpis">'+[['P50',data.p50_cost_exalted],['P80',data.p80_cost_exalted],['P95',data.p95_cost_exalted]].map(([label_text,metric_value])=>'<div><strong>'+number_text(metric_value)+'</strong><span>'+label_text+' · 崇高</span></div>').join('')+'</div><p class="'+(over_budget?'brain-budget-warning':'')+'">'+(!budget_known?'缺少成本或预算，暂不能判断。':over_budget?'P80 超出你的预算。':'P80 未超过输入预算；仍有尾部风险。')+'预算 '+number_text(data.budget_exalted)+' 崇高。</p><p>P80 是模型模拟中约 80% 成本结果所在的分位点，不是成功率或花费上限。仅覆盖所填目标词缀。</p><p>预期成本 '+number_text(data.expected_cost_exalted)+' 崇高 · 你填写的购买价 '+number_text(report_data.tool_options?.buy_price)+' 崇高</p><p>材料价使用你填写的报价，缺失项回退到上游离线参考价；不是实时市场结论。模拟次数 '+number_text(data.simulation_count)+'。</p>'+note_list([...(data.warnings||[]),...safe_rows(data.policy_steps).map(step_data=>'步骤 '+step_data.step_index+'：'+step_data.recommended_action+' · 单步参考成本 '+number_text(step_data.step_cost_exalted)+' 崇高 · 条件 '+step_data.when_state)]);
 }
 return result_meta+result_html+'<p class="brain-source">Based on <a href="https://github.com/lifan-builds/poe2brain" target="_blank" rel="noopener noreferrer">poe2brain by lifan-builds</a> · 固定版本，当前游戏兼容性需另行核实。</p>';
}

export function init_brain_tools(get_league,get_reports){
 const panel=document.getElementById('workspace_brain')
 init_affix_search(panel,get_league,get_reports)
}
