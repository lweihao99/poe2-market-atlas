// Per UTC hour, one writer holds a short lease. Its journal is separate from market snapshots.
const hour_length=3600000
const journal_owner='__market_clock'
const journal_kind='collection_v1'
const current_slot=()=>Math.floor(Date.now()/hour_length)
const sleep_retry=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function read_journal(db,slot){
 const row=await db.prepare("SELECT value FROM records WHERE owner=? AND kind=? AND id=?").bind(journal_owner,journal_kind,String(slot)).first()
 return row?.value??null
}
export async function collect_guarded(db,slot,trigger,execute){
 const raw=await read_journal(db,slot)
 const previous=raw?JSON.parse(raw):{}
 const now=Date.now()
 if(previous.state==='running'&&previous.until>now)return {busy:true,hour:slot,league:previous.league,retry_seconds:Math.ceil((previous.until-now)/1000)}
 if(trigger!=='schedule'&&(previous.state==='complete'||previous.retry>now))return {skipped:true,hour:slot}
 const run={hour:slot,trigger,started:now,until:now+120000,state:'running',attempt:(previous.attempt||0)+1,
  league:previous.league,errors:{},retried:previous.retried||[],recovered:previous.recovered||[],phase:'league'}
 const lock=JSON.stringify(run)
 const claim=await db.prepare("INSERT INTO records(owner,kind,id,value) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE records.value=?")
  .bind(journal_owner,journal_kind,String(slot),lock,raw).run()
 if(!claim.meta.changes)return {busy:true,hour:slot,retry_seconds:30}
 let result
 try{
  result=await execute(run)
  run.state=result.missing.length?'partial':'complete'
  run.recovered=[...new Set([...run.recovered,...run.retried,...(previous.missing||[])])].filter(key=>!result.missing.includes(key))
  run.missing=result.missing
  run.count=result.count
  run.phase='done'
 }catch(error){
  run.state='failed'
  run.reason=error.message==='boundary'?'已跨小时':run.phase==='league'?'赛季读取失败':run.phase==='fetch'?'分类采集失败':'快照写入或核验失败'
  throw error
 }finally{
  run.finished=Date.now()
  run.retry=run.finished+300000
  await db.prepare("UPDATE records SET value=? WHERE owner=? AND kind=? AND id=? AND value=?").bind(JSON.stringify(run),journal_owner,journal_kind,String(slot),lock).run()
  await db.prepare("DELETE FROM records WHERE owner=? AND kind=? AND id<?").bind(journal_owner,journal_kind,String(slot-719)).run()
 }
 return {...result,attempt:run.attempt,recovered:run.recovered}
}
export async function fill_missing(db,owner,run,books,types,load,pause=sleep_retry){
 const slot=run.hour
 let budget=types.length+10
 for(let round=0;round<3;round++){
  let pending=types.filter(type=>!books.has(type)&&!['wrong_league','blocked'].includes(run.errors[type])).slice(0,budget)
  if(!pending.length)break
  if(round)await pause(round===1?500:1600)
  for(let i=0;i<pending.length;i+=4){
   if(current_slot()!==slot)throw Error('boundary')
   if(Date.now()-run.started>75000)return
   run.phase='fetch'
   const records=[]
   await Promise.all(pending.slice(i,i+4).map(async type=>{
    budget--
    if(round&&!run.retried.includes(type))run.retried.push(type)
    try{
     const book=await load(type,round)
     if(!book?.rows?.length){run.errors[type]='empty';return}
     if(!Number.isFinite(book.time)||Math.floor(book.time/hour_length)!==slot||book.time>Date.now()+60000){run.errors[type]='stale';return}
     records.push([type,book])
    }catch(error){
     const reason=String(error.message)
     run.errors[type]=reason==='wrong_league'?'wrong_league':/HTTP (401|403|429)/.test(reason)?'blocked':error.name==='TimeoutError'?'timeout':'upstream'
    }
   }))
   if(!records.length)continue
   run.phase='write'
   const writes=records.map(([type,book])=>db.prepare('INSERT OR IGNORE INTO records(owner,kind,id,value) VALUES(?,?,?,?)').bind(owner,type,String(slot),JSON.stringify(book)))
   if(current_slot()!==slot)throw Error('boundary')
   for(let retry=0;;retry++){
    try{await db.batch(writes);break}
    catch(error){if(retry||current_slot()!==slot)throw error;await pause(400)}
   }
   for(const [type,book] of records){books.set(type,book);delete run.errors[type]}
  }
 }
}

