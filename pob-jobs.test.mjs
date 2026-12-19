import {validate_meta_snapshot} from './public/season-meta.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {webcrypto} from 'node:crypto';
const queue_handler=runInNewContext(readFileSync('pob-jobs.js','utf8')+'\npob_jobs',{validate_meta_snapshot,crypto:webcrypto,TextEncoder,URL,Date,JSON,console,json:(data,status=200)=>Response.json(data,{status})});
function mock_database(){
 const record_map=new Map();
 const database={prepare(sql_text){return {bind(...args){return {
  async first(){return record_map.get(args.slice(0,3).join('|'))||null;},
  async all(){return {results:[...record_map.values()].filter(record_row=>args.length===1?record_row.kind===args[0]:record_row.owner===args[0]&&record_row.kind===args[1])};},
  async run(){
   if(sql_text.startsWith('INSERT')){
    const [owner,kind,id,value]=args,record_key=[owner,kind,id].join('|');
    if(sql_text.includes('OR IGNORE')&&record_map.has(record_key))return {meta:{changes:0}};
    record_map.set(record_key,{owner,kind,id,value});return {meta:{changes:1}};
   }
   const [value,owner,kind,id,expected_value]=args,record_key=[owner,kind,id].join('|');
   const current_record=record_map.get(record_key);
   if(!current_record||args.length===5&&current_record.value!==expected_value)return {meta:{changes:0}};
   record_map.set(record_key,{owner,kind,id,value});return {meta:{changes:1}};
  }
 };}};},async batch(operations){return Promise.all(operations.map(operation=>operation.run()));}};
 return database;
}
test('brain tasks validate inputs and keep results separate from character reports',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 const call_queue=async(path,body,headers=owner_headers)=>{const request=new Request('https://site.test'+path,{method:'POST',headers,body:JSON.stringify(body)});return queue_handler(request,env,new URL(request.url));};
 const job_input={preset:'brain_craft',league:'Test',budget:1,tool_options:{base:'Attuned Wand',targets:['T2 Spell Damage'],craft_budget:300}};
 for(const tool_options of [{...job_input.tool_options,targets:[]},{...job_input.tool_options,ilvl:82.5},{...job_input.tool_options,prices:{Chaos:-1}}])assert.equal((await call_queue('/api/pob/jobs',{...job_input,tool_options})).status,400);
 assert.equal((await call_queue('/api/pob/jobs',{...job_input,tool_options:{...job_input.tool_options,shell:'drop this'}})).status,202);
 const claimed_job=(await (await call_queue('/api/pob/runner/claim',{},runner_headers)).json()).job;
 assert.equal(claimed_job.tool_options.shell,undefined);
 const report_data={schema_version:1,report_type:'brain_tool_result',task:'craft',league:'Test',generated_at:new Date().toISOString(),status:'completed',data:{p80_cost_exalted:500}};
 assert.equal((await call_queue('/api/pob/runner/finish',{...claimed_job,report:{...report_data,task:'filter'}},runner_headers)).status,400);
 assert.equal((await call_queue('/api/pob/runner/finish',{...claimed_job,report:report_data},runner_headers)).status,200);
 assert.equal((await env.DB.prepare('SELECT').bind('owner-a','brain_result').all()).results.length,1);
 assert.equal((await env.DB.prepare('SELECT').bind('owner-a','analysis').all()).results.length,0);
 assert.equal((await env.DB.prepare('SELECT').bind('owner-b','brain_result').all()).results.length,0);
});

