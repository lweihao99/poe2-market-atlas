import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const app_source=readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
const dashboard_api=runInNewContext(app_source.replace(/^import .*;\s*/gm,'').replace(/^init\(\);/m,'').replace(/^init_build_catalog.*$/m,'').replace(/^init_auto_pob.*$/m,'').replace(/^init_brain_tools.*$/m,'').replace(/^init_season_meta.*$/m,'').replace(/^init_economy_filter.*$/m,'').replace(/^init_workbench.*$/m,'').replace(/^init_report_controls.*$/m,'')+'\n({dashboard_statistics,dashboard_leaders});',{URL,Intl});
test('dashboard movers keep quote types separate and exclude thin or missing quotes',()=>{
 const rows=[{name:'Thin',type:'UniqueWeapons',price:2,activity:1,change:999},{name:'Gear',type:'UniqueWeapons',price:2,activity:10,change:20},{name:'Currency',type:'Currency',price:2,activity:100,change:30},{name:'Missing',type:'Currency',price:null,activity:200,change:1000},{name:'Down',type:'Essences',price:1,activity:100,change:-40}];
 assert.equal(dashboard_api.dashboard_leaders(rows,true,true)[0].name,'Gear');
 assert.equal(dashboard_api.dashboard_leaders(rows,false,true)[0].name,'Currency');
 assert.equal(dashboard_api.dashboard_leaders(rows,false,false)[0].name,'Down');
 assert.equal(dashboard_api.dashboard_statistics(rows).trend_count,4);
});
