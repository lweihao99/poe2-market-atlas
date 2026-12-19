// Private-site task queue. Service callers additionally need the runner secret.
const job_kind='pob_job';
const brain_tasks=['regex','filter','farming','craft'];
function sanitize_brain_options(task_name,raw_options={}){
 if(!raw_options||typeof raw_options!=='object'||Array.isArray(raw_options))throw new Error('工具参数无效');
 const choose_value=(field_name,choices,default_value)=>{const chosen_value=raw_options[field_name]??default_value;if(!choices.includes(chosen_value))throw new Error('选项无效');return chosen_value;};
 const short_text=(field_name,max_length=150)=>{const text_value=raw_options[field_name]??'';if(typeof text_value!=='string'||text_value.length>max_length)throw new Error('文字参数过长');return text_value.trim();};
 const bounded_number=(field_name,default_value,minimum_value,maximum_value)=>{const number_value=raw_options[field_name]??default_value;if(!Number.isFinite(number_value)||number_value<minimum_value||number_value>maximum_value)throw new Error('数字参数无效');return number_value;};
 if(task_name==='sleeper')return {search_preset:choose_value('search_preset',['sleeper','zoom_mapper','league_start','boss_killer','hc_tank'],'sleeper'),skill:short_text('skill',80)};
 if(task_name==='filter')return {strictness:choose_value('strictness',['soft','regular','semi_strict','strict'],'semi_strict')};
 if(task_name==='regex'){
  const keywords=raw_options.keywords??[];
  if(!Array.isArray(keywords)||keywords.length>5||keywords.some(keyword_text=>typeof keyword_text!=='string'||keyword_text.length>60))throw new Error('关键词无效');
  return {vendor_preset:choose_value('vendor_preset',['campaign_caster','campaign_attack','campaign_minion','boots_ms','salvage_sockets'],'campaign_caster'),tablet_preset:choose_value('tablet_preset',['breach_juice','expedition_verisium','ritual_nameless','delirium_splinters','boss_irradiated'],'breach_juice'),keywords};
 }
 if(task_name==='craft'){
  const targets=raw_options.targets;
  if(!Array.isArray(targets)||targets.length<1||targets.length>3||targets.some(target_text=>typeof target_text!=='string'||!target_text.trim()||target_text.length>150))throw new Error('目标词缀无效');
  const base=short_text('base',100);if(!base)throw new Error('缺少底材');
  const ilvl=bounded_number('ilvl',82,1,100);if(!Number.isInteger(ilvl))throw new Error('物等无效');
  const prices=raw_options.prices??{};if(!prices||typeof prices!=='object'||Array.isArray(prices)||Object.entries(prices).length>20||Object.entries(prices).some(([price_name,price_value])=>price_name.length>80||!Number.isFinite(price_value)||price_value<=0||price_value>1e8))throw new Error('材料报价无效');
  return {base,ilvl,targets,prices,base_cost:bounded_number('base_cost',0,0,1e8),buy_price:raw_options.buy_price==null?null:bounded_number('buy_price',null,0.01,1e8),craft_budget:bounded_number('craft_budget',300,1,1e8)};
 }
 return {};
}
async function runner_authorized(request,env){
 if(!env.POB_RUNNER_SECRET)return false;
 const supplied_secret=request.headers.get('x-pob-runner-key')||'';
 const digest_value=async secret_value=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret_value)));
 const [supplied_hash,expected_hash]=await Promise.all([digest_value(supplied_secret),digest_value(env.POB_RUNNER_SECRET)]);
 return supplied_hash.reduce((difference,byte_value,byte_index)=>difference|(byte_value^expected_hash[byte_index]),0)===0;
}
async function read_job_body(request,limit=155000){
 const raw_body=await request.text();
 if(new TextEncoder().encode(raw_body).length>limit)throw new Error('请求过大');
 return JSON.parse(raw_body);
}
async function put_queue_record(env,owner_id,kind_name,record_id,value_data){
 return env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value').bind(owner_id,kind_name,record_id,JSON.stringify(value_data)).run();
}
async function pob_jobs(request,env,url){
 if(!env.DB)return json({error:'数据库不可用'},503);
 const service_route=url.pathname.startsWith('/api/pob/runner/');
 const owner_id=request.headers.get('oai-authenticated-user-id');
 if(service_route){if(!await runner_authorized(request,env))return json({error:'计算服务认证失败'},401);}
 else if(!owner_id)return json({error:'请登录'},401);
 if(request.method!=='GET'&&!service_route&&request.headers.get('origin')!==url.origin)return json({error:'请求来源无效'},403);
 try{
  const read_companion=async(kind)=>{
   const row=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind('__pob_service',kind,'primary').first();
   return row?JSON.parse(row.value):null;
  };
  if(url.pathname==='/api/pob/craft-weights'&&request.method==='GET'){
   return json({weights:await read_companion('craft_weights'),status:await read_companion('craft_weights_status')});
  }
  if(url.pathname==='/api/pob/companion'){
   const agent=await read_companion('pob_agent');
   const previous=await read_companion('companion_request');
   if(request.method==='GET')return json({agent,command:previous,now:Date.now(),misses:await read_companion('companion_misses')});
   if(request.method!=='POST')return json({error:'方法不可用'},405);
   const body=await read_job_body(request);
   if(!['sync','settings'].includes(body.action)||body.action==='settings'&&(![4,7,12].includes(body.seconds)||![10,11,13,15].includes(body.font)||(body.effects!==undefined&&!['brief','full','off'].includes(body.effects))))return json({error:'设置无效'},400);
   if(!agent?.companion||Date.now()-Date.parse(agent.last_seen)>90000)return json({error:'助手离线，请稍后重试'},409);
   if(previous&&previous.id!==agent.companion.ack&&previous.expires>Date.now())return json({error:'上次操作仍在处理中'},409);
   const command={id:crypto.randomUUID(),action:body.action,expires:Date.now()+180000,...(body.action==='settings'?{seconds:body.seconds,font:body.font,effects:body.effects}:{})};
   const result=previous?await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify(command),'__pob_service','companion_request','primary',JSON.stringify(previous)).run():await env.DB.prepare('INSERT OR IGNORE INTO records (owner,kind,id,value) VALUES (?,?,?,?)').bind('__pob_service','companion_request','primary',JSON.stringify(command)).run();
   return result.meta.changes?json({command},202):json({error:'操作冲突，请刷新'},409);
  }
  if(url.pathname==='/api/pob/lab'&&['GET','POST'].includes(request.method)){
   const query=request.method==='GET'?Object.fromEntries(url.searchParams):await read_job_body(request,1500);
   const {league,name,base}=query;
   if(![league,name,base].every(value=>typeof value==='string'&&value.trim()&&value.length<=100&&!/[\x00-\x1f<>|]/.test(value)))return json({error:'请从数据库选择有效的传奇装备'},400);
   const record_id=['unique_lab',league,name,base].join('|');
   const previous=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(owner_id,job_kind,record_id).first();
   const job=previous?JSON.parse(previous.value):null;
   if(request.method==='GET'||['queued','running'].includes(job?.status)){
    const runner=await read_companion('pob_agent');
    return json({status:job?.status||'idle',result:job?.result,error:job?.error,created_at:job?.created_at,last_seen:runner?.last_seen});
   }
   const next={record_id,job_id:crypto.randomUUID(),preset:'unique_lab',league,name,base,fresh:query.fresh===true,status:'queued',created_at:new Date().toISOString(),attempts:0};
   const write=previous?await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify(next),owner_id,job_kind,record_id,previous.value).run():
    await env.DB.prepare('INSERT OR IGNORE INTO records (owner,kind,id,value) VALUES (?,?,?,?)').bind(owner_id,job_kind,record_id,JSON.stringify(next)).run();
   return write.meta.changes?json({status:'queued'},202):json({error:'任务状态已变化，请刷新。'},409);
  }
  if(url.pathname==='/api/pob/jobs'&&request.method==='GET'){
   const job_rows=await env.DB.prepare("SELECT id,value FROM records WHERE owner=? AND kind=? AND id NOT LIKE 'unique_lab|%' ORDER BY json_extract(value,'$.created_at') DESC LIMIT 100").bind(owner_id,job_kind).all();
   const runner_row=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind('__pob_service','pob_agent','primary').first();
   const runner_data=runner_row?JSON.parse(runner_row.value):null;
   return json({jobs:job_rows.results.filter(row=>!row.id.startsWith('unique_lab|')).map(job_row=>{const {lease_token,candidates,craft_batch,build_code,...public_job}=JSON.parse(job_row.value);return public_job;}),runner:runner_data});
  }
  if(url.pathname==='/api/pob/jobs'&&request.method==='POST'){
   const input_data=await read_job_body(request);
   if(!['live_character','latest_save','game_guide','character_import','current_peer','reference_only','listing_compare','catalog_verify',...brain_tasks.map(task_name=>'brain_'+task_name)].includes(input_data.preset)||typeof input_data.league!=='string'||input_data.league.length>100||!input_data.league||!Number.isFinite(input_data.budget)||input_data.budget<=0||input_data.budget>1000000)return json({error:'任务参数无效'},400);
   const brain_mode=input_data.preset.startsWith('brain_');
   const tool_options=brain_mode?sanitize_brain_options(input_data.preset.slice(6),input_data.tool_options):null;
   let live_options;
   if(input_data.preset==='live_character'){
    const {skill='',weapon_set=0}=input_data.live_options||{};
    if(typeof skill!=='string'||skill.length>80||/[<>\r\n]/.test(skill)||![0,1,2,3].includes(weapon_set))return json({error:'主技能或武器组无效'},400);
    live_options={skill:skill.trim(),weapon_set};
   }
   let listing_candidates=[];
   if(input_data.preset==='listing_compare'){
    const slot_names=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Belt','Ring 1','Ring 2'];
    if(!Array.isArray(input_data.candidates)||input_data.candidates.length<1||input_data.candidates.length>5)return json({error:'请添加 1–5 件实际挂单装备'},400);
    for(const candidate_data of input_data.candidates){
     if(!candidate_data||typeof candidate_data.raw!=='string'||candidate_data.raw.trim().length<20||candidate_data.raw.length>20000||!Number.isFinite(candidate_data.price_divine)||candidate_data.price_divine<=0||candidate_data.price_divine>input_data.budget||!slot_names.includes(candidate_data.slot))return json({error:'请核对装备全文、部位与报价；单件报价不能超过预算'},400);
     let source_url='';
     if(candidate_data.source_url){
      try{const listing_url=new URL(candidate_data.source_url);if(listing_url.origin!=='https://www.pathofexile.com'||!listing_url.pathname.startsWith('/trade2/search/poe2/'+encodeURIComponent(input_data.league)+'/'))throw new Error();source_url=listing_url.href;}catch{return json({error:'挂单链接必须为当前赛季的官方 PoE 2 交易搜索链接'},400);}
     }
     listing_candidates.push({raw:candidate_data.raw.trim(),slot:candidate_data.slot,price_divine:candidate_data.price_divine,source_url,quoted_at:new Date().toISOString()});
    }
   }
   const include_bundle=input_data.include_bundle===true;
   if(include_bundle&&(input_data.preset!=='listing_compare'||listing_candidates.length<2||new Set(listing_candidates.map(candidate_data=>candidate_data.slot)).size!==listing_candidates.length||listing_candidates.reduce((total_price,candidate_data)=>total_price+candidate_data.price_divine,0)>input_data.budget))return json({error:'成套试算需要至少两件不同部位的装备，且总价不能超过预算'},400);
   // One slot per preset + season. Atomic compare-and-swap prevents double submits.
   const catalog_mode=input_data.preset==='catalog_verify';
   if(catalog_mode&&(!['arc_totems','ice_shot','ed_lich','bear','djinn','tactician'].includes(input_data.catalog_id)||!['leveling','starter','transition','endgame'].includes(input_data.stage)))return json({error:'请选择目录构筑和具体阶段'},400);
   const guide_mode=input_data.preset==='game_guide';
   let guide_data;
   if(guide_mode){
    try{
     if(typeof input_data.build_code!=='string'||new TextEncoder().encode(input_data.build_code).length>140000)throw Error();
     guide_data=JSON.parse(input_data.build_code);
     if(typeof guide_data.name!=='string'||!guide_data.name.trim()||!Array.isArray(guide_data.passives)||!guide_data.passives.length||!guide_data.passives.every(node=>typeof (node?.id??node)==='string'&&(node?.id??node).trim()))throw Error();
    }catch{return json({error:'请选择包含名称和天赋节点的游戏原生 .build 文件'},400);}
   }
   const record_id=guide_mode?'game_guide|'+crypto.randomUUID():input_data.preset+'|'+input_data.league+(catalog_mode?'|'+input_data.catalog_id+'|'+input_data.stage:'');
   const old_row=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(owner_id,job_kind,record_id).first();
   const old_job=old_row?JSON.parse(old_row.value):null;
   if(input_data.preset==='character_import'&&old_job&&['queued','running'].includes(old_job.status)&&old_job.build_code!==input_data.build_code)return json({error:'上一位角色仍在模拟，请完成后再导入另一位'},409);
   const craft_requested=input_data.preset==='live_character'&&input_data.craft_trials===true;
   const {craft_batch,batch_key}=input_data;
   if(craft_batch!=null){
    const slots=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Ring 1','Ring 2','Amulet','Belt'];
    if(!craft_requested||!Array.isArray(craft_batch)||!craft_batch.length||craft_batch.length>10||
       craft_batch.some(entry=>!slots.includes(entry?.slot)||typeof entry.base!=='string'||!/^[a-zA-Z' -]{3,80}$/.test(entry.base)||
         typeof entry.raw!=='string'||entry.raw.length>2400||!/^[\x20-\x7e\n]+$/.test(entry.raw)||/[{}<>]/.test(entry.raw)||
         !entry.raw.startsWith('Rarity: RARE\nAtlas Trial\n'+entry.base+'\n')||!/^Quality: \d{1,2}\nItem Level: \d{1,3}\nImplicits: \d{1,2}\n[^:\n]+(?:\n[^:\n]+){0,24}$/.test(entry.raw.split('\n').slice(3).join('\n'))))
       return json({error:'成品数据有误，请检查底材和词缀。'},400);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(craft_batch)));
    if(Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')!==batch_key)return json({error:'装备已变化，请重新试算。'},400);
    if(old_job&&['queued','running'].includes(old_job.status)&&old_job.batch_key!==batch_key)return json({error:'另一个模拟正在进行，完成后请再提交。'},409);
   }
   if(craft_requested&&old_job&&['queued','running'].includes(old_job.status)&&!old_job.craft_trials)return json({error:'角色正在同步，请完成后再启动做装试算。'},409);
   if(old_job&&['queued','running'].includes(old_job.status))return json({job_id:old_job.job_id,status:old_job.status,reused:true});
   let catalog_data=guide_mode?{build_code:input_data.build_code,guide_name:guide_data.name.slice(0,100),node_count:guide_data.passives.length}:{};
   if(input_data.preset==='character_import'){
    const build_code=input_data.build_code;
    if(typeof build_code!=='string'||build_code.length>140000||!/^[a-zA-Z0-9_-]{20,}={0,2}$/.test(build_code))return json({error:'请检查 PoB 2 分享码格式或长度'},400);
    catalog_data={build_code};
   }
   if(catalog_mode){
    const build_code=typeof input_data.build_code==='string'?input_data.build_code.trim():'';
    const catalog_source=build_code?'':input_data.catalog_source||old_job?.catalog_source||'';
    if(catalog_source&&(catalog_source!=='ky_leveling_v1'||input_data.catalog_id!=='arc_totems'||input_data.stage!=='leveling'))return json({error:'该内置 PoB 只适用于电弧攻略的剧情过渡阶段'},400);
    const saved_code=build_code||old_job?.build_code||'';
    if(!catalog_source&&(saved_code.length<100||saved_code.length>100000||!/^[A-Za-z0-9_=-]+$/.test(saved_code)))return json({error:'首次核实需要完整 PoB 2 分享码，不能只粘贴链接；已保存的同阶段代码可留空复用'},400);
    let source_url=catalog_source?'https://pobb.in/DttTF88yOjkA':input_data.source_url||old_job?.source_url||'';
    try{const source_location=new URL(source_url);if(source_location.protocol!=='https:'||!['mobalytics.gg','pobb.in','poe.ninja'].includes(source_location.hostname)||source_location.username||source_location.password||source_url.length>2000)throw new Error();}catch{return json({error:'请填写 Mobalytics、pobb.in 或 poe.ninja 的 HTTPS 来源链接'},400);}
    const quote_slots=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Belt','Ring 1','Ring 2'];
    const gear_quotes=input_data.gear_quotes||{};
    if(typeof gear_quotes!=='object'||Array.isArray(gear_quotes)||Object.entries(gear_quotes).some(([slot_name,quote_value])=>!quote_slots.includes(slot_name)||!Number.isFinite(quote_value)||quote_value<=0||quote_value>1000000))return json({error:'装备报价必须为正数；未知价格请留空'},400);
    catalog_data={catalog_source,catalog_id:input_data.catalog_id,stage:input_data.stage,build_code:saved_code,source_url,gear_quotes,quoted_at:new Date().toISOString()};
   }
   const job_data={job_id:crypto.randomUUID(),record_id,preset:input_data.preset,league:input_data.league,budget:input_data.budget,status:'queued',created_at:new Date().toISOString(),attempts:0,...catalog_data,...(live_options?{live_options}:{}),...(brain_mode?{tool_options}:{}),...(input_data.preset==='listing_compare'?{candidates:listing_candidates,include_bundle}: {})};
   if(craft_requested)job_data.craft_trials=true;
   if(craft_batch)Object.assign(job_data,{craft_batch,batch_key});
   const write_result=old_row?await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify(job_data),owner_id,job_kind,record_id,old_row.value).run():await env.DB.prepare('INSERT OR IGNORE INTO records (owner,kind,id,value) VALUES (?,?,?,?)').bind(owner_id,job_kind,record_id,JSON.stringify(job_data)).run();
   if(!write_result.meta.changes)return json({error:'任务状态已变化，请刷新'},409);
   return json({job_id:job_data.job_id,status:'queued'},202);
  }
  if(!service_route||request.method!=='POST')return json({error:'方法不可用'},405);
  const weight_route=url.pathname==='/api/pob/runner/craft-weights';
  const input_data=await read_job_body(request,weight_route?250000:155000);
  if(url.pathname==='/api/pob/runner/database')return publish_database(env,input_data);
  if(url.pathname==='/api/pob/runner/season-trials')return save_trials(env,input_data);
  if(weight_route){
   const {patch,coe_sha256,pools,catalog,failed}=input_data;
   const valid=!failed&&/^1\.0\.\d/.test(patch)&&/^[0-9a-f]{64}$/.test(coe_sha256)&&
    pools?.['1']?.prefix?.count===100&&catalog?.items?.['Tyrant Blade']?.[0]==='22'&&
    Object.keys(catalog.items).length>=500&&Object.values(pools).length>=8&&
    Object.values(pools).every(pool=>['prefix','suffix'].every(side=>{
     const block=pool[side];
     if(block?.blocked)return !block.groups;
     return Array.isArray(block?.groups)&&block.groups.length>0&&block.groups.every(group=>group.groups?.length&&group.tiers?.length&&
      group.tiers.every(([level,weight])=>Number.isSafeInteger(level)&&level>=1&&Number.isSafeInteger(weight)&&weight>1));
    }));
   const checked_at=new Date().toISOString();
   if(valid)await put_queue_record(env,'__pob_service','craft_weights','primary',{...input_data,checked_at});
   await put_queue_record(env,'__pob_service','craft_weights_status','primary',{checked_at,valid});
   return json({ok:Boolean(valid||failed)},valid||failed?200:400);
  }
  if(url.pathname==='/api/pob/runner/boss-reference'){
   const accepted=[];
   for(const entry of boss_catalog){
    const names=input_data.items?.[entry.key];
    if(!Array.isArray(names)||names.length>90||!names.every(name=>typeof name==='string'&&name.length<=90&&!/[<>]/.test(name)))continue;
    if(!entry.names.some(name=>names.includes(name)))continue;
    await put_queue_record(env,'__boss_reference','local_v1',entry.key,{names,wiki_at:Date.now()});
    accepted.push(entry.key);
   }
   return json({accepted});
  }
  if(url.pathname==='/api/pob/runner/heartbeat'){
   const sync_input=input_data.filter_sync;
   if(Array.isArray(input_data.companion?.misses)){
    const misses=[];
    for(const entry of input_data.companion.misses.slice(0,80)){
     if(!entry||!['affixes','corrupt','stale','base','variant','partial','missing'].includes(entry.reason))continue;
     if(!Number.isSafeInteger(entry.count)||entry.count<1||!Number.isSafeInteger(entry.last)||entry.last<1)continue;
     const fields={};
     for(const [key,limit] of Object.entries({name:96,base:80,rarity:24,league:100,reference:120,retry_price:120,canonical:100})){
      fields[key]=typeof entry[key]==='string'?entry[key].split(/[\r\n]/)[0].trim().slice(0,limit):'';
     }
     if(fields.name)misses.push({...fields,corrupt:entry.corrupt===true,reason:entry.reason,count:entry.count,last:entry.last,resolved:Number.isSafeInteger(entry.resolved)?entry.resolved:0});
    }
    const saved=await read_companion('companion_misses');
    if(JSON.stringify(saved)!==JSON.stringify(misses))await put_queue_record(env,'__pob_service','companion_misses','primary',misses);
   }
   const filter_sync=sync_input&&['starter','failed','installed','current','disabled','not_configured'].includes(sync_input.status)?Object.fromEntries(['status','reason','checked_at','league','filename','installed_at','generated_at','audio_revision','patch_status','patch_checked','patch_removed','audit_checks','audit_levels','audit_hidden','audit_alerts','audit_skipped','audit_pass','guard_status','guard_build','guard_time','guard_reason','guard_count'].map(field_name=>[field_name,String(sync_input[field_name]||'').slice(0,150)])):null;
   await put_queue_record(env,'__pob_service','pob_agent','primary',{last_seen:new Date().toISOString(),engine_version:String(input_data.engine_version||'未知').slice(0,100),state:input_data.busy?'busy':'idle',companion:input_data.companion?Object.fromEntries(['tray','overlay','stage','league','coverage','expected','retained','base_count','reference_count','label_count','label_retry','label_ready','label_total','base_ready','base_total','base_conflicts','label_gaps','labels_updated','lineage_count','lineage_localized','quote_time','filename','modified','seconds','font','effects','effect_count','roll_count','signal_count','ack','result','finished'].map(key=>[key,String(input_data.companion[key]??'').slice(0,120)])):null,filter_sync,presets:['live_character','latest_save','game_guide','character_import','current_peer','reference_only','listing_compare','catalog_verify',...brain_tasks.map(task_name=>'brain_'+task_name)]});
   const command=input_data.companion?await read_companion('companion_request'):null;
   return json({ok:true,command:command&&command.expires>Date.now()&&command.id!==input_data.companion.ack?command:null});
  }
  if(url.pathname==='/api/pob/runner/claim'){
   const available_rows=await env.DB.prepare("SELECT owner,id,value FROM records WHERE kind=? AND json_extract(value,'$.status') IN ('queued','running') ORDER BY json_extract(value,'$.created_at') LIMIT 100").bind(job_kind).all();
   for(const available_row of available_rows.results){
    const job_data=JSON.parse(available_row.value);
    if(job_data.status!=='queued'&&!(job_data.status==='running'&&Date.parse(job_data.lease_until)<Date.now()))continue;
    if(['season_meta','brain_sleeper'].includes(job_data.preset)){await put_queue_record(env,available_row.owner,job_kind,available_row.id,{...job_data,status:'failed',error:'赛季生态采集已停用。',finished_at:new Date().toISOString()});continue;}
    if(job_data.attempts>=2){
     await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify({...job_data,status:'failed',error:'计算超时或服务中断，请重新提交'}),available_row.owner,job_kind,available_row.id,available_row.value).run();continue;
    }
    const claimed_job={...job_data,status:'running',attempts:job_data.attempts+1,lease_token:crypto.randomUUID(),lease_until:new Date(Date.now()+20*60000).toISOString(),started_at:new Date().toISOString()};
    const claim_result=await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify(claimed_job),available_row.owner,job_kind,available_row.id,available_row.value).run();
    if(claim_result.meta.changes)return json({job:{...claimed_job,owner:available_row.owner}});
   }
   return json({job:null});
  }
  if(url.pathname==='/api/pob/runner/finish'){
   const job_row=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(input_data.owner,job_kind,input_data.record_id).first();
   if(!job_row)return json({error:'任务不存在'},404);
   const job_data=JSON.parse(job_row.value);
   if(job_data.job_id!==input_data.job_id||job_data.lease_token!==input_data.lease_token)return json({error:'任务租约已变化'},409);
   if(job_data.status==='succeeded'||job_data.status==='failed')return json({ok:true});
   if(job_data.status!=='running'||Date.parse(job_data.lease_until)<Date.now())return json({error:'任务租约已过期'},409);
   if(job_data.preset==='unique_lab'){
    const result=input_data.error?null:input_data.report;
    if(!input_data.error&&(!result||result.name!==job_data.name||result.base!==job_data.base||result.league!==job_data.league||
      result.character!=='example_exile'||!result.before||!Array.isArray(result.rows)||!result.rows.length||result.xml))return json({error:'试算结果与任务不符'},409);
    const finished={...job_data,status:result?'succeeded':'failed',finished_at:new Date().toISOString(),result,error:result?null:String(input_data.error).slice(0,250)};
    const saved=await env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?').bind(JSON.stringify(finished),input_data.owner,job_kind,input_data.record_id,job_row.value).run();
    return saved.meta.changes?json({ok:true}):json({error:'任务已更新'},409);
   }
   if(job_data.preset==='game_guide'){
    const installed_file=input_data.installed_file;
    if(!input_data.error&&!/^Atlas_[a-f0-9]{20}\.build$/.test(installed_file))return json({error:'缺少安装确认'},400);
    const {build_code,...guide_job}=job_data;
    await put_queue_record(env,input_data.owner,job_kind,input_data.record_id,{...guide_job,status:input_data.error?'failed':'succeeded',error:input_data.error?String(input_data.error).slice(0,200):null,installed_file:input_data.error?null:installed_file,finished_at:new Date().toISOString()});
    return json({ok:true});
   }
   const report_data=input_data.report;
   const brain_mode=job_data.preset.startsWith('brain_');
   const meta_mode=job_data.preset==='season_meta';
   if(meta_mode&&report_data){if(report_data.report_type!=='season_meta_analysis'||report_data.league!==job_data.league||report_data.schema_version!==1||!Number.isFinite(Date.parse(report_data.generated_at)))return json({error:'赛季报告无效'},400);try{validate_meta_snapshot(report_data.snapshot);if(report_data.snapshot.league!==job_data.league||report_data.snapshot.acquisition!=='automatic_local_codex')throw new Error();}catch{return json({error:'赛季快照无效'},400);}}
   if(report_data&&!meta_mode&&(report_data.schema_version!==1||report_data.league!==job_data.league||!Number.isFinite(Date.parse(report_data.generated_at))||(brain_mode?(report_data.report_type!=='brain_tool_result'||report_data.task!==job_data.preset.slice(6)||report_data.status!=='completed'||!report_data.data):(report_data.report_type!=='pob_upgrade_analysis'||!Array.isArray(report_data.candidates)||!Array.isArray(report_data.warnings)||!report_data.baseline||!/^[a-f0-9]{64}$/.test(report_data.build_hash)))))return json({error:'报告无效'},400);
   if(report_data&&job_data.preset==='catalog_verify'&&(report_data.analysis_mode!=='catalog_verify'||report_data.catalog_evidence?.catalog_id!==job_data.catalog_id||report_data.catalog_evidence?.stage!==job_data.stage))return json({error:'报告与任务构筑或阶段不符'},400);
   if(!report_data&&!input_data.error)return json({error:'缺少计算结果'},400);
   const report_id=report_data?'auto-'+job_data.preset+'-'+job_data.job_id:null;
   const finished_job={...job_data,status:report_data?'succeeded':'failed',finished_at:new Date().toISOString(),report_id,error:report_data?null:String(input_data.error).slice(0,400),cache_hit:input_data.cache_hit===true};
   const operations=[];
   if(report_data)operations.push(env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value').bind(input_data.owner,meta_mode?'meta_snapshot':brain_mode?'brain_result':'analysis',report_id,JSON.stringify(meta_mode?report_data.snapshot:report_data)));
   delete finished_job.craft_batch;
   if(job_data.preset==='character_import')delete finished_job.build_code;
   operations.push(env.DB.prepare('UPDATE records SET value=? WHERE owner=? AND kind=? AND id=?').bind(JSON.stringify(finished_job),input_data.owner,job_kind,input_data.record_id));
   await env.DB.batch(operations);
   return json({ok:true,report_id});
  }
  return json({error:'接口不存在'},404);
 }catch(error){console.error('PoB queue failure',error.message);return json({error:'任务请求失败，请检查参数或稍后重试'},400);}
}