test('private queue enforces owner, origin and runner authentication; claims once and writes owner report',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const call_queue=(path,method,body,extra_headers={})=>{
  const request=new Request('https://site.test'+path,{method,headers:extra_headers,...(body?{body:JSON.stringify(body)}:{})});
  return queue_handler(request,env,new URL(request.url));
 };
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 assert.equal((await call_queue('/api/pob/jobs','GET')).status,401);
 assert.equal((await call_queue('/api/pob/jobs','POST',{}, {...owner_headers,origin:'https://evil.test'})).status,403);
 assert.equal((await call_queue('/api/pob/runner/claim','POST',{},owner_headers)).status,401);
 assert.equal((await call_queue('/api/pob/jobs','POST',{preset:'shell',league:'Test',budget:100},owner_headers)).status,400);
 const job_input={preset:'current_peer',league:'Test',budget:100};
 const posted_job=await (await call_queue('/api/pob/jobs','POST',job_input,owner_headers)).json();
 assert.equal((await (await call_queue('/api/pob/jobs','POST',job_input,owner_headers)).json()).job_id,posted_job.job_id);
 const claimed_job=(await (await call_queue('/api/pob/runner/claim','POST',{},runner_headers)).json()).job;
 assert.equal(claimed_job.owner,'owner-a');
 assert.equal((await (await call_queue('/api/pob/runner/claim','POST',{},runner_headers)).json()).job,null);
 const other_jobs=await (await call_queue('/api/pob/jobs','GET',null,{'oai-authenticated-user-id':'owner-b'})).json();
 assert.equal(other_jobs.jobs.length,0);
 const public_jobs=await (await call_queue('/api/pob/jobs','GET',null,owner_headers)).json();
 assert.equal(public_jobs.jobs[0].lease_token,undefined);
 const report={schema_version:1,report_type:'pob_upgrade_analysis',league:'Test',baseline:{},candidates:[],warnings:[],build_hash:'a'.repeat(64),generated_at:new Date().toISOString()};
 assert.equal((await call_queue('/api/pob/runner/finish','POST',{...claimed_job,lease_token:'wrong',report},runner_headers)).status,409);
 assert.equal((await call_queue('/api/pob/runner/finish','POST',{...claimed_job,report:{...report,league:'Other'}},runner_headers)).status,400);
 assert.equal((await call_queue('/api/pob/runner/finish','POST',{...claimed_job,report},runner_headers)).status,200);
 assert.equal((await call_queue('/api/pob/runner/finish','POST',{...claimed_job,report},runner_headers)).status,200);
 const saved_rows=await env.DB.prepare('SELECT').bind('owner-a','analysis').all();
 assert.equal(saved_rows.results.length,1);
});

test('listing jobs validate budget, slots, source season and carry only sanitized candidates',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const candidate_data={raw:'Rarity: Rare\nTest Ring\nGold Ring\n+20 to maximum Life',slot:'Ring 1',price_divine:2,source_url:'https://www.pathofexile.com/trade2/search/poe2/Test/abc',unexpected:'drop'};
 const submit_job=async candidates=>{const request=new Request('https://site.test/api/pob/jobs',{method:'POST',headers:{'oai-authenticated-user-id':'owner',origin:'https://site.test'},body:JSON.stringify({preset:'listing_compare',league:'Test',budget:10,candidates})});return queue_handler(request,env,new URL(request.url));};
 assert.equal((await submit_job([])).status,400);
 assert.equal((await submit_job(Array(6).fill(candidate_data))).status,400);
 for(const changes of [{price_divine:11},{price_divine:-1},{slot:'shell'},{raw:'x'},{source_url:'https://www.pathofexile.com/trade2/search/poe2/Other/abc'},{source_url:'https://evil.test/abc'}])assert.equal((await submit_job([{...candidate_data,...changes}])).status,400);
 assert.equal((await submit_job([candidate_data])).status,202);
 const request=new Request('https://site.test/api/pob/runner/claim',{method:'POST',headers:{'x-pob-runner-key':'test-only-secret'},body:'{}'});
 const claimed_job=(await (await queue_handler(request,env,new URL(request.url))).json()).job;
 assert.equal(claimed_job.candidates[0].price_divine,2);
 assert.equal(claimed_job.candidates[0].unexpected,undefined);
 assert.ok(claimed_job.candidates[0].quoted_at);
});


