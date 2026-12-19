import test from 'node:test';
import assert from 'node:assert/strict';
import {render_brain_audit} from './public/brain-audit.js';

test('audit keeps absent and failed reports distinct from success',()=>{
 assert.match(render_brain_audit(null),/尚无审计/);
 assert.match(render_brain_audit({status:'failed'}),/审计未完成/);
 assert.doesNotMatch(render_brain_audit({status:'failed'}),/已运行/);
});
test('audit escapes source details and does not invent missing damage',()=>{
 const report_html=render_brain_audit({status:'completed',raw_stats:{effective_dps:0,effective_dps_source:'none'},warnings:['<img src=x onerror=alert(1)>'],stripped_flags:[{flag:'<script>',reason:'condition'}],warning_codes:['needs_skill_confirmation']});
 assert.match(report_html,/待确认/);
 assert.match(report_html,/需要确认主技能/);
 assert.doesNotMatch(report_html,/<img|<script>/);
 assert.match(report_html,/&lt;img/);
 assert.match(report_html,/不参与换装收益排名/);
});
