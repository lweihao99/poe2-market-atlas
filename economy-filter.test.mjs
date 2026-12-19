import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {craft_plan,craft_names,safe_filter_name,drop_plan,audit_samples,render_drops,filter_categories,premium_audio,generate_economy_filter,validate_filter_settings,merge_filter_base} from './public/economy-filter.js';
const clock_value=Date.parse('2026-12-05T10:00:00Z');
function snapshots_for(now_value=clock_value){return Object.fromEntries(filter_categories.map(category_name=>[category_name,{league:'Test',fetchedAt:new Date(now_value).toISOString(),data:{core:{primary:'divine',rates:{exalted:400},items:[{id:'divine',name:'Divine Orb'}]},items:[{id:'sample',name:'Test Orb'}],lines:category_name.startsWith('Unique')?[{baseType:'Utility Belt',primaryValue:2,listingCount:20},{baseType:'Utility Belt',primaryValue:0.01,listingCount:40}]:[{id:'sample',primaryValue:0.1,volumePrimaryValue:10}]}}]));}
test('economy filter normalizes currency, protects unique bases and never hides unknown items',()=>{
 const result_data=generate_economy_filter({league:'Test'},snapshots_for(),null,clock_value);
 assert.equal(result_data.rows.find(row_data=>row_data.base_name==='Utility Belt').price_exalted,800);
 assert.equal(result_data.rows.find(row_data=>row_data.base_name==='Test Orb').price_exalted,40);
 assert.match(result_data.filter_text,/Rarity Unique\n    BaseType == "Utility Belt"/);
 assert.equal(result_data.rows.filter(row_data=>row_data.base_name==='Utility Belt').length,1);
 assert.doesNotMatch(result_data.filter_text,/^Hide|Continue|CustomAlertSound/m);
 assert.ok(result_data.filter_text.endsWith('Show\n'));
 assert.ok(result_data.rows.some(row_data=>row_data.base_name==='Divine Orb'));
});
test('missing categories, stale quotes, wrong seasons and bad currency conversions reject generation',()=>{
 for(const mutation of [snapshot_data=>delete snapshot_data.Currency,snapshot_data=>snapshot_data.Runes.league='Other',snapshot_data=>snapshot_data.Ritual.fetchedAt='2020-01-01',snapshot_data=>delete snapshot_data.UniqueWeapons.data.core.rates.exalted]){const source_data=snapshots_for();mutation(source_data);assert.throws(()=>generate_economy_filter({league:'Test'},source_data,null,clock_value));}
 assert.throws(()=>validate_filter_settings({league:'Test',thresholds:[1,10,100]}));
 assert.throws(()=>validate_filter_settings({league:'Test',protected_bases:['x"\nHide']}));
});
test('downgrades need two hourly observations and 20 percent buffer; uncertain and absent quotes stay protected',()=>{
 const first_data=generate_economy_filter({league:'Test'},snapshots_for(),null,clock_value);
 const low_sources=snapshots_for(clock_value+3600000);
 for(const source_data of Object.values(low_sources))for(const row_data of source_data.data.lines)row_data.primaryValue=0.001;
 const second_data=generate_economy_filter({league:'Test'},low_sources,first_data,clock_value+3600000);
 assert.equal(second_data.rows.find(row_data=>row_data.base_name==='Test Orb').tier,1);
 assert.equal(second_data.rows.find(row_data=>row_data.base_name==='Test Orb').pending_downgrade,true);
 const third_data=generate_economy_filter({league:'Test'},low_sources,second_data,clock_value+7200000);
 assert.equal(third_data.rows.find(row_data=>row_data.base_name==='Test Orb').tier,3);
 assert.equal(generate_economy_filter({league:'Test'},low_sources,second_data,clock_value+3601000).rows.find(row_data=>row_data.base_name==='Test Orb').tier,1);
 for(const source_data of Object.values(low_sources))for(const row_data of source_data.data.lines){row_data.volumePrimaryValue=0;row_data.listingCount=0;}
 assert.equal(generate_economy_filter({league:'Test'},low_sources,second_data,clock_value+7200000).rows.find(row_data=>row_data.base_name==='Test Orb').tier,1);
 const other_data=generate_economy_filter({league:'Test'},low_sources,{...first_data,league:'Other'},clock_value+7200000);
 assert.equal(other_data.rows.find(row_data=>row_data.base_name==='Test Orb').tier,3);
});
test('base filter is appended intact without a preceding unconditional Show',()=>{
 const artifact_data=generate_economy_filter({league:'Test',protected_bases:['Attuned Wand']},snapshots_for(),null,clock_value);
 const base_text='Show\n    BaseType == "Exalted Orb"\nHide\n    Rarity Normal\n';
 const merged_text=merge_filter_base(artifact_data.overlay_text,base_text);
 assert.ok(merged_text.endsWith(base_text));
 assert.ok(merged_text.indexOf('Attuned Wand')<merged_text.indexOf('Utility Belt'));
 assert.throws(()=>merge_filter_base('',artifact_data.filter_text));
 assert.ok(merge_filter_base(artifact_data.overlay_text,'Show # FilterBlade rule\n    Rarity Unique\n').includes('Show # FilterBlade rule'));
});
function service_context(){
 const records=new Map();let calls=0;let fail_market=false;
 const record_key=(owner_id,kind_name,record_id)=>JSON.stringify([owner_id,kind_name,record_id]);
 const env={DB:{prepare(statement_text){return {bind(...args){return {
  async first(){return records.get(record_key(...args))||null;},
  async all(){return {results:[...records.values()].filter(row_data=>row_data.kind===args[0])};},
  async run(){if(statement_text.startsWith('UPDATE')){const [next_value,owner_id,kind_name,record_id,expected_value]=args;const old_row=records.get(record_key(owner_id,kind_name,record_id));if(!old_row||old_row.value!==expected_value)return {meta:{changes:0}};old_row.value=next_value;return {meta:{changes:1}};}throw new Error('unexpected query');}
 };}};}}};
 const sandbox={Date,URL,URLSearchParams,JSON,Promise,craft_names,safe_filter_name,drop_plan,audit_samples,render_drops,filter_categories,premium_audio,generate_economy_filter,validate_filter_settings,upstream:'https://poe.ninja/poe2/api/economy/',json:(data,status=200)=>Response.json(data,{status}),read_job_body:request_data=>request_data.json(),runner_authorized:async request_data=>request_data.headers.get('x-pob-runner-key')==='test-secret',
  async put_queue_record(env_data,owner_id,kind_name,record_id,value_data){records.set(record_key(owner_id,kind_name,record_id),{owner:owner_id,kind:kind_name,id:record_id,value:JSON.stringify(value_data)});},
  async fetchMarket(source_url){calls++;if(fail_market)throw new Error('source unavailable');if(source_url.pathname.endsWith('/leagues'))return Response.json({data:[{id:'Test'}]});return Response.json(snapshots_for(Date.now())[source_url.searchParams.get('type')]);}
 };
 vm.createContext(sandbox);vm.runInContext(readFileSync('economy-filter-service.js','utf8'),sandbox);
 return {sandbox,env,records,record_key,get_calls:()=>calls,fail:()=>{fail_market=true;}};
}
test('hourly service persists artifacts, prevents concurrent generation, preserves last good result on failure',async()=>{
 const service_data=service_context();const {sandbox,env,records,record_key}=service_data;
 const profile_data={league:'Test',enabled:true,thresholds:[100,10,1],protected_bases:[],next_attempt_at:0};
 await sandbox.put_queue_record(env,'alice','filter_profile','Test',profile_data);
 const profile_row={...records.get(record_key('alice','filter_profile','Test'))};
 await Promise.all([sandbox.refresh_economy_filter(env,{},'alice',profile_row),sandbox.refresh_economy_filter(env,{},'alice',profile_row)]);
 assert.equal(service_data.get_calls(),filter_categories.length);
 const saved_text=records.get(record_key('alice','filter_artifact','Test')).value;
 await sandbox.tick_economy_filters(env,{});assert.equal(service_data.get_calls(),filter_categories.length);
 service_data.fail();await sandbox.put_queue_record(env,'alice','filter_profile','Test',profile_data);
 await sandbox.tick_economy_filters(env,{});
 assert.equal(records.get(record_key('alice','filter_artifact','Test')).value,saved_text);
 assert.match(JSON.parse(records.get(record_key('alice','filter_profile','Test')).value).error,/source unavailable/);
 const request_data=new Request('https://test.invalid/api/economy-filter?league=Test',{headers:{'oai-authenticated-user-id':'bob'}});
 const response_data=await sandbox.economy_filter_api(request_data,env,{},new URL(request_data.url));
 assert.equal((await response_data.json()).artifact,null);
 assert.equal((await sandbox.economy_filter_api(new Request(request_data.url),env,{},new URL(request_data.url))).status,401);
});
test('local filter download needs runner credentials and one explicitly enabled league',async()=>{
 const {sandbox,env}=service_context();
 const download_request=(secret_value='')=>new Request('https://test.invalid/api/pob/runner/filter-download',{method:'POST',headers:{'x-pob-runner-key':secret_value},body:JSON.stringify({league:'Test'})});
 assert.equal((await sandbox.runner_filter_download(download_request(),env)).status,401);
 assert.equal((await sandbox.runner_filter_download(download_request('test-secret'),env)).status,409);
 await sandbox.put_queue_record(env,'alice','filter_profile','Test',{enabled:true,league:'Test'});
 await sandbox.put_queue_record(env,'alice','filter_artifact','Test',{league:'Test',overlay_text:'public filter',validation:'structural_only'});
 const result_data=await sandbox.runner_filter_download(download_request('test-secret'),env);
 assert.equal(result_data.status,200);assert.equal((await result_data.json()).overlay_text,'public filter');
 await sandbox.put_queue_record(env,'bob','filter_profile','Test',{enabled:true,league:'Test'});
 assert.equal((await sandbox.runner_filter_download(download_request('test-secret'),env)).status,409);
});
test('season rollover tolerates missing optional categories but requires currency',()=>{
 const source_data=snapshots_for();
 source_data.UniqueWeapons.data.lines=[];
 const result=generate_economy_filter({league:'Test'},source_data,null,clock_value,true);
 assert.deepEqual(result.missing_categories,['UniqueWeapons']);
 source_data.Currency.data.lines=[];
 assert.throws(()=>generate_economy_filter({league:'Test'},source_data,null,clock_value,true));
});
test('filter delivery removes entire unverified rules from cached and downloadable overlays',()=>{
 const {sandbox}=service_context();
 const overlay_text='# Atlas PoE2 economy highlights v1\nShow\n    Rarity Unique\n    BaseType == "Unknown Base"\n    SetFontSize 45\n\nShow\n    BaseType == "Divine Orb"\n    SetFontSize 42\n';
 const cleaned=sandbox.compatible_filter({overlay_text,rows:[],skipped_count:0});
 assert.equal(cleaned.skipped_count,1);
 assert.doesNotMatch(cleaned.filter_text,/Unknown Base|Rarity Unique|SetFontSize 45/);
 assert.match(cleaned.overlay_text,/Divine Orb/);
});

