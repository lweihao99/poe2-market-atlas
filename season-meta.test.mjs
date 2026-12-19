import test from 'node:test';
import assert from 'node:assert/strict';
import {validate_meta_snapshot,compare_meta_snapshots} from './public/season-meta.js';
const snapshot_data={game:'poe2',league:'test',mode:'SC Trade',population_scope:'all',level_floor:90,sampling_method:'summary',metric_definition:'characters',skill_counting:'main',source_kind:'public_page',source_url:'https://poe.ninja/poe2/builds',snapshot_at:'2026-12-01T12:00:00Z',sample_size:100,dimensions:{main_skill:[{key:'Arc',count:20}]}};
test('meta comparison uses changed denominators, missing categories stay unknown',()=>{
 const current_data={...snapshot_data,snapshot_at:'2026-12-02T12:00:00Z',sample_size:200,dimensions:{main_skill:[{key:'Arc',count:60},{key:'Other',count:10}]}};
 const result_data=compare_meta_snapshots(current_data,snapshot_data);
 assert.equal(result_data.main_skill[0].change_pp,10);assert.equal(result_data.main_skill[1].change_pp,null);
 for(const field_name of ['league','mode','source_url','population_scope','skill_counting'])assert.equal(compare_meta_snapshots(current_data,{...snapshot_data,[field_name]:field_name==='source_url'?'https://poe.ninja/other':'different'}).main_skill[0].change_pp,null);
});
test('invalid count, duplicate categories, future dates and unsafe sources are rejected',()=>{
 for(const patch_data of [{sample_size:0},{source_url:'javascript:alert(1)'},{snapshot_at:'2999-01-01T00:00:00Z'},{dimensions:{main_skill:[{key:'Arc',count:101}]}},{dimensions:{main_skill:[{key:'Arc',count:10},{key:'Arc',count:10}]}}])assert.throws(()=>validate_meta_snapshot({...snapshot_data,...patch_data}));
 assert.doesNotThrow(()=>validate_meta_snapshot({...snapshot_data,dimensions:{active_skill:[{key:'Arc',count:90},{key:'Other',count:90}]}}));
 assert.throws(()=>validate_meta_snapshot({...snapshot_data,dimensions:{main_skill:[{key:'Arc',count:90},{key:'Other',count:90}]}}));
});