test('bundle tasks require distinct slots and a total price within budget',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const candidate_data={raw:'Rarity: Rare\nTest Ring\nGold Ring\n+20 to maximum Life',slot:'Ring 1',price_divine:6};
 const submit_bundle=async candidates=>{const request=new Request('https://site.test/api/pob/jobs',{method:'POST',headers:{'oai-authenticated-user-id':'owner',origin:'https://site.test'},body:JSON.stringify({preset:'listing_compare',league:'Test',budget:10,candidates,include_bundle:true})});return queue_handler(request,env,new URL(request.url));};
 assert.equal((await submit_bundle([candidate_data])).status,400);
 assert.equal((await submit_bundle([candidate_data,{...candidate_data,price_divine:1}])).status,400);
 assert.equal((await submit_bundle([candidate_data,{...candidate_data,slot:'Ring 2'}])).status,400);
 assert.equal((await submit_bundle([candidate_data,{...candidate_data,slot:'Ring 2',price_divine:1}])).status,202);
});

test('catalog tasks isolate stages and reject wrong built-in source binding',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const call_job=async body=>{const request=new Request('https://site.test/api/pob/jobs',{method:'POST',headers:{'oai-authenticated-user-id':'owner',origin:'https://site.test'},body:JSON.stringify({preset:'catalog_verify',league:'Test',budget:10,catalog_id:'arc_totems',stage:'leveling',...body})});return queue_handler(request,env,new URL(request.url));};
 assert.equal((await call_job({build_code:'https://pobb.in/code',source_url:'https://pobb.in/code'})).status,400);
 assert.equal((await call_job({catalog_source:'ky_leveling_v1',stage:'endgame'})).status,400);
 assert.equal((await call_job({catalog_source:'ky_leveling_v1',catalog_id:'ice_shot'})).status,400);
 assert.equal((await call_job({catalog_source:'ky_leveling_v1',gear_quotes:{Helmet:-1}})).status,400);
 assert.equal((await call_job({catalog_source:'ky_leveling_v1'})).status,202);
 assert.equal((await call_job({stage:'endgame',build_code:'eN'+'a'.repeat(100),source_url:'https://pobb.in/test'})).status,202);
 const job_rows=await env.DB.prepare('SELECT').bind('owner','pob_job').all();
 assert.equal(job_rows.results.length,2);
 const request=new Request('https://site.test/api/pob/jobs',{headers:{'oai-authenticated-user-id':'owner'}});
 const response_data=await (await queue_handler(request,env,new URL(request.url))).json();
 assert.ok(response_data.jobs.every(job_data=>job_data.build_code===undefined));
});