test('premium uses current top tier and excludes missing prices',()=>{
 const rows=[{base_name:'Top',price_exalted:55,tier:0},{base_name:'Held',price_exalted:54,tier:0},{base_name:'Old',price_exalted:95,tier:0,missing_quote:true}];
 assert.deepEqual(premium_audio(rows,55),{builtin:6,volume:300,threshold:55,items:['Top']});
});
test('season prices and exchange rates drive thresholds while manual limits persist',()=>{
 const data=snapshots_for();
 const currency=data.Currency.data;
 for(let i=1;i<=50;i++){
  currency.items.push({id:String(i),name:'Market Orb '+i});
  currency.lines.push({id:String(i),primaryValue:i/100,volumePrimaryValue:10});
 }
 const generate=(settings={})=>generate_economy_filter({league:'Test',...settings},data,null,clock_value);
 const first=generate();
 assert.equal(first.threshold_source,'market');
 for(const line of currency.lines)line.primaryValue/=5;
 assert.notDeepEqual(generate().thresholds,first.thresholds);
 currency.core.rates.exalted=200;
 assert.ok(generate().thresholds[0]<first.thresholds[0]);
 assert.deepEqual(generate({auto_thresholds:false,thresholds:[99,9,1]}).thresholds,[99,9,1]);
});

test('high-value alerts separate thin and mixed bases from reliable drops',()=>{
 const snapshots=snapshots_for();
 snapshots.UniqueWeapons.data.lines=[
  {baseType:'Wide Belt',listingCount:1,primaryValue:300},
  {baseType:'Wide Belt',listingCount:20,primaryValue:0.01},
  {baseType:'Heavy Belt',listingCount:1,primaryValue:20}];
 snapshots.LineageSupportGems.data.items=[{id:'sample',name:'Bloodline'}];
 snapshots.UncutGems.data.items=[{id:'sample',name:'Uncut Skill Gem (Level 20)'}];
 snapshots.PrecursorTablets.data.lines=[{baseType:'Ritual Tablet',variant:'Rare',listingCount:50,primaryValue:1}];
 for(const kind of ['LineageSupportGems','UncutGems'])snapshots[kind].data.lines=[{id:'sample',primaryValue:1,volumePrimaryValue:80}];
 const art=generate_economy_filter({league:'Test',auto_thresholds:false},snapshots,null,clock_value);
 const top=premium_audio(art.rows,100).items;
 assert.ok(top.includes('Bloodline'));
 for(const name of ['Wide Belt','Heavy Belt']){
  assert.ok(!top.includes(name));
  assert.equal(art.rows.find(row=>row.base_name===name).alert_tier,1);
 }
 assert.ok(art.overlay_text.includes('GemLevel 20\n    BaseType == "Uncut Skill Gem"'));
 assert.ok(art.overlay_text.includes('Rarity Rare\n    BaseType == "Ritual Tablet"'));
});

