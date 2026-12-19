import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';

test('season and market data remain available when cache access fails', async () => {
  const original_cache = Object.getOwnPropertyDescriptor(globalThis, 'caches');
  const original_fetch = globalThis.fetch;
  const season_data = [{id:'test-league',name:'Test league'}];
  const market_data = {lines:[{id:'divine',primaryValue:1}]};
  const cache_cases = [
    {get default(){throw new Error('This Worker is not permitted to access the default cache.');}},
    {default:{async match(){throw new Error('Cache read unavailable');}}},
    {default:{async match(){},async put(){throw new Error('Cache write unavailable');}}},
    {default:{async match(){},put(){throw new Error('Cache write unavailable');}}},
  ];
  try {
    globalThis.fetch = async upstream_url => Response.json(upstream_url.pathname.endsWith('/leagues') ? season_data : market_data);
    for (const cache_case of cache_cases) {
      Object.defineProperty(globalThis,'caches',{value:cache_case,configurable:true});
      for (const [request_path,expected_data] of [
        ['/api/leagues',season_data],
        ['/api/market?league=test-league&type=Forgemarks',market_data],
        ['/api/market?league=test-league&type=Currency',market_data],
      ]) {
        const pending_tasks = [];
        const response = await worker.fetch(new Request('https://test.invalid'+request_path),{}, {waitUntil(pending_task){pending_tasks.push(pending_task);}});
        assert.equal(response.status,200);
        const packet=await response.json();
        assert.deepEqual(packet.data,expected_data);
        if(request_path==='/api/leagues')assert.ok(packet.market_categories.includes('Forgemarks'));
        await Promise.all(pending_tasks);
      }
    }
  } finally {
    globalThis.fetch = original_fetch;
    if(original_cache) Object.defineProperty(globalThis,'caches',original_cache);
    else delete globalThis.caches;
  }
});
test('database and Brain ES modules are served as JavaScript',async()=>{
 const paths=['affix-search.js','db-reader.js','brain-tools.js','database.js','other-module.js']
 const old_assets=Object.getOwnPropertyDescriptor(globalThis,'assets')
 try{
  globalThis.assets=Object.fromEntries(paths.map(path=>[path,'export {}']))
  for(const path of paths){
   const response=await worker.fetch(new Request('https://site.test/'+path),{})
   assert.equal(response.status,200)
   assert.match(response.headers.get('Content-Type'),/^text\/javascript/)
  }
 }finally{
  if(old_assets)Object.defineProperty(globalThis,'assets',old_assets)
  else delete globalThis.assets
 }
})

test('cloud windows compare the same item in historical EX, ignoring missing hours',async()=>{
 const time=Date.now(),hour=Math.floor(time/3600000),league='Example'
 const records=[0,1,24].flatMap(age=>['Essences','Currency'].map(kind=>{
  const currency=kind==='Currency'
  const price=currency?(age===1?.01:.005):1
  const row={price,unit:'divine',id:currency?'exalted':'essence',identity:'key',low:age===24}
  return {kind,id:String(hour-age),value:JSON.stringify({time:time-age*3600000,rows:[row]})}
 }))
 const env={DB:{prepare(){return {bind(owner){assert.equal(owner,'__market:Example');return {
  first:async()=>({value:JSON.stringify({time,hour,league})}),all:async()=>({results:records})
 }}}}}}
 const reply=await worker.fetch(new Request('https://test.local/api/hourly/windows?league=Example'),env,{})
 const packet=await reply.json()
 assert.deepEqual(packet.rows.find(row=>row[0]===JSON.stringify(['Essences','key']))[1],[[100,false],null,[0,true]])
 const today=await (await worker.fetch(new Request('https://test.local/api/hourly/windows?league=Example&format=today'),env,{})).json()
 assert.deepEqual(today.hours,[1,4,24])
 const material=today.items.find(item=>item.type==='Essences')
 assert.equal(material.price,200)
 assert.deepEqual(material.changes,[[100,100,time-3600000],null,null])
})

