const upstream = 'https://poe.ninja/poe2/api/economy/';
const exchange = 'Currency Fragments Abyss UncutGems LineageSupportGems Essences SoulCores Idols Runes Ritual Expedition Delirium Breach Verisium'.split(' ');
const stash = 'UniqueWeapons UniqueArmours UniqueAccessories UniqueFlasks UniqueCharms UniqueJewels UniqueSanctumRelics UniqueTablets PrecursorTablets'.split(' ');
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (data,status=200) => Response.json(data,{status,headers});
const inflight = new Map();

async function fetchMarket(url, env, context) {
  const cache = globalThis.caches?.default;
  const key = new Request(url.href);
  const hit = await cache?.match(key);
  if (hit) return json(await hit.json());
  if (inflight.has(url.href)) return json(await inflight.get(url.href));
  const fetchData = async () => {
    const response = await fetch(url, {
      headers:{Accept:'application/json','User-Agent':'PoE2-Market-Atlas/1.0 (+https://poe2-market-atlas.optimistichamster9.chatgpt.site)'},
      cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':300,'400-599':0}},
      signal:AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error('行情来源返回 HTTP '+response.status);
    const data = await response.json();
    if (!Array.isArray(data) && !Array.isArray(data?.lines)) throw new Error('行情来源返回了未知格式');
    const result = {data, fetchedAt:new Date().toISOString()};
    if (cache) context.waitUntil(cache.put(key,Response.json(result,{headers:{'Cache-Control':'public, max-age=300'}})).catch(()=>{}));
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
    if (url.pathname === '/api/leagues' || url.pathname === '/api/market') {
      if (request.method !== 'GET') return json({error:'方法不可用'},405);
      const league = url.searchParams.get('league');
      const type = url.searchParams.get('type');
      const isExchange = exchange.includes(type);
      if (url.pathname === '/api/market' && (!league || league.length > 100 || (!isExchange && !stash.includes(type)))) return json({error:'赛季或分类无效'},400);
      const path = url.pathname === '/api/leagues' ? 'leagues' : isExchange ? 'exchange/current/overview' : 'stash/current/item/overview';
      const api = new URL(upstream+path);
      if (league && type) api.search = 'league='+encodeURIComponent(league)+'&type='+encodeURIComponent(type);
      try {return await fetchMarket(api,env,context);}
      catch (error) {return json({error:error.message},502);}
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
        if (!['build','favorite'].includes(kind) || !id || id.length > 450) return json({error:'记录编号无效'},400);
        if (request.method === 'DELETE') {
          await env.DB.prepare('DELETE FROM records WHERE owner=? AND kind=? AND id=?').bind(owner,kind,id).run();
        } else {
          if (Number(request.headers.get('content-length')) > 160000) return json({error:'记录过长'},413);
          const body = await request.text();
          if (body.length > 160000) return json({error:'记录过长'},413);
          let data;
          try {data=JSON.parse(body);} catch {return json({error:'记录格式无效'},400);}
          if (!data || typeof data !== 'object' || Array.isArray(data)) return json({error:'记录格式无效'},400);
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
    return new Response(assets[path],{headers:{...headers,'Content-Type':{'index.html':'text/html','style.css':'text/css','app.js':'text/javascript'}[path]+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; img-src 'self' https://poe.ninja https://web.poecdn.com data:; style-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'"}});
  }
};