test('retired season jobs cannot be submitted or claimed',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 const call_queue=async(path,body,headers=owner_headers)=>{const request_data=new Request('https://site.test'+path,{method:'POST',headers,body:JSON.stringify(body)});return queue_handler(request_data,env,new URL(request_data.url));};
 const input_data={preset:'season_meta',league:'League A',budget:1};
 assert.equal((await call_queue('/api/pob/jobs',input_data)).status,400);
 await env.DB.prepare('INSERT').bind('owner-a','pob_job','season_meta|League A',JSON.stringify({...input_data,status:'queued',attempts:0})).run();
 assert.ok(!(await (await call_queue('/api/pob/runner/claim',{},runner_headers)).json()).job);
});
test('character imports validate, hide private codes, and never reuse a different pending role',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 const call_queue=async(path,body,headers=owner_headers)=>{
  const request=new Request('https://site.test/api/pob/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)});
  return queue_handler(request,env,new URL(request.url));
 };
 const job_input={preset:'character_import',league:'Test',budget:1,build_code:'a'.repeat(60)};
 assert.equal((await call_queue('jobs',{...job_input,build_code:'<bad>'})).status,400);
 assert.equal((await call_queue('jobs',job_input)).status,202);
 assert.equal((await call_queue('jobs',{...job_input,build_code:'b'.repeat(60)})).status,409);
 assert.equal((await (await call_queue('jobs')).json()).jobs[0].build_code,undefined);
 const claimed_job=(await (await call_queue('runner/claim',{},runner_headers)).json()).job;
 assert.equal(claimed_job.build_code,job_input.build_code);
 const {build_code,...job_keys}=claimed_job;
 assert.equal((await call_queue('runner/finish',{...job_keys,error:'invalid'},runner_headers)).status,200);
 assert.ok(!JSON.stringify((await env.DB.prepare('SELECT').bind('owner-a','pob_job').all()).results).includes(build_code));
});
test('native planner guide is claimed privately and completed without a PoB report',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const call_queue=async(path,body)=>{
  const headers=path==='jobs'?{'oai-authenticated-user-id':'owner-a',origin:'https://site.test'}:{'x-pob-runner-key':'test-only-secret'};
  const request=new Request('https://site.test/api/pob/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)});
  return queue_handler(request,env,new URL(request.url));
 };
 const input_data={preset:'game_guide',league:'Test',budget:1,build_code:'{}'};
 assert.equal((await call_queue('jobs',input_data)).status,400);
 input_data.build_code=JSON.stringify({name:'Test',passives:['strength89',{id:'energy_shield34_'}]});
 assert.equal((await call_queue('jobs',input_data)).status,202);
 const job=(await (await call_queue('runner/claim',{})).json()).job;
 assert.equal(job.build_code,input_data.build_code);
 const installed_file='Atlas_12345678901234567890.build';
 assert.equal((await call_queue('runner/finish',{...job,installed_file})).status,200);
 const result=(await (await call_queue('jobs')).json()).jobs[0];
 assert.equal(result.installed_file,installed_file);
 assert.equal(result.node_count,2);
 assert.equal(result.build_code,undefined);
 assert.equal(result.report_id,undefined);
});

test('companion requires authentication and acknowledges a single pending operation',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 const call_queue=async(path,body,headers=owner_headers)=>{const request=new Request('https://site.test'+path,{method:'POST',headers,body:JSON.stringify(body)});return queue_handler(request,env,new URL(request.url));};

 const route='/api/pob/companion';
 const beat=ack=>call_queue('/api/pob/runner/heartbeat',{companion:{ack,seconds:7}},runner_headers).then(response=>response.json());
 assert.equal((await call_queue(route,{action:'sync'},{})).status,401);
 assert.equal((await call_queue(route,{action:'sync'})).status,409);
 await beat('');
 assert.equal((await call_queue(route,{action:'settings',font:99,seconds:7})).status,400);
 const {command}=await (await call_queue(route,{action:'sync'})).json();
 assert.equal((await beat('')).command.id,command.id);
 assert.equal((await call_queue(route,{action:'sync'})).status,409);
 assert.equal((await beat(command.id)).command,null);
 assert.equal((await call_queue(route,{action:'settings',font:11,seconds:7})).status,202);
});

test('companion publishes only structured failure fields through private management',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'};
 const owner_headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'};
 const runner_headers={'x-pob-runner-key':'test-only-secret'};
 const call_queue=async(path,body,headers=owner_headers)=>{const request=new Request('https://site.test'+path,{method:'POST',headers,body:JSON.stringify(body)});return queue_handler(request,env,new URL(request.url));};

 const entry={name:'Example',reason:'missing',count:3,last:1600000000,raw:'private text'};
 const response=await call_queue('/api/pob/runner/heartbeat',{companion:{misses:[entry,{...entry,reason:'other'}]}},runner_headers);
 assert.equal(response.status,200);
 const url=new URL('https://site.test/api/pob/companion');
 const read=headers=>queue_handler(new Request(url,{headers}),env,url);
 assert.equal((await read({})).status,401);
 const data=await (await read(owner_headers)).json();
 assert.equal(data.misses.length,1);
 assert.equal(data.misses[0].name,'Example');
 assert.equal(data.misses[0].count,3);
 assert.ok(!JSON.stringify(data).includes('private text'));
});