test('stack boundaries follow level and price, with one first-match rule per band',async()=>{
 const {drop_plan,render_drops}=await import('./public/economy-filter.js');
 const art={policy_version:3,thresholds:[100,10,1],divine_price:200,overlay_text:'# test',rows:[
 {base_name:'Chaos Orb',category:'Currency',price_exalted:6,tier:2},
 {base_name:'Wide Belt',category:'UniqueAccessories',unique_mode:true,price_exalted:10000,tier:0,ambiguous:true},
 {base_name:'Uncut Skill Gem',category:'UncutGems',gem_level:20,price_exalted:200,tier:0}
 ]};
 const plan=drop_plan(art);
 const choose=(qty,level)=>plan.find(r=>r.name==='Chaos Orb'&&r.sizes[level-1]&&r.sizes[level-1]<=qty)?.rank;
 assert.equal(choose(1,5),undefined);
 assert.equal(choose(1,1),4);
 assert.equal(choose(2,5),3);
 assert.equal(choose(16,5),3);
 assert.equal(choose(17,5),2);
 assert.equal(choose(167,5),1);
 assert.equal(choose(1,6),undefined);
 assert.equal(choose(6,6),3);
 assert.equal(plan.find(rule=>rule.name==='Chaos Orb'&&rule.sizes[5]===2).sound_id,null);
 assert.equal(choose(7,6),3);
 assert.deepEqual(plan.filter(r=>r.name==='Wide Belt').map(r=>r.rank),[3]);
 assert.equal(plan.filter(r=>r.name==='Uncut Skill Gem').length,1);
 assert.ok(render_drops(art,5).indexOf('StackSize >= 17\n')<render_drops(art,5).indexOf('StackSize >= 2\n'));
});

