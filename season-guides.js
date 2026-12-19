const guide_hour=3600000
const guide_window=14*24*guide_hour
const vault_origin='https://www.poe-vault.com'
const video_index='https://www.poebuilds.cc/poe2'
const guide_pending=new Map()
const guide_owner='__public_season_guides'
const guide_revision=3

export function guide_active(leagues){
 return leagues.find(entry=>typeof entry.id==='string'&&entry.id.trim()&&!/^(?:HC\b|Hardcore\b|Standard\b|Early Access\b|SSF\b|Solo Self.Found\b|Ruthless\b)/i.test(entry.id))?.id
}

function guide_text(raw){
 const codes={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',rsquo:'’'}
 return String(raw??'').replace(/<[^>]*>/g,' ').replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
  if(key[0]!=='#')return codes[key]??all
  const n=key[1]==='x'?parseInt(key.slice(2),16):Number(key.slice(1))
  return n>0&&n<=0x10ffff?String.fromCodePoint(n):''
 }).replace(/\s+/g,' ').trim().slice(0,200)
}
const guide_name=value=>guide_text(value).toLowerCase().replace(/[^a-z0-9]/g,'')
const guide_series=value=>String(value).split('.').slice(0,2).join('.')
const guide_title=value=>value.replace(/-/g,' ').replace(/\b\w/g,char=>char.toUpperCase())
const guide_markup=text=>text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
function guide_phase(title){
 if(/level[l]?ing|campaign|\bacts?\s*[1-6]\b/i.test(title))return 'leveling'
 if(/league start|starter|early map|budget/i.test(title))return 'starter'
 if(/end[ -]?game|pinnacle|t1[45]\b|uber|bossing/i.test(title))return 'endgame'
 return 'other'
}
function guide_external(raw){
 try{
  const link=new URL(raw)
  if(link.protocol!=='https:'||link.username||link.password||link.port)return ''
  if(!({
   'mobalytics.gg':/^\/poe-2\/(?:profile\/[^/]+\/)?builds\/[^/]+/,
   'www.poe-vault.com':/^\/poe2\/[^/]+\/[^/]+\/[^/]+/,
   'maxroll.gg':/^\/poe2\/(?:build-guides|planner)\/[^/]+/,
   'poe.ninja':/^\/poe2\/(?:pob\/|profile\/[^/]+\/[^/]+\/character\/)/,
   'pobb.in':/^\/[\w-]+$/
  })[link.hostname]?.test(link.pathname))return ''
  return (link.origin+link.pathname).slice(0,340)
 }catch{return ''}
}