test('craft batches are private, tied to the input and reject invalid text',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'}
 const headers={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'}
 const url=new URL('https://site.test/api/pob/jobs')
 const craft_batch=[{slot:'Ring 1',base:'Gold Ring',raw:'Rarity: RARE\nAtlas Trial\nGold Ring\nQuality: 0\nItem Level: 80\nImplicits: 0\n+100 to maximum Life'}]
 const batch_key=Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(craft_batch)))).toString('hex')
 const payload={craft_batch,batch_key,craft_trials:true,preset:'live_character',league:'Test',budget:1}
 const post=body=>queue_handler(new Request(url,{method:'POST',headers,body:JSON.stringify(body)}),env,url)
 assert.equal((await post({...payload,batch_key:'bad'})).status,400)
 assert.equal((await post(payload)).status,202)
 const public_jobs=await queue_handler(new Request(url,{headers}),env,url)
 assert.doesNotMatch(await public_jobs.text(),/Gold Ring/)
})
test('unverified refresh never overwrites last accepted weights',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'}
 const url=new URL('https://site.test/api/pob/runner/craft-weights')
 const packet=JSON.parse(readFileSync('atlas/src/lib/craft_weights.json','utf8'))
 packet.patch='1.0.0.5'
 const post=body=>queue_handler(new Request(url,{method:'POST',headers:{'x-pob-runner-key':'test-only-secret'},body:JSON.stringify(body)}),env,url)
 assert.equal((await post(packet)).status,200)
 assert.equal((await post({...packet,patch:'2.0.0'})).status,400)
 const endpoint=new URL('https://site.test/api/pob/craft-weights')
 const response=await queue_handler(new Request(endpoint,{headers:{'oai-authenticated-user-id':'owner-a'}}),env,endpoint)
 const result=await response.json()
 assert.equal(result.weights.patch,packet.patch)
 assert.equal(result.status.valid,false)
})
test('private lab keeps swaps separate, validates identity, deduplicates and saves results',async()=>{
 const env={DB:mock_database(),POB_RUNNER_SECRET:'test-only-secret'}
 const owner={'oai-authenticated-user-id':'owner-a',origin:'https://site.test'}
 const runner={'x-pob-runner-key':'test-only-secret'}
 const item={name:"Ming's Heart",base:'Amethyst Ring',league:'Test'}
 const call=async(path,body,headers=owner)=>{
  const request=new Request('https://site.test/api/pob/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)})
  return queue_handler(request,env,new URL(request.url))
 }
 const query='lab?'+new URLSearchParams(item)
 assert.equal((await call('lab',item,{})).status,401)
 assert.equal((await call('lab',item,{...owner,origin:'https://other.test'})).status,403)
 assert.equal((await call('lab',{...item,name:'bad|key'})).status,400)
 assert.equal((await call('lab',item)).status,202)
 assert.equal((await call('lab',item)).status,200)
 const job=(await (await call('runner/claim',{},runner)).json()).job
 assert.equal(job.name,item.name)
 assert.equal((await (await call(query)).json()).status,'running')
 assert.deepEqual((await (await call('jobs')).json()).jobs,[])
 const report={...item,character:'example_exile',rows:[{slot:'Ring 1'}],before:{skill:'Arc'}}
 assert.equal((await call('runner/finish',{...job,report:{...report,base:'Wrong'}},runner)).status,409)
 assert.equal((await call('runner/finish',{...job,report},runner)).status,200)
 const saved=await (await call(query)).json()
 assert.deepEqual(saved.result,report)
 assert.equal(saved.lease_token,undefined)
 assert.equal((await (await call(query,undefined,{...owner,'oai-authenticated-user-id':'b'})).json()).status,'idle')
 assert.equal((await call('lab',item)).status,202)
})
