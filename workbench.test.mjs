import test from 'node:test';
import assert from 'node:assert/strict';
import {select_report_rows,resolve_report,report_label} from './public/workbench.js';
const report_rows=[
 {id:'own-old',value:{build_name:'Same name',league:'A',analysis_mode:'current_peer',generated_at:'2026-12-01T10:00:00Z'}},
 {id:'reference-new',value:{build_name:'Same name',league:'A',analysis_mode:'reference_only',generated_at:'2026-12-02T10:00:00Z'}},
 {id:'catalog',value:{league:'A',analysis_mode:'catalog_verify',generated_at:'2026-12-02T11:00:00Z'}},
 {id:'other-season',value:{league:'B',analysis_mode:'current_peer',generated_at:'2026-12-02T12:00:00Z'}}
];
test('report selection resolves exact job report even when a newer similarly named report exists',()=>{
 const visible_rows=select_report_rows(report_rows,'A');
 assert.equal(resolve_report(visible_rows,'own-old').id,'own-old');
 assert.equal(resolve_report(visible_rows,'reference-new').id,'reference-new');
 assert.equal(resolve_report(visible_rows,'other-season').id,'catalog');
 assert.equal(resolve_report([],'own-old'),undefined);
});
test('personal analysis excludes reference and guide evidence; missing season remains empty',()=>{
 assert.deepEqual(select_report_rows(report_rows,'A','mine').map(report_row=>report_row.id),['own-old']);
 assert.deepEqual(select_report_rows(report_rows,'C'),[]);
 assert.equal(report_label(report_rows[1].value),'参考玩家分析');
 assert.equal(report_label(report_rows[2].value),'攻略阶段核实');
});

import {report_bookmark} from './public/workbench.js'
test('remember only selected report IDs per league and handle unavailable tab storage',()=>{
 const original=globalThis.sessionStorage
 try{
  const values=new Map()
  globalThis.sessionStorage={getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)}
  report_bookmark('A','own-old')
  assert.equal(report_bookmark('B'),'')
  assert.equal(resolve_report(select_report_rows(report_rows,'A'),report_bookmark('A')).id,'own-old')
  assert.equal(resolve_report(select_report_rows(report_rows,'A','reference_only'),report_bookmark('A')).id,'reference-new')
  assert.equal(report_bookmark('A'),'own-old')
  globalThis.sessionStorage={getItem(){throw Error('disabled')}}
  assert.equal(report_bookmark('A'),'')
 }finally{if(original===undefined)delete globalThis.sessionStorage;else globalThis.sessionStorage=original}
})
