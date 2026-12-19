import test from 'node:test';
import assert from 'node:assert/strict';
import {render_report,validate_report,assess_character,render_character_health} from './public/advisor.js';

test('reports escape item text and never link to an untrusted listing origin',()=>{
 const report_data={schema_version:1,report_type:'pob_upgrade_analysis',build_name:'<img onerror=alert(1)>',build_hash:'a'.repeat(64),generated_at:new Date().toISOString(),league:'Test league',baseline:{TotalDPS:100},warnings:[],candidates:[{name:'<script>bad</script>',slot:'Helmet',stats:{},blocked_reasons:[],price_divine:1,source_type:'listing_input',source_url:'https://evil.example/steal',raw:'<b>raw</b>'}]};
 const rendered_html=render_report(report_data);
 assert.ok(rendered_html.includes('&lt;script&gt;'));
 assert.ok(!rendered_html.includes('<img onerror'));
 assert.ok(!rendered_html.includes('https://evil.example'));
 assert.ok(rendered_html.includes('旧版报告'));
 assert.throws(()=>validate_report({...report_data,build_hash:'bad'}));
});

test('character health preserves unknowns and gates upgrade directions on configuration and budget',()=>{
 const report_data={schema_version:1,mechanism_version:2,report_type:'pob_upgrade_analysis',build_name:'<b>Test</b>',build_hash:'a'.repeat(64),generated_at:'2026-11-30T08:00:00Z',league:'Test',budget_divine:10,baseline:{Str:20,ReqStr:30,ManaUnreserved:-1},warnings:[],references:[{matched:true}],gear_comparisons:[],locked_slots:[],current_profile:{mechanisms_available:true},candidates:[{name:'Ring',slot:'Ring 1',stats:{},price_divine:null,blocked_reasons:['无有效神圣石报价'],damage_gain:10,defence_gain:2}]};
 const blocked_health=assess_character(report_data,Date.parse('2026-11-30T09:00:00Z'));
 assert.equal(blocked_health.issue_rows.length,2);
 assert.equal(blocked_health.shortlist_rows.length,0);
 assert.ok(blocked_health.unknown_rows.includes('敏捷需求数据缺失'));
 const valid_report={...report_data,baseline:{Str:30,ReqStr:30,ManaUnreserved:1}};
 assert.equal(assess_character(valid_report).shortlist_rows.length,1);
 assert.equal(assess_character({...valid_report,references:[]}).shortlist_rows.length,0);
 assert.equal(assess_character({...valid_report,candidates:[{...report_data.candidates[0],price_divine:20,eligible:true,blocked_reasons:[]}]}).shortlist_rows.length,0);
 assert.equal(assess_character(valid_report,Date.parse('2026-12-01T08:00:00Z')).stale_report,true);
 assert.ok(render_character_health(valid_report).includes('&lt;b&gt;Test&lt;/b&gt;'));
 assert.ok(render_character_health(null).includes('当前赛季还没有分析报告'));
});

test('peer-backed unpriced improvements remain quote targets, never purchase recommendations',()=>{
 const report_data={schema_version:1,mechanism_version:2,report_type:'pob_upgrade_analysis',build_name:'Test',build_hash:'b'.repeat(64),generated_at:new Date().toISOString(),league:'Test',baseline:{TotalDPS:100},warnings:[],references:[],gear_comparisons:[],locked_slots:[],current_profile:{skill_names:['Arc']},candidates:[{name:'Peer ring',slot:'Ring 1',stats:{},blocked_reasons:['无有效神圣石报价'],price_divine:null,source_type:'peer_reference',base:'Mnemonic Ring',rarity:'RARE',eligible:false}]};
 const rendered_html=render_report(report_data);
 assert.ok(rendered_html.includes('值得寻找相近词缀挂单'));
 assert.ok(rendered_html.includes('尚不能评定性价比'));
 assert.ok(!rendered_html.includes('通过参考与保护规则筛选'));
});

test('priced eligible results show value score while bundles show members without a fake search',()=>{
 const report_data={schema_version:1,mechanism_version:2,report_type:'pob_upgrade_analysis',analysis_mode:'listing_compare',build_name:'Test',build_hash:'c'.repeat(64),generated_at:new Date().toISOString(),league:'Test',baseline:{TotalDPS:100},warnings:[],references:[],gear_comparisons:[],locked_slots:[],current_profile:{skill_names:['Arc']},candidates:[{name:'Equipment bundle',slot:'Bundle',stats:{TotalDPS:110},blocked_reasons:[],price_divine:5,source_type:'bundle_input',eligible:true,value_score:2,damage_gain:10,defence_gain:10,members:[{slot:'Ring 1',name:'Ring',price_divine:2},{slot:'Ring 2',name:'Other',price_divine:3}]}]};
 const rendered_html=render_report(report_data);
 assert.ok(rendered_html.includes('每 div 均衡收益 2'));
 assert.ok(rendered_html.includes('实际装备试算'));
 assert.ok(rendered_html.includes('整组重新计算'));
 assert.ok(!rendered_html.includes('缺少可用筛选条件'));
 assert.ok(!rendered_html.includes('尚不能评定性价比'));
});

test('live import gaps suppress misleading roll and skill rankings',async()=>{
 const {upgrade_diagnosis}=await import('./public/advisor.js');
 const html=upgrade_diagnosis({analysis_mode:'live_character',baseline:{CombinedDPS:null,FireResist:59},growth_plan:{rolls:[{before:'misleading',damage_gain:80}]}});
 assert.match(html,/暂停装备排名/);
 assert.match(html,/火抗缺 16/);
 assert.ok(!html.includes('misleading'));
});
test('balanced value compares prices and rejects unknown costs',async()=>{
 const {upgrade_value}=await import('./public/advisor.js');
 assert.equal(upgrade_value({price_divine:2,damage_gain:10,defence_gain:2}),3);
 assert.equal(upgrade_value({price_divine:null,damage_gain:60,defence_gain:4}),-Infinity);
});