test('greatsword survives all levels but broad unpriced highlights stop at L3',()=>{
 const art={league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],overlay_text:'# test'};
 for(let level=1;level<=6;level++){
  const text=render_drops(art,level);
  assert.match(text,/Show\n    Rarity Normal\n    BaseType == "Greatsword"/);
  assert.equal(text.includes('BaseType == "Ancestral Sword"'),level<=3);
  assert.equal(text.match(/# Craft base/g).length,level<=3?71:1);
  assert.doesNotMatch(text,/PlayAlertSound|MinimapIcon|PlayEffect/);
 }
});
test('public base prices stay within league, sample, age and exact item-level bounds',async()=>{
 const {sandbox}=service_context();
 const art={league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],overlay_text:'# test'};
 const day='2026-12-05';
 const band={listings:10,p25Ex:12,medianEx:25};
 const item={nameEn:'Greatsword',baseKind:'normal',latestDay:day,bands:{'75-79':band,80:{...band,listings:9},81:{...band,p25Ex:500},82:{...band,p25Ex:150,medianEx:180}}};
 const book={league:'Test',asOfDay:day,windowDays:14,items:[item,{...item,baseKind:'exceptional_normal'},{...item,latestDay:'2026-11-30'}]};
 const stream=JSON.stringify({initial:book});
 const html=[stream.slice(0,20),stream.slice(20)].map(piece=>'<script>self.__next_f.push('+JSON.stringify([1,piece])+')</script>').join('');
 sandbox.AbortSignal=AbortSignal;
 sandbox.fetch=async()=>new Response(html);
 const base_book=await sandbox.way_prices(art,null,clock_value);
 assert.equal(base_book.league,'Test');
 assert.equal(base_book.rows.length,2);
 const strict={...art,thresholds:[1000,200,1]};
 const full_book=await sandbox.way_prices(strict,null,clock_value);
 assert.equal(full_book.rows.length,2);
 assert.equal(art.craft_samples,2);
 const text=render_drops(art,6);
 assert.match(text,/ItemLevel >= 82\n    ItemLevel <= 82\n    BaseType == "Greatsword"[^#]+PlayEffect Orange/);
 assert.match(text,/ItemLevel >= 75\n    ItemLevel <= 79\n    BaseType == "Greatsword"[^#]+SetFontSize 38/);
 assert.equal(text.match(/PlayAlertSound/g).length,1);
 assert.ok(text.indexOf('ItemLevel >= 82\n    ItemLevel <= 82')<text.indexOf('Rarity Normal\n    BaseType == "Greatsword"'));
 const other={...art,league:'Other'};
 await sandbox.way_prices(other,art,clock_value);
 assert.equal(other.craft_quotes.length,0);
 sandbox.fetch=async()=>new Response('no data');
 const cached={...art};
 await sandbox.way_prices(cached,art,clock_value+3600000);
 assert.ok(cached.craft_quotes[0].retained);
 await sandbox.way_prices(cached,art,clock_value+86400001);
 assert.equal(cached.craft_quotes.length,0);
 assert.throws(()=>sandbox.way_book(html,'Test',clock_value+86400000*3));
});

test('jewel book separates identification states and rejects invalid quartiles and stale leagues',()=>{
 const {sandbox}=service_context()
 const day='2026-12-17',now=Date.parse(day)
 const row={nameEn:'Prism of Belief',cls:'jewels',baseKey:'Diamond',variant:'unidentified',latestDay:day,listings:11,p25Ex:30,medianEx:60,p75Ex:90}
 const stream=JSON.stringify({initial:{league:'Test',asOfDay:day,windowDays:7,items:[row,{...row,variant:'standard'},{...row,medianEx:91},{...row,latestDay:'2026-12-10'}]}})
 const html='<script>self.__next_f.push('+JSON.stringify([1,stream])+')</script>'
 const parse=(league,time)=>sandbox.jewel_prices_from_page(html,league,'unidentified',time)
 const data=parse('Test',now)
 assert.equal(data.rows.length,1)
 assert.equal(data.rows[0].median,60)
 assert.throws(()=>parse('Other',now))
 assert.throws(()=>parse('Test',now+172800000))
})

test('patch 1.0.1 migrates renamed currencies while keeping Crimson Iron',()=>{
 const s=validate_filter_settings({league:'Test',protected_bases:['Crimson Copper','Crimson Leather','Crimson Silver','Crimson Iron']})
 assert.deepEqual(s.protected_bases,['Sanguar Resin','Sanguar Thread','Sanguar Oil','Crimson Iron'])
 for(const base of ['Starter','Level_1','Level_2','Level_3','Level_4','Level_5','Value_Base']){
  const text=readFileSync('public/Atlas_'+base+'.filter','utf8')
  assert.doesNotMatch(text,/Crimson (Copper|Leather|Silver)/)
  for(const name of s.protected_bases)assert.ok(text.includes('"'+name+'"'))
 }
})

test('old and renamed market entries produce only one compatible item rule',()=>{
 const snapshots=snapshots_for()
 const data=snapshots.Forgemarks.data
 data.items=[{id:'old',name:'Crimson Silver'},{id:'new',name:'Sanguar Oil'}]
 data.lines=data.items.map(({id})=>({id,primaryValue:2,volumePrimaryValue:20}))
 const result=generate_economy_filter({league:'Test'},snapshots,null,clock_value)
 assert.equal(result.rows.filter(row=>row.base_name==='Sanguar Oil').length,1)
 assert.doesNotMatch(result.overlay_text,/Crimson Silver/)
})

test('category shapes preserve stack colours and soften only low materials',()=>{
 const rows=['Currency','Essences','Fragments','UncutGems'].map(category=>({category,base_name:category,price_exalted:2,tier:2}))
 const text=render_drops({policy_version:3,thresholds:[100,10,1],overlay_text:'# test',rows},1)
 for(const shape of ['Star','Circle','Hexagon','Triangle'])assert.ok(text.includes('1 Cyan '+shape))
 assert.ok(text.includes('PlayAlertSound 1 55'))
 assert.ok(text.includes('PlayAlertSound 1 80'))
})

test('white base price bands stay in sync between desktop and browser without bleeding across levels',()=>{
 const art={league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],overlay_text:'# test',
  craft_notes:[{name:'Amber Amulet',level:80,chaos:2}],
  craft_quotes:[15,20,30,50,60,100].map((price,i)=>({name:'Gold Ring',level:77+i,upper:77+i,price}))};
 const wire=render_drops(art,1,[],true);
 for(let level=1;level<=6;level++){
  const output=render_drops(art,level)
  const expected=wire.split('\n\n').filter(block=>block.startsWith('# Quantities ')&&block.split('\n')[0].slice(13).split(',')[level-1]==='1').map(block=>block.slice(block.indexOf('Show\n')));
  assert.deepEqual(expected.map(block=>block.trim()),output.split('# Craft base\n').slice(1).map(block=>block.trim()));
  assert.equal(output.match(/"Gold Ring"/g).length,[6,6,6,5,4,2][level-1]);
  assert.match(output,/"Amber Amulet"/);
  assert.equal(output.match(/PlayEffect Orange/g).length,1);
 }
});
test('strict base templates retain special protections and magic items but remove broad white gear',async()=>{
 const fs=await import('node:fs');
 for(const level of [4,5,6]){
  const body=fs.readFileSync(level===6?'public/Atlas_Value_Base.filter':'public/Atlas_Level_'+level+'.filter','utf8');
  assert.match(body,/Quality >= 21/);
  assert.match(body,/Sockets >= 3/);
  assert.match(body,/Hide # \$type->hidelayer \$tier->normalmagicendgame/);
  for(const block of body.split(/\n\n/)){
   if(block.includes('$type->endgame->normalcraft->any')&&block.includes('\nShow '))assert.match(block,/\n\tRarity Magic\n/);
   if(block.includes('$type->endgame->normalcraft->economy')&&block.startsWith('Show'))assert.doesNotMatch(block,/PlayAlertSound|PlayEffect|MinimapIcon/);
  }
 }
});

test('material tones use current thresholds, protect strict stacks and cannot fall through to loud base alerts',async()=>{
 const {drop_plan,drop_limits}=await import('./public/economy-filter.js');
 const rows=[['Reaver Catalyst',56,1],["Xoph's Catalyst",21,1],['Adaptive Catalyst',3,2],['Neural Catalyst',8,2],['Tiny Catalyst',0.3,3]]
  .map(([base_name,price_exalted,tier])=>({category:'Breach',base_name,price_exalted,tier}));
 const artifact={policy_version:3,thresholds:[132,13.2,1.31],divine_price:263,rows,overlay_text:'# test'};
 const plan=drop_plan(artifact);
 const choose=(name,qty,level=5)=>plan.find(rule=>rule.name===name+' Catalyst'&&rule.sizes[level-1]&&rule.sizes[level-1]<=qty);
 assert.equal(choose('Reaver',1).sound_id,4);
 assert.equal(choose('Reaver',3).sound_id,5);
 assert.equal(choose("Xoph's",1).sound_id,2);
 assert.equal(choose("Xoph's",2).sound_id,4);
 assert.equal(choose("Xoph's",1,6).sound_id,null);
 assert.equal(choose('Neural',1).style,'watch');
 assert.equal(choose('Adaptive',1,1).sound_id,1);
 assert.equal(choose('Adaptive',1).style,'quiet');
 assert.equal(choose('Adaptive',5).sound_id,2);
 assert.equal(choose('Adaptive',14).sound_id,4);
 assert.equal(choose('Tiny',44).sound_id,2);
 assert.equal(drop_limits({...artifact,thresholds:[400,25,1]}).material_focus,100);
 for(let level=1;level<=6;level++){
  for(const row of rows){
   const counts=plan.filter(rule=>rule.name===row.base_name).map(rule=>rule.sizes[level-1]).filter(Boolean);
   assert.equal(counts.at(-1),1);
   assert.ok(counts.every((size,index)=>index===0||size<counts[index-1]));
  }
  for(const block of render_drops(artifact,level).split('\n\n').filter(block=>block.includes(' Catalyst"'))){
   assert.equal(block.match(/DisableDropSound True/g)?.length,1);
   assert.ok((block.match(/PlayAlertSound/g)||[]).length<=1);
  }
 }
 assert.doesNotMatch(render_drops(artifact,1,[],true),/StackSize >= 1\n/);
});
test('thin quotes cannot trigger material stack promotion and L6 rune hides are retained',async()=>{
 const {drop_plan}=await import('./public/economy-filter.js');
 const artifact={thresholds:[100,10,1],rows:[
  {base_name:'Thin Catalyst',category:'Breach',price_exalted:60,uncertain:true,tier:1},
  {base_name:'Missing Catalyst',category:'Breach',price_exalted:65,missing_quote:true,tier:1},
  {base_name:'Cold Rune',category:'Runes',price_exalted:2,tier:2},
  {base_name:'Essence of Test',category:'Essences',price_exalted:2,tier:2}
 ]};
 const plan=drop_plan(artifact);
 for(const entry of plan.filter(rule=>rule.name.endsWith(' Catalyst'))){
  assert.equal(entry.sound_id,2);
  assert.equal(entry.loudness,95);
  assert.deepEqual(entry.sizes,[1,1,1,1,1,1]);
 }
 assert.deepEqual(plan.find(rule=>rule.name==='Cold Rune'&&rule.style==='quiet').sizes,[0,0,1,1,1,0]);
 assert.deepEqual(plan.find(rule=>rule.name==='Essence of Test'&&rule.style==='quiet').sizes,[0,0,1,1,1,1]);
});

test('lineage gems receive one non-stackable rule per level including accented names',async()=>{
 const {drop_plan}=await import('./public/economy-filter.js');
 const snapshots=snapshots_for();
 const quotes=[["Oisi\u0301n's Oath",.01],["Tacati's Ire",.1],["Styrn's Mountain",5],["Zarokh's Revolt",15],
  ["Ahn's Citadel",40],["Greatwolf's Bane",100],["Mórrigan's Insight",400],["Tul's Stillness",2000],["Silas' Hunger",20000]];
 snapshots.LineageSupportGems.data.items=quotes.map(([name],index)=>({id:String(index),name}));
 snapshots.LineageSupportGems.data.lines=quotes.map(([,price],index)=>({id:String(index),primaryValue:price/400,volumePrimaryValue:30}));
 const art=generate_economy_filter({league:'Test',thresholds:[100,10,1],auto_thresholds:false},snapshots,null,clock_value);
 const rows=art.rows.filter(row=>row.category==='LineageSupportGems');
 assert.equal(rows.length,quotes.length);
 assert.ok(rows.some(row=>row.base_name==="Oisín's Oath"));
 const plan=drop_plan({...art,rows});
 const expected=[null,null,null,2,4,5,6,10,9];
 for(const [index,[name]] of quotes.entries()){
  const rules=plan.filter(rule=>rule.name===name.normalize('NFC'));
  for(let level=0;level<6;level++){
   const active=rules.filter(rule=>rule.sizes[level]);
   assert.equal(active.length,1);
   const rule=active[0];
   assert.equal(rule.sizes[level],1);
   assert.equal(rule.shape,'Triangle');
   if(level===4)assert.equal(rule.sound_id,expected[index]);
   if(rule.sound_id)assert.match(rule.lines.join('\n'),/MinimapIcon \d \w+ Triangle/);
   else assert.doesNotMatch(rule.lines.join('\n'),/PlayAlertSound|MinimapIcon|PlayEffect/);
  }
 }
 const text=render_drops({...art,rows},5);
 assert.doesNotMatch(text,/StackSize|GemLevel|Continue/);
 assert.match(text,/PlayEffect Purple\n    MinimapIcon 0 Purple Triangle\n    PlayAlertSound 6 300\n    DisableDropSound True/);
 const purple=rows.find(row=>row.base_name==="Mórrigan's Insight");
 assert.equal(drop_plan({...art,rows:[purple],divine_price:410})[0].sound_id,5);
 for(const flag of ['uncertain','missing_quote']){
  const rule=drop_plan({...art,rows:[{...purple,[flag]:true}]})[0];
  assert.equal(rule.sound_id,2);
  assert.equal(rule.loudness,95);
 }
});

test('market bands follow stack totals, preserve strict hides and distinguish same-name variants',async()=>{
 const {drop_plan}=await import('./public/economy-filter.js');
 const rows=[
  {category:'Abyss',base_name:'Gnawed Rib',price_exalted:6,tier:2},
  {category:'Ritual',base_name:'Omen of the Liege',price_exalted:1,tier:2},
  {category:'Idols',base_name:'Carved Cunning',price_exalted:40,tier:1},
  {category:'Fragments',base_name:'Origin Core',price_exalted:220,tier:0},
  {category:'UniqueWeapons',base_name:'Runeforged Marching Mace',price_exalted:260,tier:0,unique_mode:true},
  ...[1,20].map(gem_level=>({category:'UncutGems',base_name:'Uncut Skill Gem',gem_level,price_exalted:gem_level===1?2:205,tier:gem_level===1?2:0})),
  {category:'PrecursorTablets',base_name:'Abyss Tablet',rarity:'Rare',price_exalted:50,tier:1},
  {category:'Ritual',base_name:'Omen of Light',price_exalted:400,tier:0,uncertain:true}
 ];
 const artifact={rows,thresholds:[100,10,1],divine_price:200,policy_version:3,overlay_text:'# test'};
 const plan=drop_plan(artifact);
 const select=(index,qty=1,level=5)=>plan.find(entry=>entry.row===rows[index]&&entry.sizes[level-1]&&entry.sizes[level-1]<=qty);
 assert.equal(select(0).style,'watch');
 assert.equal(select(0,1,6),undefined);
 assert.equal(select(0,6).sound_id,4);
 assert.equal(select(0,17).sound_id,5);
 assert.equal(select(0,34).sound_id,6);
 assert.equal(select(0,167).sound_id,10);
 assert.equal(select(1).style,'quiet');
 assert.equal(select(2).style,'focus');
 assert.equal(select(3).style,'divine');
 assert.ok(select(4).lines.includes('    MinimapIcon 0 Purple Diamond'));
 assert.equal(select(5).style,'quiet');
 assert.equal(select(5,1,6),undefined);
 assert.equal(select(6).style,'divine');
 assert.equal(select(7).style,'focus');
 assert.equal(select(8).loudness,95);
 for(const index of [2,4,5,6,7,8])assert.ok(plan.filter(rule=>rule.row===rows[index]).every(rule=>Math.max(...rule.sizes)<=1));
 const changed=drop_plan({...artifact,divine_price:300});
 assert.equal(changed.find(rule=>rule.row===rows[3]&&rule.sizes[4]===1).style,2);
 const legacy=render_drops({...artifact,legacy_bands:true},5);
 assert.doesNotMatch(legacy,/Purple/);
});

test('filter compatibility accepts checked bases but rejects market variant descriptions',()=>{
 const {sandbox}=service_context();
 const names=['Origin Core',"Sevira's First Signet",'Omen of Chaotic Quantity','Runeforged Marching Mace','Ancient Rune of Blades',"Zarokh's Reliquary Key: Against the Darkness",'Omen of Chaotic Effectiveness',"Zarokh's Reliquary Key: Unverified Variant",'Unknown new item'];
 const checked=sandbox.compatible_filter({rows:names.map(base_name=>({base_name,tier:0})),overlay_text:'# Atlas PoE2 test',skipped_count:0});
 assert.deepEqual([...checked.excluded_bases],names.slice(-2));
 assert.deepEqual(checked.rows.map(row=>row.base_name),names.slice(0,-2));
});

test('verified charm prices cover Normal and Magic without claiming prices in missing bands',async()=>{
 const {craft_plan}=await import('./public/economy-filter.js');
 const {sandbox}=service_context();
 const day='2026-12-05';
 const band=(price,listings=20)=>({listings,p25Ex:price,medianEx:price+3});
 const items=['Ruby','Silver','Staunching'].map((name,i)=>({nameEn:name+' Charm',baseKind:'normal',latestDay:day,bands:{
  '81':band([88,20,130][i],i===2?9:20),'82':band(230,1),...(i===1?{'83+':band(2)}:{})
 }}));
 const book={league:'Test',asOfDay:day,windowDays:14,items};
 sandbox.AbortSignal=AbortSignal;
 sandbox.fetch=async()=>new Response('<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify({initial:book})])+')</script>');
 const artifact={policy_version:3,league:'Test',thresholds:[134,13.4,1.34],divine_price:268,overlay_text:'# test',rows:[]};
 await sandbox.way_prices(artifact,null,clock_value);
 assert.equal(artifact.craft_quotes.length,3);
 for(let level=1;level<=6;level++){
  const plan=craft_plan(artifact,level);
  const ruby=plan.filter(rule=>rule.name==='Ruby Charm');
  assert.equal(ruby.length,4);
  assert.equal(ruby.find(rule=>rule.rarity==='Normal').price,88);
  assert.ok(ruby.filter(rule=>rule.rarity!=='Normal').every(rule=>rule.price===0&&rule.rank===4));
  assert.equal(plan.filter(rule=>rule.name==='Silver Charm').length,level===6?1:3);
  if(level===6)assert.ok(plan.some(rule=>rule.name==='Silver Charm'&&rule.level===81&&rule.rank===4&&rule.rarity==='Normal'));
  assert.ok(!plan.some(rule=>rule.name==='Staunching Charm'||rule.name==='Silver Charm'&&rule.level===83));
  const rendered=render_drops(artifact,level);
  assert.match(rendered,/Rarity Magic\n    Corrupted False\n    Mirrored False\n    Quality <= 20\n    ItemLevel >= 81\n    ItemLevel <= 81\n    BaseType == "Ruby Charm"/);
  assert.match(rendered,/Quality <= 17\n    ItemLevel >= 83\n    BaseType == "Ruby Charm"/);
 }
 assert.doesNotMatch(render_drops({...artifact,legacy_charms:true},1),/Ruby Charm/);
});

test('low legendary charms stop before fallback on every level, with distinct divine alerts for stacks and equipment',async()=>{
 const {drop_plan}=await import('./public/economy-filter.js');
 const rows=[
  {category:'UniqueCharms',base_name:'Topaz Charm',unique_mode:true,price_exalted:0.9,tier:3},
  {category:'UniqueCharms',base_name:'Ruby Charm',unique_mode:true,price_exalted:3,tier:2},
  {category:'Currency',base_name:'Test Orb',price_exalted:20,tier:1},
  {category:'UniqueCharms',base_name:'Golden Charm',unique_mode:true,price_exalted:10000,tier:0},
  {category:'UniqueCharms',base_name:'Silver Charm',unique_mode:true,price_exalted:1000,tier:0},
  {category:'UniqueCharms',base_name:'Stone Charm',unique_mode:true,price_exalted:200,tier:0},
  {category:'UniqueArmours',base_name:'Shared',unique_mode:true,price_exalted:2000,floor_price:159,tier:0}
 ];
 const art={policy_version:3,thresholds:[100,10,1],divine_price:200,overlay_text:'# test',rows};
 const rules=drop_plan(art);
 for(let index=0;index<6;index++){
  const sound=(id,qty=1)=>rules.find(rule=>rule.row===rows[id]&&rule.sizes[index]&&rule.sizes[index]<=qty)?.sound_id;
  assert.equal(sound(0),null);
  assert.equal(sound(1),index<=2?1:null);
  assert.deepEqual([9,10,49,50,499,500].map(qty=>sound(2,qty)),[5,6,6,10,10,9]);
  assert.deepEqual([3,4,5,6].map(id=>sound(id)),[9,10,6,2]);
  assert.ok(rules.filter(rule=>rule.row===rows[0]).every(rule=>rule.lines.includes('    Rarity Unique')));
 }
 const craft=render_drops({...art,craft_quotes:[{name:'Gold Ring',level:82,upper:82,price:200}]},5);
 assert.match(craft,/MinimapIcon 0 Purple Square\n    PlayAlertSound 6 300/);
 const manual=drop_plan({...art,thresholds:[600,150,20],rows:[{...rows[2],price_exalted:200,tier:1}]});
 assert.equal(manual.find(rule=>rule.sizes[5]===1).sound_id,6);
});

test('divine listings stay on their quoted side of one divine across mismatched category FX',async()=>{
 const {drop_plan}=await import('./public/economy-filter.js');
 const snapshots=snapshots_for();
 snapshots.UniqueCharms.data.core.rates.exalted=390;
 snapshots.UniqueCharms.data.lines=[{baseType:'Ruby Charm',listingCount:30,primaryValue:1},{baseType:'Silver Charm',listingCount:30,primaryValue:.999}];
 const artifact=generate_economy_filter({league:'Test'},snapshots,null,clock_value);
 const single=name=>drop_plan(artifact).find(rule=>rule.name===name&&rule.sizes[4]===1);
 assert.equal(single('Ruby Charm').sound_id,6);
 assert.equal(single('Silver Charm').sound_id,5);
});

test('six levels protect sampled bases and mid-price gems while keeping low hidden items hidden',async()=>{
 const {craft_plan,drop_plan}=await import('./public/economy-filter.js');
 const rows=[
  {category:'UniqueArmours',unique_mode:true,base_name:'Reefsteel Greaves',price_exalted:.9,tier:3},
  {category:'UniqueWeapons',unique_mode:true,base_name:'Acrid Wand',price_exalted:.9,tier:3},
  {category:'UncutGems',base_name:'Uncut Spirit Gem',gem_level:14,price_exalted:32,tier:1},
  {category:'PrecursorTablets',base_name:'Expedition Tablet',rarity:'Magic',price_exalted:.5,tier:3},
  {category:'Runes',base_name:"Farrul's Rune of the Hunt",price_exalted:2,tier:2},
  {category:'UniqueAccessories',unique_mode:true,base_name:'Ring',price_exalted:2300,floor_price:300,tier:0}
 ];
 const artifact={rows,thresholds:[100,10,1],divine_price:200,policy_version:3,overlay_text:'# test',
  craft_quotes:[{name:'Tribal Bow',level:82,upper:82,price:25,listings:11,band:'82'},
   {name:'Scimitar',level:80,upper:80,price:1200,listings:14,band:'80',retained:true}]};
 const plan=drop_plan(artifact);
 for(let i=0;i<6;i++){
  const first=index=>plan.find(rule=>rule.row===rows[index]&&rule.sizes[i]===1);
  assert.equal(first(0).sound_id,null);
  assert.ok(first(0).lines.includes('    Sockets 0'));
  assert.equal(!!first(1),i<4);
  assert.ok(first(2).lines.includes('    GemLevel 14'));
  assert.equal(first(3).sound_id,null);
  assert.ok(first(3).lines.includes('    Rarity Magic'));
  assert.equal(first(5).sound_id,6);
  const bases=craft_plan(artifact,i+1);
  assert.ok(bases.some(rule=>rule.name==='Tribal Bow'&&rule.level===82&&rule.upper===82));
  assert.equal(bases.find(rule=>rule.name==='Scimitar').rank,4);
 }
 assert.equal(plan.find(rule=>rule.row===rows[4]&&rule.sizes[5]===1).sound_id,null);
 assert.doesNotMatch(render_drops({...artifact,legacy_safety:true},1),/Sockets 0/);
});

test('cloud checks reuse the next verified hourly batch once, without waiting for a PC heartbeat',async()=>{
 const service=service_context();
 const {sandbox,env,records,record_key}=service;
 const settings={league:'Test',enabled:true,thresholds:[100,10,1],protected_bases:[],next_attempt_at:0};
 await sandbox.put_queue_record(env,'alice','filter_profile','Test',settings);
 const profile=()=>({...records.get(record_key('alice','filter_profile','Test'))});
 await sandbox.refresh_economy_filter(env,{},'alice',profile());
 const first=records.get(record_key('alice','filter_artifact','Test')).value;
 const snapshots=snapshots_for(Date.now());
 const batch={league:'Test',hour:42,snapshots};
 await sandbox.refresh_economy_filter(env,{},'alice',profile(),batch);
 const second=records.get(record_key('alice','filter_artifact','Test')).value;
 assert.notEqual(first,second);
 assert.equal(JSON.parse(second).cloud_audit.checks.length,6);
 assert.equal(JSON.parse(profile().value).last_market_hour,42);
 await sandbox.refresh_economy_filter(env,{},'alice',profile(),batch);
 assert.equal(records.get(record_key('alice','filter_artifact','Test')).value,second);
 assert.equal(service.get_calls(),filter_categories.length);
});
test('recheck a missing high-value band and a false premium alert across six masks',async()=>{
 const {audit_value_plan}=await import('./public/economy-filter.js');
 const rows=[{base_name:'Chaos Orb',category:'Currency',price_exalted:10,tier:1}];
 const artifact={rows,thresholds:[100,10,1],divine_price:200};
 const plan=drop_plan(artifact);
 plan.find(entry=>entry.sound_id===6).sizes[3]=0;
 const cheap=plan.find(entry=>entry.sizes[1]===1);
 cheap.sound_id=6;
 const report={};
 const corrected=audit_value_plan(artifact,plan,report);
 assert.ok(report.fixed>0);
 for(let index=0;index<6;index++){
  const sound=qty=>corrected.find(entry=>entry.sizes[index]&&entry.sizes[index]<=qty)?.sound_id;
  assert.notEqual(sound(1),6);
  assert.notEqual(sound(19),6);
  assert.equal(sound(20),6);
  assert.equal(sound(100),10);
 }
});

test('season comparison accepts exact names, keeps unpriced consensus quiet and never imports external actions',()=>{
 const {sandbox}=service_context();
 const baseline=Array.from({length:1100},(_,i)=>'Known '+i);
 const books=['0-SOFT','4-VERY-STRICT','6-UBER-PLUS-STRICT'].map((level,i)=>
  '# VERSION:  1.2.3a\n# TYPE: '+level+'\nHide\n BaseType == '+baseline.map(name=>'"'+name+'"').join(' ')+'\n'+
  'Show\n Class == "Stackable Currency"\n BaseType == "New Fragment" "New Currency" # "Comment"\n PlayAlertSound 6 300\n'+
  'Show\n Rarity Unique\n BaseType == "Unknown Coat"\n MinimapIcon 0 Red Star\n'+
  'Show\n BaseType "Fragment"\n PlayAlertSound 6 300\n'+
  'Show\n AreaLevel >= 80\n BaseType == "Conditional"\n PlayAlertSound 6 300\n'+
  'Show\n BaseType == "Broken" "Injected\n PlayAlertSound 6 300\n'+
  (i===0?'Show\n BaseType == "Only Soft"\n PlayAlertSound 6 300\n':''));
 const reference=sandbox.compare_references(books,new Set(baseline),clock_value);
 assert.equal(reference.names.length,1105);
 assert.throws(()=>sandbox.compare_references(books.slice(1),new Set(baseline),clock_value));
 assert.throws(()=>sandbox.compare_references([books[0].replace('1.2.3a','1.2.4'),...books.slice(1)],new Set(baseline),clock_value));
 const artifact={league:'Test',thresholds:[100,10,1],divine_price:200,overlay_text:'# Atlas PoE2 test\n',policy_version:3,skipped_count:0,
  rows:[{base_name:'New Fragment',category:'Fragments',price_exalted:200,tier:0},
   {base_name:'Undocumented',category:'Currency',price_exalted:201,tier:0},
   {base_name:'New Helmet',category:'UniqueArmours',unique_mode:true,price_exalted:230,tier:0,uncertain:true}]};
 artifact.discovery=sandbox.match_season_names(artifact,reference,['New Helmet']);
 const checked=sandbox.compatible_filter(artifact);
 assert.deepEqual([...checked.excluded_bases],['Undocumented']);
 assert.deepEqual([...checked.discovery.from_db],['New Helmet']);
 assert.deepEqual([...checked.discovery.added],['New Fragment']);
 assert.equal(audit_samples(checked).filter(row=>row[1]==='Reference').length,2);
 for(let level=1;level<=6;level++){
  const output=render_drops(checked,level);
  assert.match(output,/Rarity Unique\n    BaseType == "Unknown Coat"/);
  assert.doesNotMatch(output,/Conditional|Injected|Only Soft|Comment|Undocumented/);
  const quiet=output.split('\n\n').find(block=>block.includes('"New Currency"'));
  assert.ok(quiet);
  assert.doesNotMatch(quiet,/PlayAlertSound|MinimapIcon/);
  const thin=output.split('\n\n').find(block=>block.includes('"New Helmet"'));
  assert.doesNotMatch(thin,/PlayAlertSound 6 /);
 }
 assert.doesNotMatch(render_drops({...checked,league:'Next'}),/Unknown Coat|New Currency/);
});
test('newly verified normal bases follow exact level bands and keep tablets separate',()=>{
 const {sandbox}=service_context();
 const day='2026-12-05';
 const items=['New Bow','New Tablet','Unverified'].map((name,index)=>({
  nameEn:name,baseKind:'normal',cls:index===1?'tablets':'bows',latestDay:day,bands:{'82':{listings:15,p25Ex:220,medianEx:300}}}));
 const book={league:'Test',asOfDay:day,windowDays:14,items};
 const html='<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify({initial:book})])+')</script>';
 const {quotes}=sandbox.way_book(html,'Test',clock_value,new Set(['New Bow','New Tablet']));
 assert.deepEqual(Array.from(quotes,row=>row.name),['New Bow']);
 const artifact={league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],divine_price:200,overlay_text:'# test',
  craft_quotes:quotes,discovery:{league:'Test',bases:['New Bow'],watch:[]}};
 for(let level=1;level<=6;level++)assert.match(render_drops(artifact,level),/ItemLevel >= 82\n    ItemLevel <= 82\n    BaseType == "New Bow"[\s\S]*PlayAlertSound 6 300/);
});

test('desktop public names replace unavailable upstream only for the same season and expire in 24 hours',async()=>{
 const {sandbox,env,records,record_key}=service_context();
 const now=Date.now();
 const baseline=Array.from({length:1100},(_,i)=>'Known '+i);
 sandbox.assets={'Atlas_Level_1.filter':'Hide\n BaseType == '+baseline.map(name=>'"'+name+'"').join(' ')};
 const names=Object.fromEntries(baseline.map(name=>[name,'000']));
 const data={version:'1.2.3',checked:now,names:{...names,'Season Gift':'11-','Unique Gift':'022','Low Level':'000'}};
 await sandbox.put_queue_record(env,'alice','filter_profile','Test',{next_attempt_at:now+3600000});
 const row=records.get(record_key('alice','filter_profile','Test'));
 const busy={...row,value:JSON.stringify({lock_until:now+60000})};
 assert.equal(await sandbox.share_reference(env,busy,data),null);
 assert.equal(JSON.parse(row.value).next_attempt_at,now+3600000);
 assert.equal(await sandbox.share_reference(env,row,data),now);
 assert.equal(JSON.parse(row.value).next_attempt_at,0);
 const result=await sandbox.season_reference(env,'Test',now);
 assert.equal(result.source,'desktop');
 assert.deepEqual(JSON.parse(JSON.stringify(result.watch)),[['Season Gift',''],['Unique Gift','Unique']]);
 assert.equal((await sandbox.season_reference(env,'Other',now)).names.length,0);
 assert.equal((await sandbox.season_reference(env,'Test',now+86400000)).names.length,0);
 for(const invalid of [{checked:now+600000},{names:{...names,'Bad\nShow':'111'}},{names:{...names,'Bad mask':'333'}},{names:{...names,'Known 1':'0--'}}])
  assert.throws(()=>sandbox.desktop_reference({...data,...invalid},new Set(baseline),now));
});

test('unavailable base feed keeps the exact historical bands silent on all levels until fresh replacement',async()=>{
 const {sandbox}=service_context();
 const make_art=()=>({league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],divine_price:200,overlay_text:'# test'});
 const prior={...make_art(),craft_quotes:[{name:'Gold Ring',level:81,upper:81,band:'81',price:12,median:23,listings:11,at:new Date(clock_value).toISOString()}]};
 sandbox.AbortSignal=AbortSignal;
 sandbox.fetch=async()=>new Response('unavailable',{status:503});
 let previous=prior;
 for(const days of [.5,2,8]){
  const art=make_art();
  await sandbox.way_prices(art,previous,clock_value+days*86400000);
  assert.equal(art.base_health.primary,'HTTP 503');
  assert.equal(art.craft_guards.length,1);
  assert.equal(art.craft_quotes.length,days<1?1:0);
  for(let level=1;level<=6;level++){
   const rules=craft_plan(art,level).filter(row=>row.name==='Gold Ring'&&row.level===81);
   assert.equal(rules.length,1);
   assert.equal(rules[0].upper,81);
   assert.equal(rules[0].rank,4);
   assert.equal(rules[0].price,0);
   assert.match(render_drops(art,level),/ItemLevel >= 81\n    ItemLevel <= 81\n    BaseType == "Gold Ring"/);
  }
  previous=art;
 }
 const next={...make_art(),league:'Next'};
 await sandbox.way_prices(next,previous,clock_value);
 assert.equal(next.craft_guards.length,0);
 const day=new Date(clock_value).toISOString().slice(0,10);
 const book={league:'Test',asOfDay:day,windowDays:14,items:[{nameEn:'Gold Ring',latestDay:day,baseKind:'normal',bands:{81:{listings:10,p25Ex:1,medianEx:2}}}]};
 sandbox.fetch=async()=>new Response('<script>self.__next_f.push('+JSON.stringify([1,JSON.stringify({initial:book})])+')</script>');
 const restored=make_art();
 await sandbox.way_prices(restored,previous,clock_value);
 assert.equal(restored.craft_guards.length,0);
});
test('N82 uses only recent normal minima, ignores mixed equipment medians and never assigns a Divine alert',async()=>{
 const {sandbox}=service_context();
 sandbox.AbortSignal=AbortSignal;
 const valid={root_category:'Weapons',base_name:'Tribal Bow',market:{median_estimated_exalted:5000,normal82_min_price_exalted:250,normal82_listings:10,snapshot_time:new Date(clock_value).toISOString()}};
 const invalid=[{normal82_listings:9},{normal82_min_price_exalted:null},{snapshot_time:new Date(clock_value-86400001).toISOString()}];
 sandbox.fetch=async url=>{
  if(String(url).endsWith('/currency'))return Response.json({league_name:'Test',league_id:3});
  if(String(url).includes('root_category=Weapons'))return Response.json([valid,...invalid.map(row=>({...valid,base_name:'Greatsword',market:{...valid.market,...row}}))]);
  return new Response('fail',{status:503});
 };
 const art={league:'Test',policy_version:3,rows:[],thresholds:[100,10,1],divine_price:200,overlay_text:'# test'};
 await sandbox.way_prices(art,null,clock_value);
 assert.equal(art.base_health.n82,1);
 assert.equal(art.craft_guards[0].price,250);
 assert.equal(art.craft_guards[0].upper,82);
 assert.equal(art.craft_guards[0].level,82);
 assert.equal(craft_plan(art,6).find(row=>row.name==='Tribal Bow').rank,4);
 assert.equal(art.craft_quotes.length,0);
 const repeated={...art};
 const book=await sandbox.way_prices(repeated,art,clock_value+60000);
 assert.equal(repeated.craft_guards.length,1);
 assert.equal(repeated.craft_quotes.length,0);
 assert.equal(book.rows.length,0);
 const wrong={...art,league:'Other'};
 await sandbox.way_prices(wrong,art,clock_value);
 assert.equal(wrong.craft_guards.length,0);
});
