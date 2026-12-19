import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const app_source = readFileSync(new URL('./public/app.js',import.meta.url),'utf8');
const image_api = runInNewContext(app_source.replace(/^import .*;\s*/gm,'').replace(/^init\(\);/m, '').replace(/^init_build_catalog.*$/m,'').replace(/^init_auto_pob.*$/m,'').replace(/^init_brain_tools.*$/m,'').replace(/^init_season_meta.*$/m,'').replace(/^init_economy_filter.*$/m,'').replace(/^init_workbench.*$/m,'').replace(/^init_report_controls.*$/m,'')+'\n({art,normalize,gem_query,market_key,estimated_points,history_key,cloud_identity});',{URL,Intl});

test('relative market images resolve to the official image CDN',()=>{
  const image_path = '/gen/image/test/item.png';
  const market_result = {data:{items:[{id:'divine',name:'Divine Orb',image:image_path}],lines:[{id:'divine',primaryValue:1}]}};
  assert.equal(image_api.normalize('Currency',market_result).rows[0].icon,'https://web.poecdn.com'+image_path);
  assert.equal(image_api.art('https://web.poecdn.com'+image_path),'https://web.poecdn.com'+image_path);
  assert.equal(image_api.art('https://example.com'+image_path),'');
  assert.equal(image_api.art('javascript:alert(1)'),'');
});

test('lineage gem market accepts the item CDN and uses the category exchange rate',()=>{
 const image='https://assets.poe.ninja/poe2/items/supportskillgem/lineageahnchisel.webp';
 const row=image_api.normalize('LineageSupportGems',{data:{core:{primary:'divine',rates:{exalted:150}},items:[{id:'ahn',name:"Ahn's Citadel",image}],lines:[{id:'ahn',primaryValue:0.4}]}}).rows[0];
 assert.equal(row.icon,image);
 assert.equal(row.exalted_price,60);
 assert.equal(image_api.art(image.replace('/poe2/items/','/other/')),'');
 assert.equal(image_api.market_key(image_api.gem_query('血脉宝石 Ahns Citadel')),image_api.market_key(row.name));
 assert.equal(image_api.gem_query('传承辅助宝石'),'');
 assert.equal(image_api.gem_query('Bloodline'),'');
});

test('estimates preserve gaps and reject mismatched or self-quoted trends',()=>{
 const row={price:15,samples:[0,null,50],change:50};
 assert.deepEqual(Array.from(image_api.estimated_points(row),point=>[point.time,point.value]),[[0,10],[2,15]]);
 for(const patch of [{change:20},{primary_quote:true},{price:null},{samples:[0,-100],change:-100}])assert.equal(image_api.estimated_points({...row,...patch}).length,0);
});
test('price history keeps bases, variants, corruption and units separate',()=>{
 const row={id:'a',base:'B',variant:'C',unit:'D',corrupted:false};
 for(const field of Object.keys(row))assert.notEqual(image_api.history_key(row),image_api.history_key({...row,[field]:'other'}));
});

test('cloud identity uses source currency codes, independent of display locale',()=>{
 assert.equal(image_api.cloud_identity({id:'divine',unit:'神圣石'}),'["divine","","",null,"divine"]');
});