export function health_summary(league,types,rows,attempts,latest,now=Date.now()){
 const hour=Math.floor(now/hour_length)
 const observed=new Map()
 const expected=new Set(types)
 for(const row of rows){
  const slot=Number(row.id)
  if(!Number.isInteger(slot)||!expected.has(row.kind)&&!attempts.some(run=>run.hour===slot&&run.types?.includes(row.kind)))continue
  if(!observed.has(slot))observed.set(slot,new Set())
  observed.get(slot).add(row.kind)
 }
 const audit=new Map(attempts.filter(run=>run.league===league||(!run.league&&latest&&run.hour>=latest.hour)).map(run=>[run.hour,run]))
 const first=Math.min(...observed.keys(),...audit.keys(),hour)
 const slots=[]
 for(let id=Math.max(first,hour-47);id<=hour;id++){
  const present=observed.get(id),run=audit.get(id)
  // Older snapshots predate the journal. Forgemarks joined the hourly job at 2026-12-16 11 UTC.
  const scheduled=id===hour?types:run?.types??types.filter(type=>type!=='Forgemarks'||id>=499283)
  const missing=scheduled.filter(type=>!present?.has(type))
  const waiting=id===hour&&now%hour_length<20*60000
  const working=id===hour&&run?.state==='running'&&run.until>now
  const verified=id!==hour||latest?.hour===hour&&!latest.missing?.length&&latest.count>0
  const state=working?'running':!missing.length&&verified?'complete':!missing.length?'unverified':present?'partial':waiting&&!run?'waiting':'missing'
  slots.push({id,state,expected:scheduled.length,missing,run:run?{state:run.state,attempt:run.attempt,trigger:run.trigger,phase:run.phase,finished:run.finished,
   reason:run.reason,errors:run.errors,retried:run.retried,recovered:run.recovered}:null})
 }
 const current=slots.at(-1)
 const closed=slots.filter(row=>!['waiting','running'].includes(row.state))
 const complete=closed.filter(row=>row.state==='complete').length
 const gaps=closed.filter(row=>row.state!=='complete')
 const health=!latest?'empty':now-latest.time>5400000||current.state==='missing'?'late':current.state==='partial'||current.state==='unverified'?'partial':gaps.length?'gaps':'ok'
 return {league,hour,health,time:latest?.time||null,total:types.length,complete,expected:closed.length,slots,
  missing_hours:gaps.filter(row=>row.state==='missing').length,partial_hours:gaps.filter(row=>row.state!=='missing').length,
  recovered:slots.reduce((count,row)=>count+(row.run?.recovered?.length||0),0)}
}
export async function collection_health(db,league,types,now=Date.now()){
 const hour=Math.floor(now/hour_length),owner='__market:'+league
 const [rows,attempts,latest]=await db.batch([
  // Include the preceding observation so an outage at the start of the window stays visible.
  db.prepare('SELECT kind,id FROM records WHERE owner=? AND id BETWEEN ? AND ? UNION ALL SELECT kind,id FROM records WHERE owner=? AND id=(SELECT MAX(id) FROM records WHERE owner=? AND id<?)').bind(owner,String(hour-47),String(hour),owner,owner,String(hour-47)),
  db.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id BETWEEN ? AND ?').bind(journal_owner,journal_kind,String(hour-47),String(hour)),
  db.prepare("SELECT value FROM records WHERE owner=? AND kind='hourly_status' AND id='latest'").bind(owner)
 ])
 return health_summary(league,types,rows.results,attempts.results.map(row=>JSON.parse(row.value)),latest.results.length?JSON.parse(latest.results[0].value):null,now)
}