import {collect_guarded,fill_missing,health_summary} from './market-health.js'
test('transient categories retry alone, current successes stay, limits and wrong seasons stop',async()=>{
 const started=Date.now(),hour=Math.floor(started/3600000)
 const run={hour,started,errors:{},retried:[]},calls=[],stored=[]
 const db={prepare:()=>({bind:(_,type)=>type}),batch:async rows=>stored.push(...rows)}
 const books=new Map([['saved',{}]])
 await fill_missing(db,'owner',run,books,['saved','ok','empty','timeout','wrong','throttled','old'],async(type,round)=>{
  calls.push(type)
  if(type==='empty'&&!round)return {}
  if(type==='timeout'&&round<2)throw Error('timeout')
  if(type==='wrong')throw Error('wrong_league')
  if(type==='throttled')throw Error('HTTP 429')
  return {time:type==='old'?started-3600000:started,rows:[{}]}
 },async()=>{})
 assert.deepEqual(stored,['ok','empty','timeout'])
 assert.equal(calls.filter(type=>type==='timeout').length,3)
 assert.equal(calls.filter(type=>type==='throttled').length,1)
 assert.equal(calls.includes('saved'),false)
 assert.deepEqual(run.errors,{wrong:'wrong_league',throttled:'blocked',old:'stale'})
})
test('concurrent collectors cannot enter an active lease and completed slots skip heartbeats',async()=>{
 let value=null,entries=0
 const db={prepare:query=>({bind:(...args)=>({first:async()=>value?{value}:null,run:async()=>{
  if(query.startsWith('INSERT')){if(value!==args.at(-1))return {meta:{changes:0}};value=args[3]}
  if(query.startsWith('UPDATE'))value=args[0]
  return {meta:{changes:1}}
 }})})}
 const slot=Math.floor(Date.now()/3600000)
 const job=async run=>{entries++;run.league='L';run.retried=['Currency'];return {missing:[],count:10}}
 const calls=await Promise.all([collect_guarded(db,slot,'schedule',job),collect_guarded(db,slot,'helper',job)])
 assert.ok(calls.some(row=>row.busy))
 assert.equal(entries,1)
 assert.deepEqual(JSON.parse(value).recovered,['Currency'])
 assert.equal((await collect_guarded(db,slot,'dashboard',job)).skipped,true)
})
test('health uses stored category keys, distinguishes skipped, partial and not yet due hours',()=>{
 const now=100*3600000+600000,latest={time:now-3500000,hour:99,count:1,missing:['B']}
 const rows=[{id:'97',kind:'A'},{id:'97',kind:'B'},{id:'99',kind:'A'}]
 const report=health_summary('L',['A','B'],rows,[],latest,now)
 assert.deepEqual(report.slots.map(row=>row.state),['complete','missing','partial','waiting'])
 assert.equal(report.expected,3)
 assert.equal(report.missing_hours,1)
 assert.equal(report.partial_hours,1)
 assert.equal(health_summary('L',['A','B'],rows,[],latest,now+900000).health,'late')
})

test('historical health uses categories scheduled at collection, including pre-journal rollout',()=>{
 const rows=[499282,499283,499284,499285].map(id=>({id,kind:'Currency'}))
 const runs=[{hour:499284,league:'L',types:['Currency']}]
 const summary=health_summary('L',['Currency','Forgemarks'],rows,runs,{hour:499285,count:1,time:499285*3600000},499285*3600000)
 assert.deepEqual(summary.slots.map(row=>row.state),['complete','partial','complete','partial'])
})

test('an outage at the left edge stays in the rolling 48-hour window',()=>{
 const rows=[50,55,100].map(id=>({id,kind:'Currency'}))
 const summary=health_summary('L',['Currency'],rows,[],{count:1,hour:100,time:360000000},360000000)
 assert.equal(summary.slots.length,48)
 assert.equal(summary.slots[0].id,53)
 assert.equal(summary.slots[0].state,'missing')
})

test('cloud movers retain variant identity and actual interval, separate weak and unmatched quotes',async()=>{
 const time=Date.now(),hour=Math.floor(time/3600000),league='Example'
 const records=[0,1,4,24].map(age=>{
  const rows=[['first',age?10:13,false],['other',age?20:5,false],['thin',age?10:100,age===1],['new',3,false]]
   .filter(([name])=>name!=='new'||!age)
   .map(([variant,price,low])=>({name:'One',id:'id',identity:JSON.stringify(['id','base',variant,false,'exalted']),unit:'exalted',price,low}))
  return {kind:'UniqueJewels',id:String(hour-age),value:JSON.stringify({time:time-age*3600000,rows})}
 })
 const env={DB:{prepare(){return {bind(){return {
  first:async()=>({value:JSON.stringify({time,hour,league,count:4})}),all:async()=>({results:records})
 }}}}}}
 const packet=await (await worker.fetch(new Request('https://test.local/api/hourly/windows?league=Example&format=leaders'),env,{})).json()
 const [one,four,day]=packet.windows
 assert.deepEqual([one.eligible,one.weak,one.unpaired],[2,1,1])
 assert.equal(one.groups[2][0].change,30)
 assert.equal(one.groups[3][0].change,-75)
 assert.equal(day.groups[2][0].time-day.groups[2][0].start,86400000)
 assert.equal(four.groups[2][0].identity,JSON.stringify(['id','base','thin',false,'exalted']))
})

test('private boss records require user identity, matching origin and valid totals before database access',async()=>{
 const path='https://test.local/api/boss-records?league=L'
 assert.equal((await worker.fetch(new Request(path),{},{})).status,401)
 const send=origin=>worker.fetch(new Request(path,{method:'PUT',headers:{origin,'oai-authenticated-user-id':'viewer'},body:JSON.stringify({key:'sevira',league:'L'})}),{},{})
 assert.equal((await send('https://other.invalid')).status,403)
 assert.equal((await send('https://test.local')).status,400)
})
