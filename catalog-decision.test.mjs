import test from 'node:test';
import assert from 'node:assert/strict';
import {stage_decision,render_stage_decision} from './public/catalog-decision.js';
const now_value=Date.parse('2026-12-02T12:00:00Z');
function sample_report(){return {generated_at:'2026-12-02T11:00:00Z',warnings:[],catalog_evidence:{stage:'starter',skill_match:true,source_binding:'author_link_observed',configuration_issues:[],gear_cost:{quoted_at:'2026-12-02T11:00:00Z',priced_slots:['Weapon 1'],missing_slots:['Helmet'],subtotal_divine:12,equipped_total_divine:null}}};}
test('partial quotes can establish over-budget but never establish affordability',()=>{
 assert.match(stage_decision(sample_report(),10,now_value).budget_text,/已超预算 2 div/);
 assert.match(stage_decision(sample_report(),20,now_value).budget_text,/不能判断总预算/);
 assert.match(stage_decision(sample_report(),0,now_value).budget_text,/请输入/);
 const report_data=sample_report();report_data.catalog_evidence.gear_cost.missing_slots=[];report_data.catalog_evidence.gear_cost.equipped_total_divine=12;
 assert.match(stage_decision(report_data,20,now_value).budget_text,/余 8 div；其他启动费用尚未计入/);
 assert.equal(stage_decision(report_data,20,now_value).status,'pending');
});
test('report freshness and quote freshness expire independently',()=>{
 const report_data=sample_report();report_data.catalog_evidence.gear_cost.quoted_at='2026-12-01T11:00:00Z';
 assert.match(stage_decision(report_data,10,now_value).budget_text,/需要重新核价/);
 assert.equal(stage_decision(report_data,10,now_value).fresh_report,true);
 report_data.generated_at='2026-12-01T11:00:00Z';
 assert.equal(stage_decision(report_data,10,now_value).status,'stale');
 report_data.generated_at='2026-12-03T11:00:00Z';
 assert.equal(stage_decision(report_data,10,now_value).status,'stale');
});
test('mechanism and configuration problems take precedence; leveling is not required to match endgame',()=>{
 const report_data=sample_report();report_data.catalog_evidence.skill_match=false;
 assert.equal(stage_decision(report_data,20,now_value).status,'review');
 report_data.catalog_evidence.stage='leveling';
 assert.equal(stage_decision(report_data,20,now_value).status,'pending');
 report_data.catalog_evidence.configuration_issues=['Str 不足'];report_data.warnings=['Str 不足'];
 assert.deepEqual(stage_decision(report_data,20,now_value).issues,['Str 不足']);
 assert.equal(stage_decision(report_data,20,now_value).status,'review');
});
test('missing evidence stays unknown and report text cannot inject markup',()=>{
 assert.equal(stage_decision(null,20,now_value).status,'missing');
 assert.match(stage_decision(null,20,now_value).budget_text,/无法判断/);
 const report_data=sample_report();report_data.warnings=['<img src=x onerror=alert(1)>'];
 assert.doesNotMatch(render_stage_decision(report_data,20,now_value),/<img/);
 assert.match(render_stage_decision(report_data,20,now_value),/&lt;img/);
});
