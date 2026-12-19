import {mount_discovery} from './season-discovery.js';
import {show_workspace} from './workbench.js';
import {stage_decision,render_stage_decision} from './catalog-decision.js';
import {catalog_samples} from './catalog-sample.js';
export const score_axes = {mapping:'刷图',bossing:'攻坚',survival:'生存',leveling:'升级'};
const guide_root = 'https://mobalytics.gg/poe-2/builds/';
// Editorial assessments of the linked variants, not measured performance or author scores.
export const build_catalog = [
 {id:'arc_totems',name:'电弧图腾',skill:'Arc · Spell Totem',ascendancy:'Gemling Legionnaire',type:'图腾',patch:'0.5.5',author:'Ky',updated:'2026-09-29',guide:'arc-gemling-path-of-ky',scores:[9,8,6,4],strength:'自动索敌，连锁清场，操作负担低',condition:'图腾与连锁体系成型；生存需要魔力池与防御配置。',weakness:'约 65–70 级转型；剧情需用手雷等过渡，不能从一级直接照搬。',reasons:['连锁与自动索敌适合清群。','多图腾持续输出；仍需完整技能配置。','攻略指出约 5,000 魔力与 Kurgal’s Gaze 后才更耐打。','评估同机制从剧情起步的便利度；需要过渡与天赋点。']},
 {id:'ice_shot',name:'冰箭狙击',skill:'Ice Shot · Snipe',ascendancy:'Deadeye',type:'远程攻击',patch:'0.5.5',author:'Fubgun',updated:'2026-11-24',guide:'ice-shot-deadeye',scores:[9,9,5,8],strength:'远程清屏，冻结控场，狙击爆发',condition:'按早期至中期地图配置评估；秒杀首领需要更好武器。',weakness:'早期生命与闪避配置仍需补防御，不能把冻结当作全部生存。',reasons:['冰箭范围清怪是主要优势。','Snipe 提供单体爆发，表现受武器影响。','初期生命／闪避体系对装备依赖较大。','有独立剧情路线；随流程持续更新武器。']},
 {id:'ed_lich',name:'精华吸取蔓延',skill:'Essence Drain · Contagion',ascendancy:'Lich',type:'持续伤害',patch:'0.5.5',author:'DEADRABB1T',updated:'2026-11-19',guide:'chaos-dot-lich-starter-deadrabbit',scores:[8,6,9,9],strength:'高密度地图传播，护盾防线，平滑起步',condition:'护盾底材、回复和升华防御组合到位。',weakness:'耗蓝较高；持续伤害并不等于瞬间爆发。',reasons:['Contagion 传播适合密集怪群。','持续伤害稳定，单体需要 Dark Effigy 等配合。','攻略重点为护盾、回复和多层减伤。','有从剧情到地图的连贯路线，低投入可起步。']},
 {id:'bear',name:'狂奔熊',skill:'Rampage · Walking Calamity',ascendancy:'Shaman',type:'近战变形',patch:'0.5（标题）',author:'Ronarray',updated:'2026-09-01',guide:'bear-druid-build-league-starter-to-endgame',scores:[8,7,8,7],strength:'移动中清怪，护甲防御，近战冲锋感',condition:'按中期装备评估；爆炸清屏需足够冰冷伤害。',weakness:'需要管理怒气；动画影响手感，高端爆炸版本投入较高。',reasons:['Rampage 移动清怪，爆炸链依赖装备。','Walking Calamity 与图腾补充单体。','护甲与 Defiance of Destiny 是重要防线。','提供剧情路线，但需适应怒气与动画。']},
 {id:'djinn',name:'Kelari 精灵指令',skill:'Kelari’s Deception · Djinn',ascendancy:'Disciple of Varashta',type:'召唤指令',patch:'0.5.5',author:'ds_lily',updated:'2026-09-04',guide:'djinn-sorceress-end-game',scores:[7,8,8,6],strength:'召唤单体输出，护盾体系，成型后简化操作',condition:'终局 Kelari 路线；Dominion 涂油用于维持 Archon。',weakness:'本攻略从地图开始；剧情要用另附路线，指令机制需适应。',reasons:['Kelari 能清群，但并非专注最快清图。','攻略选择 Kelari 作为主要伤害与暴击弱点来源。','升华与 Navira’s Well 支持护盾防御。','终局配置不可直接用于剧情，需要独立升级路线。']},
 {id:'tactician',name:'弩枪增益叠加',skill:'Galvanic Shards · Stormblast Bolts',ascendancy:'Tactician',type:'远程攻击',patch:'0.5（标题）',author:'Ruetoo',updated:'2026-07-21',guide:'ruetoo-tactician-mirage',scores:[9,9,5,6],strength:'高速清图，自动引爆，强单体爆发',condition:'精魂、增益、引爆与生命回复组成完整循环。',weakness:'低投入防御偏弱；攻略改版后有额外入场门槛，旧报价不作现价。',reasons:['Galvanic Shards 与增益配合清图。','Stormblast Bolts 通过自动引爆提供单体。','作者明确指出防御需要投入。','有剧情分段，但成型增益叠加体系需要转型。']}
];
export const entry_labels={low:'低投入可起步',transition:'低投入路线 · 需转型',gated:'有装备门槛',unknown:'门槛待核实'};
export const cost_profiles={
 arc_totems:{entry:'transition',entry_score:6,start:'有低预算版本，未提供可核对的启动总价。',transition:'约 65–70 级，Ancestral Bond 与图腾配置到位后转型。',finish:'高端魔力与防御装备另计，不能沿用启动预算。',historical:null},
 ice_shot:{entry:'low',entry_score:9,start:'作者说明 Early 版本可自给自足或少量交易起步。',transition:'持续升级武器；暴击／混合护盾是后续阶段。',finish:'首领秒杀与单键成型需要更好的武器和装备。',historical:null},
 ed_lich:{entry:'low',entry_score:9,start:'作者提供低投入剧情至初入地图路线。',transition:'逐步补齐护盾底材、回复与耗蓝处理。',finish:'低血与高施法速度终局版本需另外核价。',historical:null},
 bear:{entry:'transition',entry_score:6,start:'有剧情与早期地图版本；没有可靠启动总价。',transition:'爆炸链需补足冰冷伤害；防御版需核对核心装备。',finish:'作者标注高端爆炸版本昂贵，当前总价未核实。',historical:null},
 djinn:{entry:'unknown',entry_score:null,start:'当前参考为地图阶段，启动总价和最低配置待核实。',transition:'Dominion 涂油是攻略中简化操作的重要条件。',finish:'终局装备与涂油价格待核实。',historical:null},
 tactician:{entry:'gated',entry_score:3,start:'所选为改版后的暴击路线，不等于零预算剧情版本。',transition:'Double Vision 弩、精魂与增益循环需共同满足。',finish:'防御与高端农图需要继续投入。',historical:{min:15,max:20,currency:'神圣石',date:'2026-07-21',league:'Runes of Aldur',stage:'暴击路线转型',kind:'作者历史估算'}}
};
export const review_policy={reviewed_at:'2026-11-29',review_window_days:14};
export function freshness_status(updated_at,reviewed_at=review_policy.reviewed_at,now_value=new Date()) {
 const elapsed_days=date_value=>Math.floor((new Date(now_value).getTime()-Date.parse(date_value+'T00:00:00Z'))/86400000);
 const review_age=elapsed_days(reviewed_at),author_age=elapsed_days(updated_at);
 return {review_current:Number.isFinite(review_age)&&review_age>=0&&review_age<=review_policy.review_window_days,review_age,author_age};
}
export function select_builds(type_filter='all',goal_filter='balanced',search_text='',entry_filter='all',fresh_filter='all',now_value=new Date()) {
 const axis_index=Object.keys(score_axes).indexOf(goal_filter);
 const query_text=search_text.trim().toLocaleLowerCase();
 return build_catalog.filter(build_row=>(type_filter==='all'||build_row.type===type_filter)&&(entry_filter==='all'||cost_profiles[build_row.id].entry===entry_filter)&&(fresh_filter==='all'||freshness_status(build_row.updated,review_policy.reviewed_at,now_value).review_current)&&[build_row.name,build_row.skill,build_row.ascendancy].join(' ').toLocaleLowerCase().includes(query_text)).sort((left_row,right_row)=>{
  const score_value=build_row=>{
   const entry_score=cost_profiles[build_row.id].entry_score;
   if(goal_filter==='budget')return entry_score??-1;
   if(axis_index>=0)return build_row.scores[axis_index];
   return entry_score===null?-1:(build_row.scores.reduce((score_sum,score_item)=>score_sum+score_item,0)+entry_score)/5;
  };
  return score_value(right_row)-score_value(left_row)||left_row.id.localeCompare(right_row.id);
 });
}
const escape_html=value=>String(value).replace(/[&<>"']/g,char_value=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char_value]));
export function render_cost_freshness(build_row,now_value=new Date()) {
 const cost_profile=cost_profiles[build_row.id];
 const freshness=freshness_status(build_row.updated,review_policy.reviewed_at,now_value);
 const old_quote=cost_profile.historical;
 return '<section class="cost-panel" aria-label="造价与门槛"><div class="cost-heading"><strong>'+entry_labels[cost_profile.entry]+'</strong><span>启动友好度 '+(cost_profile.entry_score===null?'待核实':cost_profile.entry_score+'/10')+'</span></div><p class="cost-current">当前赛季启动总价：<b>待核价</b></p><p>'+escape_html(cost_profile.start)+'</p><details><summary>转型门槛与成型投入</summary><p><b>转型：</b>'+escape_html(cost_profile.transition)+'</p><p><b>成型：</b>'+escape_html(cost_profile.finish)+'</p>'+(old_quote?'<p class="cost-history">历史参考：'+old_quote.min+'–'+old_quote.max+' '+escape_html(old_quote.currency)+' · '+escape_html(old_quote.stage)+'<br>'+escape_html(old_quote.league)+' · '+old_quote.date+' · '+escape_html(old_quote.kind)+'<br>不是当前报价，不计入预算匹配。</p>':'<p>原攻略未提供可验证的完整报价，不能推算为零成本。</p>')+'</details></section><div class="freshness-panel"><strong>'+(freshness.review_current?'近期核对过原文':'原文需要重新核对')+'</strong><span>作者更新 '+build_row.updated+' · '+(Number.isFinite(freshness.author_age)?Math.max(0,freshness.author_age)+' 天前':'日期待核实')+'</span><span>本站原文核对 '+review_policy.reviewed_at+' · 14 天复核窗口</span><span>版本／赛季兼容性：待验证</span></div>';
}
export function init_build_catalog(get_league,get_reports=()=>[],on_rollover) {
 const catalog_root=document.getElementById('build_discovery');
 document.getElementById('open_build_library').onclick=()=>{show_workspace('library');document.getElementById('my_build_library').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});};
 const type_select=document.getElementById('build_type');
 type_select.innerHTML='<option value="all">全部机制</option>'+[...new Set(build_catalog.map(build_row=>build_row.type))].map(type_name=>'<option>'+escape_html(type_name)+'</option>').join('');
 function render_catalog() {
  render_decision_board();
  const goal_value=document.getElementById('build_goal').value;
  const selected_rows=select_builds(type_select.value,goal_value,document.getElementById('build_search').value,document.getElementById('build_entry').value,document.getElementById('build_freshness').value);
  document.getElementById('build_result_count').textContent=selected_rows.length+' 个历史构筑 · '+(score_axes[goal_value]||(goal_value==='budget'?'低门槛':'五项均衡'))+'优先';
  document.getElementById('build_scope').textContent='当前选择：'+(get_league()||'正在读取赛季')+'。以下为 0.5 / 0.5.5 历史资料，评分与造价仅供回顾。';
  document.getElementById('build_recommendations').innerHTML=selected_rows.length?selected_rows.map(build_row=>'<article class="discovery-card"><div class="discovery-meta"><span>'+escape_html(build_row.type)+'</span><span>'+escape_html(build_row.patch)+'</span></div><h3>'+escape_html(build_row.name)+'</h3><p class="discovery-skill">'+escape_html(build_row.ascendancy)+' · '+escape_html(build_row.skill)+'</p><p class="discovery-strength">'+escape_html(build_row.strength)+'</p><div class="score-grid">'+Object.entries(score_axes).map(([axis_key,axis_name],axis_index)=>'<div class="score-item'+(goal_value===axis_key?' score-selected':'')+'"><span>'+axis_name+'</span><strong>'+build_row.scores[axis_index]+'<small> / 10</small></strong><meter min="0" max="10" value="'+build_row.scores[axis_index]+'" aria-label="'+axis_name+' '+build_row.scores[axis_index]+' 分"></meter></div>').join('')+'</div><p class="discovery-condition">'+escape_html(build_row.condition)+'</p>'+'<details class="guide-evidence-disclosure"><summary>启动门槛、时效与 PoB 证据</summary>'+render_cost_freshness(build_row)+render_catalog_evidence(build_row.id,get_league(),[...catalog_samples,...get_reports()])+'</details><button type="button" data-verify-build="'+build_row.id+'">导入／重算具体阶段</button><details><summary>短板与评分依据</summary><p>'+escape_html(build_row.weakness)+'</p><dl>'+Object.values(score_axes).map((axis_name,axis_index)=>'<dt>'+axis_name+'</dt><dd>'+escape_html(build_row.reasons[axis_index])+'</dd>').join('')+'</dl><p class="discovery-source">作者更新 '+build_row.updated+' · 本站核对 2026-11-29<br>评分为本站编辑判断，不是作者评分或 PoB 实测。</p></details><a class="discovery-guide" target="_blank" rel="noopener noreferrer" href="'+guide_root+build_row.guide+'">查看 '+escape_html(build_row.author)+' 原攻略</a></article>').join(''):'<div class="empty">没有匹配的 BD。请放宽机制、门槛、核对时间筛选或清空搜索。</div>';
 }
 const decision_panel=document.createElement('section');decision_panel.className='decision-board';decision_panel.setAttribute('aria-label','构筑阶段决策');
 decision_panel.innerHTML='<div class="decision-heading"><div><p class="eyebrow">STAGE PLANNER</p><h3>先看差距，再决定投入</h3></div><span>按赛季 · 按阶段隔离</span></div><div class="catalog-form-grid"><label>目标构筑<select id="decision_build">'+build_catalog.map(build_row=>'<option value="'+build_row.id+'">'+escape_html(build_row.name)+'</option>').join('')+'</select></label><label>目标阶段<select id="decision_stage">'+Object.entries(stage_labels).map(([stage_name,stage_label])=>'<option value="'+stage_name+'"'+(stage_name==='starter'?' selected':'')+'>'+stage_label+'</option>').join('')+'</select></label><label>可用预算（div）<input id="decision_budget" type="number" min="1" step="any" value="100"></label></div><div id="decision_stages" class="decision-stages"></div><div id="decision_result" aria-live="polite"></div><button id="decision_verify" type="button">核实所选阶段</button>';
 catalog_root.insertBefore(decision_panel,document.getElementById('build_recommendations'));
 function render_decision_board(){
  const catalog_id=document.getElementById('decision_build').value;
  const stage_name=document.getElementById('decision_stage').value;
  const budget_value=Number(document.getElementById('decision_budget').value);
  const report_rows=catalog_stage_reports(catalog_id,get_league(),[...catalog_samples,...get_reports()]);
  document.getElementById('decision_stages').innerHTML=Object.entries(stage_labels).map(([stage_key,stage_label])=>{
   const stage_report=report_rows.find(report_row=>report_row.catalog_evidence.stage===stage_key);
   const decision_data=stage_decision(stage_report,budget_value);
   return '<button type="button" data-decision-stage="'+stage_key+'" aria-pressed="'+(stage_name===stage_key)+'"><strong>'+stage_label+'</strong><span>'+({missing:'尚未核实',stale:'需要重算',review:'有待解决问题',pending:'已计算 · 待核实'}[decision_data.status])+'</span></button>';
  }).join('');
  document.getElementById('decision_result').innerHTML=render_stage_decision(report_rows.find(report_row=>report_row.catalog_evidence.stage===stage_name),budget_value);
  const verify_button=document.getElementById('decision_verify');verify_button.dataset.verifyBuild=catalog_id;verify_button.dataset.verifyStage=stage_name;verify_button.dataset.verifyBudget=Number.isFinite(budget_value)&&budget_value>=1?budget_value:100;
 }
 decision_panel.addEventListener('click',click_event=>{const stage_button=click_event.target.closest('[data-decision-stage]');if(stage_button){document.getElementById('decision_stage').value=stage_button.dataset.decisionStage;render_decision_board();}});
 init_catalog_verification(catalog_root,get_league);
 catalog_root.addEventListener('input',input_event=>{if(!input_event.target.closest('#catalog_verify_form'))render_catalog();});
 window.addEventListener('pob-reports-updated',render_catalog);
 document.getElementById('league').addEventListener('change',()=>queueMicrotask(render_catalog));
 window.addEventListener('hashchange',render_catalog);
 // League options arrive asynchronously; reflect the displayed selector without polling.
 const league_observer=new MutationObserver(render_catalog);
 league_observer.observe(document.getElementById('league'),{childList:true});
 render_catalog();
 mount_discovery(catalog_root,get_league,on_rollover);
}

