import {collect_guarded,fill_missing,collection_health} from './market-health.js';
import {farm_evidence} from './farm-evidence.js';
import {serve_database} from './item-database.js';
import {season_guides,guide_active} from './season-guides.js';
import {validate_meta_snapshot} from './public/season-meta.js';
import {boss_record} from './atlas/src/lib/boss_records.mjs';
import {boss_evidence} from './boss-evidence.js';
import {craft_exchange} from './craft-exchange.js';
import boss_catalog from './atlas/src/lib/boss_catalog.json' with {type:'json'};
const upstream = 'https://poe.ninja/poe2/api/economy/';
const exchange = 'Currency Fragments Abyss UncutGems LineageSupportGems Essences SoulCores Idols Runes Ritual Expedition Delirium Breach Verisium Forgemarks'.split(' ');
const stash = 'UniqueWeapons UniqueArmours UniqueAccessories UniqueFlasks UniqueCharms UniqueJewels UniqueSanctumRelics UniqueTablets PrecursorTablets'.split(' ');
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (data,status=200) => Response.json(data,{status,headers});
const inflight = new Map();

async function fetchMarket(url, env, context, retry=false) {
  let cache;
  const key = new Request(url.href);
  // Hosting may disable the Cache API. Caching must never block live data.
  try {
    cache = globalThis.caches?.default;
    const cache_hit = !retry&&await cache?.match(key);
    if (cache_hit) return json(await cache_hit.json());
  } catch {
    cache = undefined;
  }
  if (inflight.has(url.href)) return json(await inflight.get(url.href));
  const fetchData = async () => {
    const response = await fetch(url, {
      headers:{Accept:'application/json','User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'},
      cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':retry?0:300,'400-599':0}},
      signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error('行情来源返回 HTTP '+response.status);
    const data = await response.json();
    if (!Array.isArray(data) && !Array.isArray(data?.lines)) throw new Error('行情来源返回了未知格式');
    const result = {data, fetchedAt:new Date().toISOString()};
    if (cache) context.waitUntil(Promise.resolve().then(()=>cache.put(key,Response.json(result,{headers:{'Cache-Control':'public, max-age=300'}}))).catch(()=>{}));
    return result;
  };
  const pending = fetchData();
  inflight.set(url.href,pending);
  try {return json(await pending);}
  finally {inflight.delete(url.href);}
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if(url.pathname==='/api/item-db'&&request.method==='GET')return serve_database(env,url);
    if(url.pathname==='/api/craft-exchange'){
      const league=url.searchParams.get('league');
      if(request.method!=='GET'||!league||league.length>100)return json({error:'请指定赛季'},400);
      try{return json(await craft_exchange(league))}
      catch{return json({error:'官方小时成交暂不可用'},503)}
    }
    if(url.pathname==='/api/jewel-prices'){
      const league=url.searchParams.get('league'),variant=url.searchParams.get('variant');
      if(request.method!=='GET'||!league||league.length>90||!['unidentified','standard','corrupted'].includes(variant))return json({error:'参数无效'},400);
      try{return json(await jewel_prices(env,league,variant))}
      catch{return json({error:'珠宝行情暂不可用'},503)}
    }
    if(url.pathname==='/api/boss-records'){
      const visitor=request.headers.get('oai-authenticated-user-id')
      if(!visitor)return json({error:'请先登录'},401)
      const league=url.searchParams.get('league')
      if(!league||league.length>100)return json({error:'请选择赛季'},400)
      const owner='__private_boss:'+visitor,kind='run_totals_v1'
      try{
       if(request.method==='GET'){
        const rows=await env.DB.prepare("SELECT value FROM records WHERE owner=? AND kind=? AND json_extract(value,'$.league')=? ORDER BY json_extract(value,'$.updated') DESC").bind(owner,kind,league).all()
        return json({league,records:rows.results.map(row=>JSON.parse(row.value))})
       }
       if(request.method!=='PUT')return json({error:'方法不可用'},405)
       if(request.headers.get('origin')!==url.origin)return json({error:'来源无效'},403)
       if(Number(request.headers.get('content-length'))>8192)return json({error:'记录过长'},413)
       const body=await request.json().catch(()=>null)
       let next
       try{next=boss_record(boss_catalog.find(boss=>boss.key===body?.key),league,body)}catch(error){return json({error:error.message},400)}
       const id=JSON.stringify([league,next.key,next.patch,next.tier])
       next.updated=Date.now()
       next.revision=crypto.randomUUID()
       const saved=await env.DB.prepare("INSERT INTO records(owner,kind,id,value) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE json_extract(records.value,'$.revision')=?").bind(owner,kind,id,JSON.stringify(next),String(body.revision||'')).run()
       return saved.meta.changes?json(next):json({error:'记录已在其他窗口更新，请刷新页面再核对总数'},409)
      }catch{return json({error:'记录读写失败，请稍后重试'},503)}
    }
    if(url.pathname==='/api/boss-evidence'){
      if(request.method!=='GET')return json({error:'方法不可用'},405);
      try{
        if(url.searchParams.get('scope')==='cached'){
          const rows=await env.DB.prepare("SELECT kind,id,value FROM records WHERE owner=? AND kind IN ('public_v2','local_v1')").bind('__boss_reference').all()
          const saved=new Map(rows.results.map(row=>[row.kind+':'+row.id,JSON.parse(row.value)]))
          const entries={}
          for(const boss of boss_catalog){
           const source=saved.get('public_v2:'+boss.key)
           if(!source)continue
           const mirror=saved.get('local_v1:'+boss.key)
           const use_mirror=mirror?.wiki_at>(source.wiki_at||0)&&Date.now()-mirror.wiki_at<48*3600000
           entries[boss.key]={checked:source.checked,tab_count:source.tab_count,matched_tabs:source.matched_tabs,failed_tabs:source.failed_tabs,samples_at:source.samples_at,tracked:source.tracked,track_at:source.track_at,missing:source.missing,
             names:use_mirror?mirror.names:source.names,wiki_at:use_mirror?mirror.wiki_at:source.wiki_at}
          }
          return json({entries})
        }
        const result=await boss_evidence(env,boss_catalog,url.searchParams.get('key'));
        if(!result)return json({error:'无对应资料'},404);
        const mirror=await read_filter_record(env,'__boss_reference','local_v1',url.searchParams.get('key'));
        if(mirror?.wiki_at>(result.wiki_at||0)&&Date.now()-mirror.wiki_at<48*3600000){
          return json({...result,...mirror,via_helper:true,missing:result.missing.filter(name=>name!=='Wiki')});
        }
        return json(result);
      }catch{return json({error:'社区资料暂不可用'},503)}
    }
    if(url.pathname==='/api/build-guides'){
      if(request.method!=='GET')return json({error:'只允许查询攻略'},405);
      try{
        const leagues=(await (await fetchMarket(new URL(upstream+'leagues'),env,context)).json()).data;
        const active=guide_active(leagues);
        if(!active)return json({error:'当前挑战赛季未确认，暂停推荐'},503);
        const packet=await season_guides(env,active,Date.now(),url.searchParams.get('refresh')==='1');
        const trials=await read_trials(env,packet,Date.now());
        return json({...packet,trials,leagues:leagues.map(entry=>entry.id).filter(Boolean)});
      }catch(error){console.error('Build guides',error.message);return json({error:'当前赛季攻略暂时无法核对'},503)}
    }
    if(url.pathname.startsWith('/api/hourly/')){
      try{return await hourly_market(request,env,context,url);}
      catch(error){console.error('Hourly market',error.message);return json({error:'小时行情暂不可用'},503);}
    }
    if(['/api/filter-audio','/api/pob/runner/audio-library','/api/pob/runner/audio-clip'].includes(url.pathname))return filter_audio_api(request,env,url);
    if(url.pathname==='/api/pob/runner/filter-download')return runner_filter_download(request,env);
    if(url.pathname==='/api/base-prices')return base_prices_api(request,env,url);
    if(url.pathname==='/api/economy-filter')return economy_filter_api(request,env,context,url);
    if(url.pathname.startsWith('/api/pob/')){
      const response_data=await pob_jobs(request,env,url);
      if(url.pathname==='/api/pob/runner/heartbeat'&&request.method==='POST'&&response_data.ok){
        context.waitUntil(tick_economy_filters(env,context).catch(()=>{}));
        context.waitUntil(tick_hourly_market(env,context,url).catch(error=>console.error('Hourly trigger',error.message)));
      }
      return response_data;
    }
    if (url.pathname === '/api/leagues' || url.pathname === '/api/market') {
      if (request.method !== 'GET') return json({error:'方法不可用'},405);
      const league = url.searchParams.get('league');
      const type = url.searchParams.get('type');
      const isExchange = exchange.includes(type);
      if (url.pathname === '/api/market' && (!league || league.length > 100 || (!isExchange && !stash.includes(type)))) return json({error:'赛季或分类无效'},400);
      const path = url.pathname === '/api/leagues' ? 'leagues' : isExchange ? 'exchange/current/overview' : 'stash/current/item/overview';
      const api = new URL(upstream+path);
      if (league && type) api.search = 'league='+encodeURIComponent(league)+'&type='+encodeURIComponent(type);
      try {
        const response=await fetchMarket(api,env,context);
        if(url.pathname==='/api/leagues'){
          const result=await response.json();
          return json({...result,active_league:guide_active(result.data),market_categories:[...exchange,...stash]});
        }
        return response;
      }
      catch (error) {return json({error:error.message},502);}
    }
    if(url.pathname==='/api/farm-evidence'){
      if(request.method!=='GET')return json({error:'方法不可用'},405);
      try{
        const active=guide_active((await (await fetchMarket(new URL(upstream+'leagues'),env,context)).json()).data);
        if(!active)return json({error:'暂无法核定当前赛季'},503);
        if(active!==url.searchParams.get('league'))return json({unsupported:true,active});
        return json(await farm_evidence(env,active));
      }catch{return json({error:'无法读取社区样本'},503)}
    }
    if (url.pathname === '/api/atlas-profile') {
      const owner=request.headers.get('oai-authenticated-user-id');
      if(!owner)return json({error:'请先登录'},401);
      if(request.method!=='GET')return json({error:'方法不可用'},405);
      const league=url.searchParams.get('league');
      if(!league||league.length>100)return json({error:'请选择赛季'},400);
      const row=await env.DB.prepare("SELECT value FROM records WHERE owner=? AND kind='analysis' AND json_extract(value,'$.league')=? AND json_extract(value,'$.analysis_mode')='live_character' ORDER BY julianday(json_extract(value,'$.generated_at')) DESC LIMIT 1").bind(owner,league).first();
      if(!row)return json(null);
      const {build_name,class_name,generated_at,baseline,current_profile,import_gaps,craft_trials,engine_version,sync_check}=JSON.parse(row.value);
      if(url.searchParams.get('craft')==='1')return json({league,generated_at,build_name,engine_version,craft_trials});
      return Response.json({league,build_name,class_name,generated_at,baseline,main_skill:sync_check?.skill,weapon_set:sync_check?.weapon_set,current_profile:{level:current_profile?.level,skill_names:current_profile?.skill_names},import_gaps},{headers:{'Cache-Control':'private, no-store'}});
    }
    if (url.pathname === '/api/records') {
      const owner = request.headers.get('oai-authenticated-user-id');
      if (!owner) return json({error:'请登录 ChatGPT 后再访问个人记录'},401);
      if (!env.DB) return json({error:'记录数据库尚未连接'},503);
      try {
        if (request.method === 'GET') {
          const rows = await env.DB.prepare('SELECT kind, id, value FROM records WHERE owner = ?').bind(owner).all();
          return json(rows.results.map(row=>({kind:row.kind,id:row.id,value:JSON.parse(row.value)})));
        }
        if (request.method !== 'PUT' && request.method !== 'DELETE') return json({error:'方法不可用'},405);
        if (request.headers.get('origin') !== url.origin) return json({error:'请求来源无效'},403);
        const kind = url.searchParams.get('kind');
        const id = url.searchParams.get('id');
        if (!['build','favorite','analysis','meta_snapshot'].includes(kind) || !id || id.length > 450) return json({error:'记录编号无效'},400);
        if (request.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM records WHERE owner=? AND kind=? AND id=?').bind(owner,kind,id).run();
        } else {
          if (Number(request.headers.get('content-length')) > 160000) return json({error:'记录过长'},413);
          const body = await request.text();
          if (body.length > 160000) return json({error:'记录过长'},413);
          let data;
          try {data=JSON.parse(body);} catch {return json({error:'记录格式无效'},400);}
          if (!data || typeof data !== 'object' || Array.isArray(data)) return json({error:'记录格式无效'},400);
          if(kind==='meta_snapshot'){try{validate_meta_snapshot(data);}catch(validation_error){return json({error:validation_error.message},400);}}
          await env.DB.prepare('INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value').bind(owner,kind,id,JSON.stringify(data)).run();
        }
        return json({ok:true});
      } catch (error) {
        console.error('Record storage failure',error.message);
        return json({error:'个人记录暂时无法读取或保存'},503);
      }
    }
    const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!Object.hasOwn(assets,path)) return new Response('Not found',{status:404,headers});
    if(path.endsWith('.mp3'))return new Response(Uint8Array.from(atob(assets[path]),char=>char.charCodeAt(0)),{headers:{...headers,'Content-Type':'audio/mpeg','Cache-Control':'private, max-age=86400'}});
    return new Response(assets[path],{headers:{...headers,'Content-Type':({js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',filter:'text/plain'}[path.split('.').pop()]||'text/plain')+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; media-src 'self' blob:; img-src 'self' https://assets.poe.ninja https://poe.ninja https://web.poecdn.com data:; style-src 'self'"+(path==='atlas.html'?" 'unsafe-inline'":"")+"; base-uri 'none'; object-src 'none'; form-action 'self'"}});
  }
};

async function filter_audio_api(request,env,url){
 const runner_mode=url.pathname.startsWith('/api/pob/');
 const user_id=request.headers.get('oai-authenticated-user-id');
 if(runner_mode){
  if(request.method!=='POST'||!await runner_authorized(request,env))return json({error:'认证失败'},401);
 }else if(!user_id||request.method!=='GET'&&request.headers.get('origin')!==url.origin)return json({error:'请重新登录'},403);
 const owner_key='audio:'+user_id;
 const library_key='__atlas_sounds';
 const clip_id=url.searchParams.get('clip');
 if(clip_id||url.pathname.endsWith('/audio-clip')){
  const sound_id=runner_mode?(await request.json()).id:clip_id;
  if(!/^[a-f0-9]{64}$/.test(sound_id))return json({error:'无效音效'},400);
  const clip=await read_filter_record(env,library_key,'clip',sound_id);
  if(!clip)return json({error:'找不到音效'},404);
  return runner_mode?json(clip):new Response(Uint8Array.from(atob(clip.data),c=>c.charCodeAt(0)),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, max-age=86400'}});
 }
 if(request.method==='POST'){
  if(Number(request.headers.get('content-length'))>710000)return json({error:'文件过大'},413);
  const {name,data}=await request.json();
  if(typeof name!=='string'||!name.trim()||typeof data!=='string'||data.length>699052||!/^[a-zA-Z0-9+/]+=*$/.test(data))return json({error:'请选择不超过 512 KB 的 MP3'},400);
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
  if(bytes.length>524288||bytes.length<32||!(bytes[0]===255&&(bytes[1]&224)===224||atob(data).startsWith('ID3')))return json({error:'MP3 格式无效'},400);
  const id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  await env.DB.prepare('INSERT OR IGNORE INTO records(owner,kind,id,value) VALUES(?,?,?,?)').bind(library_key,'clip',id,JSON.stringify({name:name.trim().slice(0,60),data})).run();
  return json({id});
 }
 const catalog=(await env.DB.prepare("SELECT id,json_extract(value,'$.name') AS name FROM records WHERE owner=? AND kind='clip' ORDER BY name").bind(library_key).all()).results;
 const saved=await read_filter_record(env,owner_key,'settings','primary');
 if(request.method==='GET')return json({catalog,revision:saved?.revision||'',items:saved?.items||{}});
 if(request.method!=='PUT')return json({error:'无效操作'},405);
 const {base_name,id,volume,revision}=await request.json();
 if(typeof base_name!=='string'||!base_name.trim()||base_name.length>120||/["\r\n]/.test(base_name)||id!==null&&!catalog.some(row=>row.id===id)||!Number.isInteger(volume)||volume<1||volume>300)return json({error:'请检查物品与音量'},400);
 const items={...saved?.items,[base_name]:{id,volume}};
 if(id===null)delete items[base_name];
 const next_data={items,revision:crypto.randomUUID()};
 const change=await env.DB.prepare("INSERT INTO records(owner,kind,id,value) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE json_extract(records.value,'$.revision')=?").bind(owner_key,'settings','primary',JSON.stringify(next_data),revision||'').run();
 return change.meta.changes?json(next_data):json({error:'其他窗口已修改，请刷新页面'},409);
}

function hourly_rows(type,book){
 const data=book.data,unit=data.core?.primary;
 if(!unit||!data.lines?.length||Date.parse(book.fetchedAt)>Date.now()+60000||!(Date.now()-Date.parse(book.fetchedAt)<3600000))return [];
 const metadata=new Map([...(data.core.items||[]),...(data.items||[])].map(item=>[item.id,item.name]));
 const listings=stash.includes(type);
 const rows=new Map();
 for(const line of data.lines){
  const id=String((listings?line.detailsId??line.itemId??line.id:line.id)??'');
  if(!id||!Number.isFinite(line.primaryValue)||line.primaryValue<=0)continue;
  const identity=JSON.stringify([id,line.baseType||'',line.variant||'',line.corrupted??null,unit]);
  const activity=listings?line.listingCount:line.volumePrimaryValue;
  const low=Number.isFinite(activity)?activity<(listings?5:10):null;
  rows.set(identity,{identity,id,name:line.name||metadata.get(line.id)||id,base:line.baseType,unit,price:line.primaryValue,activity,low});
 }
 return [...rows.values()];
}
// Historical comparisons are denominated in EX at the time of each observation.
function hourly_ex_value(price,unit,fx,time,id){
 if(!Number.isFinite(price)||price<=0||!Number.isFinite(time))return null
 if(unit==='exalted'||id==='exalted')return id==='exalted'?1:price
 if(!fx||fx.unit!==unit||!Number.isFinite(fx.price)||fx.price<=0||Math.abs(time-fx.time)>1800000)return null
 return price/fx.price
}
async function price_windows(db,owner,league,hour,leaders=false,today=false){
 const status=await db.prepare("SELECT value FROM records WHERE owner=? AND kind='hourly_status' AND id='latest'").bind(owner).first()
 const latest=status&&JSON.parse(status.value)
 if(!latest||latest.league!==league||!Number.isInteger(latest.hour)||latest.hour>hour||hour-latest.hour>1||Date.now()-latest.time>5400000)return {league,rows:[]}
 const ages=[0,1,4,24]
 const windows=ages.slice(1).map(hours=>({hours,weak:0,eligible:0,unpaired:0,groups:[[],[],[],[]]}))
 const metadata=new Map()
 const ids=ages.map(age=>String(latest.hour-age))
 const records=(await db.prepare("SELECT kind,id,value FROM records WHERE owner=? AND id IN (?,?,?,?)").bind(owner,...ids).all()).results
 const rates=new Map()
 for(const record of records){
  if(record.kind!=='Currency')continue
  const book=JSON.parse(record.value)
  rates.set(record.id,{...book.rows.find(row=>row.id==='exalted'),time:book.time})
 }
 const index=new Map()
 for(const record of records){
  const book=JSON.parse(record.value),slot=ids.indexOf(record.id)
  if(slot<0||!Number.isFinite(book.time)||Math.abs(book.time-Number(record.id)*3600000)>3600000)continue
  if(slot===0&&(Date.now()-book.time>5400000||book.time>Date.now()+60000))continue
  for(const item of book.rows){
   const value=hourly_ex_value(item.price,item.unit,rates.get(record.id),book.time,record.kind==='Currency'?item.id:null)
   if(!value)continue
   const key=JSON.stringify([record.kind,item.identity])
   if((leaders||today)&&!slot)metadata.set(key,{type:record.kind,name:item.name,base:item.base,identity:item.identity})
   if(!index.has(key))index.set(key,[])
   index.get(key)[slot]={value,time:book.time,weak:item.low!==false}
  }
 }
 const rows=[]
 for(const [key,series] of index){
  const current=series[0]
  if(!current)continue
  const changes=ages.slice(1).map((age,i)=>{
   const old=series[i+1]
   const window_row=windows[i]
   if(!old||Math.abs(current.time-old.time-age*3600000)>1200000){window_row.unpaired++;return null}
   const change=Number((100*(current.value/old.value-1)).toFixed(4)),weak=old.weak||current.weak
   if(leaders){
    if(weak)window_row.weak++
    else{
     window_row.eligible++
     if(change){
      const item=metadata.get(key)
      const group=(stash.includes(item.type)?2:0)+(change<0?1:0)
      window_row.groups[group].push({...item,change,price:current.value,previous:old.value,time:current.time,start:old.time})
     }
    }
   }
   if(today)return weak?null:[change,old.value,old.time]
   return [change,weak]
  })
  if(today){
   if(changes.some(Boolean))rows.push({...metadata.get(key),time:current.time,price:current.value,changes})
  }else rows.push([key,changes,current.time])
 }
 if(leaders){
  for(const window_row of windows)window_row.groups=window_row.groups.map(group=>group.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)||a.name.localeCompare(b.name)).slice(0,5))
  return {league,time:latest.time,total:latest.count,priced:metadata.size,windows}
 }
 if(today)return {league,time:latest.time,hours:ages.slice(1),items:rows,priced:metadata.size,total:latest.count}
 return {league,time:latest.time,rows}
}
async function hourly_ex_history(db,owner,league,type,identity,hour){
 const query="SELECT r.id AS hour,json_extract(r.value,'$.time') AS time,json_extract(j.value,'$.price') AS price,json_extract(j.value,'$.unit') AS unit,json_extract(j.value,'$.id') AS item_id FROM records r,json_each(r.value,'$.rows') j WHERE r.owner=? AND r.kind=? AND r.id BETWEEN ? AND ? AND "
 const from=String(hour-47),to=String(hour)
 const [rates,prices]=await db.batch([
  db.prepare(query+"json_extract(j.value,'$.id')='exalted'").bind(owner,'Currency',from,to),
  db.prepare(query+"json_extract(j.value,'$.identity')=? ORDER BY r.id").bind(owner,type,from,to,identity)
 ])
 const fx=new Map(rates.results.map(row=>[row.hour,row]))
 const rows=prices.results.flatMap(row=>{
  const value=hourly_ex_value(row.price,row.unit,fx.get(row.hour),row.time,type==='Currency'?row.item_id:null)
  return value?[{time:row.time,value}]:[]
 })
 return {league,type,identity,rows}
}

async function hourly_market(request,env,context,url,trigger='schedule'){
 const action=url.pathname.slice('/api/hourly/'.length);
 const hour=Math.floor(Date.now()/3600000),types=[...exchange,...stash];
 const league=url.searchParams.get('league')||'';
 const db=env.DB;
 if(action==='collect'){
  if(request.method!=='POST'||request.headers.get('x-atlas-job')!=='market-hour'||request.headers.has('origin'))return json({error:'仅限站点定时任务'},403);
  return json(await collect_guarded(db,hour,trigger,async run=>{
  run.types=types
  let leagues
  for(let attempt=0;attempt<2;attempt++){
   try{
    leagues=(await (await fetchMarket(new URL(upstream+'leagues'),env,context,attempt>0)).json()).data
    if(Array.isArray(leagues)&&leagues.length)break
   }catch(error){if(attempt||/HTTP (401|403|429)/.test(error.message))throw error}
  }
  const active=leagues?.find(row=>row.id&&!/^(HC |Hardcore|Standard|Early Access|SSF )/i.test(row.id))?.id
  if(!active)throw Error('league')
  run.league=active
  run.phase='read'
  const owner='__market:'+active
  const get_status=async()=>{const row=await db.prepare("SELECT value FROM records WHERE owner=? AND kind='hourly_status' AND id='latest'").bind(owner).first();return row?JSON.parse(row.value):null}
  const done=await get_status()
  const current=(await db.prepare("SELECT kind,value FROM records WHERE owner=? AND id=?").bind(owner,String(hour)).all()).results
  const books=new Map(current.filter(row=>types.includes(row.kind)).map(row=>[row.kind,JSON.parse(row.value)]))
  if(done?.hour===hour&&!done.missing.length&&books.size===types.length)return {...done,existing:true,flags:undefined,thin:undefined,alerts:undefined}
  const prior=(await db.prepare("SELECT kind,value FROM records WHERE owner=? AND id=?").bind(owner,String(hour-1)).all()).results
  const filter_batch={league:active,hour,snapshots:{}}
  await fill_missing(db,owner,run,books,types,async(type,round)=>{
   const source=new URL(upstream+(exchange.includes(type)?'exchange/current/overview':'stash/current/item/overview'))
   source.search='league='+encodeURIComponent(active)+'&type='+type
   const book=await (await fetchMarket(source,env,context,round>0)).json()
   if([book,book.data,book.data?.core].some(entry=>entry?.league&&entry.league!==active))throw Error('wrong_league')
   const rows=hourly_rows(type,book)
   filter_batch.snapshots[type]={...book,league:active}
   return {time:Date.parse(book.fetchedAt),rows}
  })
  run.phase='verify'
  const stored=(await db.prepare('SELECT kind FROM records WHERE owner=? AND id=?').bind(owner,String(hour)).all()).results
  const keys=new Set(stored.map(row=>row.kind))
  for(const key of books.keys())if(!keys.has(key))throw Error('unconfirmed write')
  const writes=[]
  const alerts=[],thin=[],flags={};
  let count=0,compared=0,unknown=0;
  for(const [type,book] of books){
   const old=prior.find(row=>row.kind===type);
   const previous=old?JSON.parse(old.value):null;
   const gap=book.time-previous?.time;
   const prices=new Map((gap>=2700000&&gap<=4500000?previous.rows:[]).map(row=>[row.identity,row]));
   for(const row of book.rows){
    count++;
    const prev=prices.get(row.identity);
    const change=prev?100*(row.price/prev.price-1):null;
    if(prev)compared++;
    const spike=change!==null&&Math.abs(change)>=19.999999;
    const item={type,name:row.name,base:row.base,activity:row.activity,price:row.price,unit:row.unit,change,low:row.low};
    if(row.low)thin.push(item);
    if(row.low===null)unknown++;
    if(spike)alerts.push({...item,weak:row.low!==false||prev.low!==false});
    if(spike||row.low)flags[JSON.stringify([type,row.identity])]=[row.low,spike?change:null,spike&&prev.low!==false];
   }
  }
  alerts.sort((a,b)=>Number(a.weak)-Number(b.weak)||Math.abs(b.change)-Math.abs(a.change));
  const status={league:active,hour,time:Date.now(),count,compared,unknown,missing:types.filter(type=>!books.has(type)),alert_count:alerts.length,thin_count:thin.length,alerts:alerts.slice(0,20),thin:thin.slice(0,20),flags};
  if(!count)throw Error('empty')
  if(Math.floor(Date.now()/3600000)!==hour)throw Error('boundary')
  writes.push(db.prepare("DELETE FROM records WHERE owner=? AND id < ? AND kind!='hourly_status'").bind(owner,String(hour-719)))
  writes.push(db.prepare("INSERT INTO records(owner,kind,id,value) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE json_extract(records.value,'$.hour')<=?").bind(owner,'hourly_status','latest',JSON.stringify(status),hour))
  await db.batch(writes)
  const saved=await get_status()
  if(saved?.hour!==hour||saved.count!==count||saved.time!==status.time)throw Error('status mismatch')
  if(context?.waitUntil&&Object.keys(filter_batch.snapshots).length){
   context.waitUntil(tick_economy_filters(env,context,filter_batch).catch(error=>console.error('Hourly filter audit',error.message)))
  }
  if(!current.length&&context?.waitUntil){
   const guide_league=guide_active(leagues)
   if(guide_league){
    context.waitUntil(farm_evidence(env,guide_league).catch(error=>console.error('Farm evidence',error.message)))
    context.waitUntil(season_guides(env,guide_league).catch(error=>console.error('Season guides',error.message)))
   }
   const available_bosses=boss_catalog.filter(row=>row.names.length)
   context.waitUntil(boss_evidence(env,boss_catalog,available_bosses[hour%available_bosses.length].key).catch(()=>{}))
   context.waitUntil(jewel_prices(env,active,['unidentified','standard','corrupted'][hour%3]).catch(()=>{}))
  }
  return {...status,existing:false,flags:undefined,thin:undefined,alerts:undefined}
  }))
 }
 if(!league||league.length>100||request.method!=='GET')return json({error:'无效赛季'},400);
 const owner='__market:'+league;
 if(action==='health'){
  if(context?.waitUntil)context.waitUntil(tick_hourly_market(env,context,url,'dashboard').catch(error=>console.error('Hourly dashboard',error.message)))
  return json(await collection_health(db,league,types))
 }
 if(action==='windows')return json(await price_windows(db,owner,league,hour,url.searchParams.get('format')==='leaders',url.searchParams.get('format')==='today'));
 if(action==='status')return json(await read_filter_record(env,owner,'hourly_status','latest')||{});
 const type=url.searchParams.get('type'),identity=url.searchParams.get('identity');
 if(action!=='history'||!types.includes(type)||!identity||identity.length>1000)return json({error:'参数无效'},400);
 if(url.searchParams.get('format')==='ex')return json(await hourly_ex_history(db,owner,league,type,identity,hour));
 const result=await db.prepare("SELECT json_extract(r.value,'$.time') AS time,json_extract(j.value,'$.price') AS value FROM records r,json_each(r.value,'$.rows') j WHERE r.owner=? AND r.kind=? AND r.id>=? AND json_extract(j.value,'$.identity')=? ORDER BY r.id").bind(owner,type,String(hour-719),identity).all();
 return json(result.results);
}

async function tick_hourly_market(env,context,url,trigger='helper'){
 if(Date.now()%3600000<1200000||!env.DB)return
 const target=new URL('/api/hourly/collect',url)
 await hourly_market(new Request(target,{method:'POST',headers:{'x-atlas-job':'market-hour'}}),env,context,target,trigger)
}