export function parse_video_guides(markup,league,now){
 const text=guide_markup(markup)
 const heading=guide_text(text.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1])
 const season=heading.match(/2 Builds\s*[-–—]\s*(\d+\.\d+(?:\.\d+)?)\s+(.+)$/i)
 if(!season)throw Error('format')
 if(guide_name(season[2])!==guide_name(league))throw Error('season')
 const patch=guide_series(season[1])
 const entries=new Map(),listed=new Set()
 const cards=text.split(/<span class="build-card-tag--date build-card-date-slot">/).slice(1)
 if(!cards.length)throw Error('format')
 for(const part of cards){
  const card=part.split('build-card-page-slot',1)[0].slice(0,6500)
  const video=card.match(/href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1]
  if(video)listed.add('https://www.youtube.com/watch?v='+video)
  const age=card.match(/^\s*(\d+)\s*([smhdw])\s*ago/i)
  const version=guide_text(card.match(/build-card-tag--version[^"]*">([^<]+)/)?.[1])
  const match=version.match(/^(\d+\.\d+(?:\.\d+)?)\s+(.+)$/)
  if(!age||!match||guide_series(match[1])!==patch||!guide_name(league).startsWith(guide_name(match[2])))continue
  const slug=card.match(/class="build-card" data-class-slug="([a-z-]+)"/)?.[1]
  if(!slug||/tier|misc|news|other/.test(slug))continue
  const title=guide_text(card.match(/class="build-card-title"[^>]*>([\s\S]*?)<\/a>/)?.[1])
  const author=guide_text(card.match(/build-card-tag--author">([^<]+)/)?.[1])
  const alt=guide_text(card.match(/build-card-portrait"><img[^>]*alt="([^"]+)"/)?.[1])
  const links=[...card.matchAll(/<a href="([^"]+)"[^>]*build-card-tag--ext/g)].map(row=>guide_external(row[1])).filter(Boolean)
  const extra=links[0]
  const share=links.find(url=>/^https:\/\/poe\.ninja\/poe2\/pob\/[\w-]{2,40}$/.test(url))||links.find(url=>/^https:\/\/pobb\.in\/[\w-]{4,50}$/.test(url))
  const declared=title.match(/(?:^|[\s\[(]|patch\s*|poe\s*2\s+)(\d+\.\d+(?:\.\d+)?)(?:[a-z](?=[\])\s]|$))?\b(?!\s*(?:%|(?:fps|divines?|seconds?|million|billion|dps)\b))/i)?.[1]
  if(!video||!title||!author||declared&&guide_series(declared)!==patch||/tier list|patch notes|highlights|podcast|race recap/i.test(title))continue
  const explicit=/\bbuilds?\b|guide|league start|level[l]?ing|campaign|showcase|end[ -]?game/i.test(title)
  const related=extra&&(/\/poe2\/pob\/|^https:\/\/pobb\.in\//.test(extra)||guide_phase(title)!=='other'||[slug,alt].some(name=>name.length>3&&guide_name(title).includes(guide_name(name))))
  if(!explicit&&!related)continue
  const unit={s:1000,m:60000,h:guide_hour,d:24*guide_hour,w:168*guide_hour}[age[2].toLowerCase()]
  const published=now-Number(age[1])*unit
  if(now-published>=guide_window)continue
  entries.set(video,{title,author,patch:match[1],class_name:guide_title(slug),ascendancy:alt.replace(/-/g,' '),
   stage:guide_phase(title),url:'https://www.youtube.com/watch?v='+video,extra,share,source:'video',published,seen:now})
 }
 if(!entries.size)throw Error('empty')
 return {patch,rows:[...entries.values()],listed}
}

export function parse_vault_index(markup,league){
 const text=guide_markup(markup)
 const labels=[...text.matchAll(/href="(?:https:\/\/www\.poe-vault\.com)?\/poe2\/guides\/[^"]+">([^<]+)<\/a>/g)].map(entry=>guide_text(entry[1]))
 if(!labels.some(label=>guide_name(label)===guide_name(league)))throw Error('season')
 const classes=[...new Set([...text.matchAll(/<a data-slug="([a-z-]+)" href="\/poe2\/\1\/"/g)].map(match=>match[1]))]
 const entries=[]
 for(const [,path,slug,asc,body] of text.matchAll(/<a\b[^>]*href="(?:https:\/\/www\.poe-vault\.com)?(\/poe2\/([a-z-]+)\/([a-z-]+)\/[\w-]+\/?)"[^>]*>([\s\S]*?)<\/a>/g)){
  const label=guide_text(body.match(/GuideCard_guideCardTitle[^"]*">([^<]+)/)?.[1])
  const match=label.match(/^(.+?)\s*\(Patch\s+(\d+\.\d+(?:\.\d+)?)[a-z]?\)/i)
  if(!match)continue
  const title=match[1]
  entries.push({title,url:vault_origin+path,class_name:guide_title(slug),ascendancy:guide_title(asc),
   patch:match[2],stage:guide_phase(guide_text(body)),source:'written'})
 }
 return {classes,entries,patch:labels.map(label=>label.match(/^(\d+\.\d+)\s+Release/i)?.[1]).find(Boolean)}
}

export function vault_detail(entry,markup,now){
 const text=guide_markup(markup)
 const updated=Date.parse(text.match(/Updated:\s*<time\s+datetime="([^"]+)"/i)?.[1])
 const author=guide_text(text.match(/AuthorInfo_authorName[^"]*">([^<]+)/)?.[1])
 if(!Number.isFinite(updated)||updated>now+5*60000||!author)throw Error('format')
 return {...entry,updated,author,seen:now}
}

export function visible_guides(packet,now){
 if(!packet?.patch||!packet.league)return []
 return packet.rows.filter(row=>{
  const date=row.updated??row.published
  return guide_series(row.patch)===packet.patch&&date<=now+300000&&now-date<guide_window&&now-row.seen<48*guide_hour
 }).sort((a,b)=>(b.updated??b.published)-(a.updated??a.published))
}

async function guide_read(url){
 const response=await fetch(url,{headers:{Accept:'text/html','User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'},signal:AbortSignal.timeout(9000),redirect:'follow'})
 if(!response.ok)throw Error('HTTP '+response.status)
 if(response.url&&new URL(response.url).origin!==new URL(url).origin)throw Error('redirect')
 const body=await response.text()
 if(body.length>3000000)throw Error('format')
 return body
}

export async function collect_guides(league,previous,now,read=guide_read){
 const last=previous?.league===league?previous:null
 const failures={}
 const warn=(key,error)=>{failures[key]=/^(season|empty|format|HTTP \d{3})$/.test(error.message)?error.message:'network'}
 const [video,main]=await Promise.all([
  read(video_index).then(text=>parse_video_guides(text,league,now)).catch(error=>warn('video',error)),
  read(vault_origin+'/poe2/').then(text=>parse_vault_index(text,league)).catch(error=>warn('written',error))
 ])
 // One index may lag behind the other at a new patch. Never revert within a league.
 const patch=[video?.patch,main?.patch,last?.patch].filter(Boolean).sort((a,b)=>{
  const [major_a,minor_a]=a.split('.').map(Number)
  const [major_b,minor_b]=b.split('.').map(Number)
  return major_b-major_a||minor_b-minor_a
 })[0]
 if(!patch)return {league,rows:[],checked:now,failures}
 const prior=last?.patch===patch?last:null
 const rows=new Map((prior?.rows||[]).map(row=>[row.url,row]))
 if(video&&video.patch!==patch)failures.video='version'
 if(main?.patch&&main.patch!==patch)failures.written='version'
 if(video?.patch===patch){
  for(const url of video.listed)rows.delete(url)
  for(const entry of video.rows){
   const old=prior?.rows.find(row=>row.url===entry.url)
   if(old?.published)entry.published=Math.min(old.published,entry.published)
   rows.set(entry.url,entry)
  }
 }
 let cursor=prior?.cursor||0
 let verified=0
 if(main){
  const slug=main.classes[cursor%main.classes.length]
  let section
  if(slug){
   try{
    section=parse_vault_index(await read(vault_origin+'/poe2/'+slug+'/'),league)
    cursor=(cursor+1)%main.classes.length
   }catch(error){warn('class_page',error);cursor=(cursor+1)%main.classes.length}
  }
  const available=new Map()
  for(const entry of [...(section?.entries||[]),...main.entries]){
   if(guide_series(entry.patch)!==patch){rows.delete(entry.url);continue}
   available.set(entry.url,entry)
  }
  if(!available.size)failures.written='empty'
  const targets=[...available.values()].sort((a,b)=>(rows.get(a.url)?.seen||0)-(rows.get(b.url)?.seen||0))
  for(let offset=0;offset<Math.min(10,targets.length);offset+=3){
   await Promise.all(targets.slice(offset,Math.min(10,offset+3)).map(async entry=>{
    try{
     const detail=vault_detail(entry,await read(entry.url),now)
     rows.set(entry.url,detail)
     verified++
    }catch(error){warn('detail',error)}
   }))
  }
 }
 const packet={league,patch,cursor,checked:now,success:video?.patch===patch||verified?now:prior?.success,failures,rows:[...rows.values()]}
 packet.rows=visible_guides(packet,now).slice(0,160)
 return packet
}

export async function season_guides(env,league,now=Date.now(),manual=false){
 if(guide_pending.has(league))return guide_pending.get(league)
 const task=(async()=>{
  const db=env.DB
  const key=[guide_owner,'build_guides',league]
  const record=await db.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(...key).first()
  const saved=record?JSON.parse(record.value):null
  // Keep the class rotation but requalify every candidate when eligibility rules change.
  const previous=saved&&saved.revision!==guide_revision?{league,patch:saved.patch,cursor:saved.cursor,rows:[]}:saved
  const age=now-previous?.checked
  const interval=manual?15*60000:guide_hour
  if(age>=0&&age<interval&&Math.floor(previous.checked/guide_hour)===Math.floor(now/guide_hour))
   return {...previous,rows:visible_guides(previous,now)}
  const data=await collect_guides(league,previous,now)
  data.revision=guide_revision
  await db.prepare("INSERT INTO records (owner,kind,id,value) VALUES (?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE json_extract(records.value,'$.checked')<json_extract(excluded.value,'$.checked')").bind(...key,JSON.stringify(data)).run()
  return data
 })()
 guide_pending.set(league,task)
 try{return await task}finally{guide_pending.delete(league)}
}

export function current_trials(packet,stored,now){
 if(!stored||!packet.patch||stored.league!==packet.league||stored.patch!==packet.patch)return []
 const shares=new Set(visible_guides(packet,now).map(row=>row.share).filter(Boolean))
 return stored.trials.filter(row=>shares.has(row.share)&&now-row.received<6*guide_hour)
}

async function read_trials(env,packet,now){
 const stored=await read_filter_record(env,guide_owner,'season_trials',packet.league)
 return current_trials(packet,stored,now)
}

async function save_trials(env,input_data){
 const {league,patch,trials,checked}=input_data
 if(typeof league!=='string'||league.length>100||!Array.isArray(trials)||!trials.length||trials.length>6)return json({error:'模拟数据不完整'},400)
 const packet=await read_filter_record(env,guide_owner,'build_guides',league)
 const now=Date.now()
 if(!packet||packet.patch!==patch||packet.checked!==checked||now-checked>2*guide_hour)return json({error:'赛季攻略已刷新'},409)
 const allowed=new Set(visible_guides(packet,now).map(row=>row.share).filter(Boolean))
 const saved=new Map((await read_trials(env,packet,now)).map(row=>[row.share,row]))
 for(const row of trials){
  if(!row||!allowed.has(row.share))return json({error:'无对应攻略'},409)
  if(!row.error&&(!/^[a-f0-9]{64}$/.test(row.hash)||!row.boss||!row.map||!row.selected||
    typeof row.skill!=='string'||typeof row.engine!=='string'||!Number.isInteger(row.level)||row.level<1||row.level>100||
    !Array.isArray(row.parts)||row.parts.length>100||!Array.isArray(row.other)||!row.parts.every(part=>
      typeof part.name==='string'&&Number.isInteger(part.count)&&part.count>0&&
      (part.unit==null||Number.isFinite(part.unit)&&part.unit>0&&Number.isFinite(part.at)&&now-part.at<guide_hour+120000&&part.at<=now+120000)
    )))return json({error:'无效模拟结果'},400)
  saved.set(row.share,{...row,received:now})
 }
 await put_queue_record(env,guide_owner,'season_trials',league,{league,patch,trials:[...saved.values()].slice(-24)})
 return json({saved:trials.length})
}