export const stage_labels={leveling:'剧情过渡',starter:'地图启动',transition:'中期转型',endgame:'终局成型'};
export function catalog_stage_reports(catalog_id,league,report_rows){
 return Object.keys(stage_labels).map(stage_name=>report_rows.filter(report_row=>report_row.analysis_mode==='catalog_verify'&&report_row.catalog_evidence?.catalog_id===catalog_id&&report_row.catalog_evidence.stage===stage_name&&report_row.league===league).sort((left_row,right_row)=>Date.parse(right_row.generated_at)-Date.parse(left_row.generated_at))[0]).filter(Boolean);
}
export function render_catalog_evidence(catalog_id,league,report_rows,now_value=Date.now()){
 const stage_reports=catalog_stage_reports(catalog_id,league,report_rows);
 if(!stage_reports.length)return '<section class="catalog-evidence"><strong>PoB 尚未核实</strong><p>当前赛季暂无可运行记录。原文评价与本站编辑评分不代表模拟结果；启动总价仍待核价。</p></section>';
 return '<section class="catalog-evidence"><strong>具体阶段的 PoB 证据</strong>'+stage_reports.map(report_data=>{
  const evidence_data=report_data.catalog_evidence;
  const cost_data=evidence_data.gear_cost;
  const fresh_report=now_value-Date.parse(report_data.generated_at)>=0&&now_value-Date.parse(report_data.generated_at)<=6*3600000;
  const amount_text=cost_data.equipped_total_divine===null?'已填报价合计 '+cost_data.subtotal_divine+' div · 缺 '+cost_data.missing_slots.length+' 个部位报价':'已装备部位合计 '+cost_data.equipped_total_divine+' div · '+(cost_data.within_budget?'在预算内':'超过预算');
  let source_link='';try{const source_location=new URL(evidence_data.source_url);if(source_location.protocol==='https:'&&['mobalytics.gg','pobb.in','poe.ninja'].includes(source_location.hostname))source_link='<a href="'+escape_html(source_location.href)+'" target="_blank" rel="noopener noreferrer">查看本次 PoB 来源</a>';}catch{}
  return '<details class="stage-evidence"><summary>'+stage_labels[evidence_data.stage]+' · '+(fresh_report?'PoB 已运行':'结果需重算')+'</summary><p>'+escape_html(new Date(report_data.generated_at).toLocaleString('zh-CN'))+' · 引擎 '+escape_html(report_data.engine_version)+'</p><p>等级 '+escape_html(evidence_data.level??'未知')+' · '+escape_html(evidence_data.skill_names.join(' / '))+'</p><p>'+(evidence_data.stage==='leveling'?'剧情过渡技能可与终局不同；不能据此证明终局可用。':evidence_data.skill_match?'主技能初筛相符，完整机制与攻略对应关系仍需核对。':'主技能初筛未匹配，不作为该攻略的通过证据。')+'</p><div class="catalog-baseline"><span>生命 '+escape_html(report_data.baseline.Life??'—')+'</span><span>EHP '+escape_html(Number.isFinite(report_data.baseline.TotalEHP)?Math.round(report_data.baseline.TotalEHP):'—')+'</span><span>剩余精魂 '+escape_html(report_data.baseline.SpiritUnreserved??'—')+'</span></div><p>'+escape_html(amount_text)+'</p><p class="helper">仅含已装备主槽位；未包括技能、珠宝、药剂、涂油与制作等费用。完整启动造价：待核价。</p>'+(cost_data.missing_slots.length?'<p>缺价：'+escape_html(cost_data.missing_slots.join('、'))+'</p>':'')+(cost_data.ignored_slots?.length?'<p>未装备部位的报价未计入：'+escape_html(cost_data.ignored_slots.join('、'))+'</p>':'')+'<p>报价录入 '+escape_html(cost_data.quoted_at?new Date(cost_data.quoted_at).toLocaleString('zh-CN'):'未提供')+'，未核实挂单仍在售。</p><p>'+(evidence_data.custom_mods?'含自定义修正，需核对是否人为抬高数值。':'按分享码保存的战斗配置运行；没有统一 Boss 场景，不跨 BD 比较 DPS。')+'</p><ul>'+[...evidence_data.configuration_issues,...report_data.warnings].map(warning_text=>'<li>'+escape_html(warning_text)+'</li>').join('')+'</ul>'+source_link+'<p>'+ (evidence_data.source_binding==='author_link_observed'?'来源链接已与作者原攻略核对。':'来源为导入时填写，尚未确认作者与具体变体对应关系。')+'</p><p class="helper">代码指纹 '+escape_html(report_data.build_hash.slice(0,12))+' · 此记录仅核实这份代码可运行，不等于作者背书或赛季实战验证。</p></details>';
 }).join('')+'</section>';
}
function init_catalog_verification(catalog_root,get_league){
 const slot_labels={'Weapon 1':'主手','Weapon 2':'副手',Helmet:'头盔','Body Armour':'胸甲',Gloves:'手套',Boots:'鞋子',Amulet:'项链',Belt:'腰带','Ring 1':'戒指 1','Ring 2':'戒指 2'};
 const panel_node=document.createElement('details');panel_node.className='catalog-verify-panel';
 panel_node.innerHTML='<summary>核实一个具体阶段 <span>PoB · 配置 · 装备报价</span></summary><p class="helper">初次粘贴完整分享码并说明来源。之后同赛季、同构筑、同阶段可留空代码重新计算；不会自动抓取作者后续改版。</p><p class="helper">已接入作者剧情样本：Ky 手雷过渡 PoB（来源核对 2026-12-01）。它不代表电弧图腾启动或终局配置。</p><button id="verify_builtin" type="button">重算作者剧情样本</button><form id="catalog_verify_form"><input id="verify_registered_source" type="hidden"><div class="catalog-form-grid"><label>目录构筑<select id="verify_catalog_id">'+build_catalog.map(build_row=>'<option value="'+build_row.id+'">'+build_row.name+'</option>').join('')+'</select></label><label>具体阶段<select id="verify_stage">'+Object.entries(stage_labels).map(([stage_name,stage_label])=>'<option value="'+stage_name+'">'+stage_label+'</option>').join('')+'</select></label><label>预算（div）<input id="verify_budget" type="number" min="1" max="1000000" value="100" required></label></div><label>来源链接<input id="verify_source" type="url" maxlength="2000" placeholder="https://pobb.in/...；重算可留空复用"></label><label>PoB 2 分享码<textarea id="verify_code" rows="4" maxlength="100000" placeholder="完整压缩分享码；重算可留空复用，不填写网址或 XML"></textarea></label><details><summary>补充各部位报价（可选）</summary><p class="helper">按这份 PoB 的实际装备填写神圣石报价，未知请留空。每次重算使用本次填写的报价，旧价格不会自动沿用。</p><div class="catalog-quote-grid">'+Object.entries(slot_labels).map(([slot_name,slot_label])=>'<label>'+slot_label+'（div）<input data-gear-quote="'+slot_name+'" type="number" min="0.001" max="1000000" step="any" placeholder="未知"></label>').join('')+'</div></details><button class="primary" type="submit">提交阶段核实</button><p id="verify_message" role="status"></p></form>';
 catalog_root.insertBefore(panel_node,document.getElementById('build_recommendations'));
 document.getElementById('verify_builtin').onclick=()=>{
  document.getElementById('verify_catalog_id').value='arc_totems';document.getElementById('verify_stage').value='leveling';document.getElementById('verify_code').value='';document.getElementById('verify_source').value='https://pobb.in/DttTF88yOjkA';document.getElementById('verify_registered_source').value='ky_leveling_v1';
  document.getElementById('catalog_verify_form').requestSubmit();
 };
 for(const field_id of ['verify_catalog_id','verify_stage','verify_code','verify_source'])document.getElementById(field_id).addEventListener('input',()=>document.getElementById('verify_registered_source').value='');
 catalog_root.addEventListener('click',click_event=>{const action_node=click_event.target.closest('[data-verify-build]');if(!action_node)return;document.getElementById('verify_catalog_id').value=action_node.dataset.verifyBuild;if(action_node.dataset.verifyStage)document.getElementById('verify_stage').value=action_node.dataset.verifyStage;if(action_node.dataset.verifyBudget)document.getElementById('verify_budget').value=action_node.dataset.verifyBudget;document.getElementById('verify_registered_source').value='';panel_node.open=true;panel_node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});document.getElementById('verify_stage').focus();});
 document.getElementById('catalog_verify_form').onsubmit=async submit_event=>{
  submit_event.preventDefault();const button_node=submit_event.target.querySelector('button[type=submit]');button_node.disabled=true;
  const message_node=document.getElementById('verify_message');message_node.textContent='正在提交…';
  try{
   const gear_quotes={};for(const input_node of document.querySelectorAll('[data-gear-quote]'))if(input_node.value!=='')gear_quotes[input_node.dataset.gearQuote]=Number(input_node.value);
   const response=await fetch('/api/pob/jobs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({preset:'catalog_verify',catalog_source:document.getElementById('verify_registered_source').value,catalog_id:document.getElementById('verify_catalog_id').value,stage:document.getElementById('verify_stage').value,league:get_league(),budget:Number(document.getElementById('verify_budget').value),build_code:document.getElementById('verify_code').value.trim(),source_url:document.getElementById('verify_source').value.trim(),gear_quotes})});
   const response_data=await response.json();if(!response.ok)throw new Error(response_data.error||'提交失败');
   message_node.textContent=response_data.reused?'同阶段已有任务，本次内容未覆盖；完成后再提交。':'已排队。完成后在“我的分析”查看攻略核实报告，也会更新对应卡片。';
   window.dispatchEvent(new Event('pob-task-submitted'));
  }catch(error){message_node.textContent=error.message;}finally{button_node.disabled=false;}
 };
}
