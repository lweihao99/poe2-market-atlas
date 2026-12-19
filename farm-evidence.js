// Public strategy pages only. Never copy a site's profit number or use the price league as the observation league.
const farm_feeds=[
 {id:'kalandra',name:'Path of Kalandra',url:'https://www.pathofkalandra.com/poe2/strategies'},
 {id:'exile',name:'Farm of Exile',url:'https://farmofexile.com/poe2/strategies'}
]
const farm_kinds=['Expedition','Breach','Delirium','Abyss','Ritual']
const farm_inflight=new Map()
const farm_hour=3600000
function farm_stream(html){
 let text=''
 for(const match of html.matchAll(/self\.__next_f\.push\((\[1,.*?\])\);?\s*<\/script>/gs)){
  try{text+=JSON.parse(match[1])[1]}catch{}
 }
 return text
}
function farm_field(text,marker){
 const offset=text.indexOf(marker)
 if(offset<0)throw Error('页面结构变化')
 const start=offset+marker.length
 let level=0,quoted=false
 for(let i=start;i<text.length;i++){
  const char=text[i]
  if(quoted&&char==='\\'){i++;continue}
  if(char==='"')quoted=!quoted
  if(quoted)continue
  if(char==='['||char==='{')level++
  if((char===']'||char==='}')&&--level===0)return JSON.parse(text.slice(start,i+1))
 }
 throw Error('数据不完整')
}
export function farm_index(html,id){
 const rows=farm_field(farm_stream(html),id==='kalandra'?'"initialStrategies":':'"strategies":')
 if(!Array.isArray(rows))throw Error('策略目录不可读')
 const entries=new Map()
 for(const row of rows){
  const base=farm_kinds.find(name=>id==='kalandra'?row.mechanicSlugs?.includes(name.toLowerCase()):row.category===name)
  if(!base)continue
  if(typeof row.slug!=='string'||!/^[a-z0-9-]{1,140}$/.test(row.slug))throw Error('策略链接格式有变')
  const path=id==='kalandra'?'/poe2/strategy/'+row.slug+'-'+String(row.strategyId).slice(0,8):'/poe2/article/'+row.slug
  if(!html.includes('href="'+path+'"')||!/^\/poe2\/(?:strategy|article)\/[a-z0-9-]+$/.test(path))throw Error('策略链接无法复核')
  const url=new URL(path,farm_feeds.find(entry=>entry.id===id).url).href
  entries.set(url,{base,url,league:row.forLeague||null,creator:row.sourceCreator,patch:row.leagueVersion})
 }
 return [...entries.values()]
}
function farm_setup(names){
 if(!names?.length||names.some(name=>!name))return ''
 return names.join('+')
}
function farm_kalandra(html,entry){
 const data=farm_field(farm_stream(html),'"initial":')
 const info=data.strategy
 if(data.game!=='poe2'||!info.forLeague||info.status!=='published'||!info.enabled||data.calculated!==false||!data.mechanics.some(row=>row.mechanic.realmType==='atlas'&&row.mechanic.name===entry.base))return []
 const names=new Map(data.items.map(item=>[item.itemId,item.itemName]))
 const records=[]
 for(const preset of data.presets){
  const measured=preset.measured,stats=measured?.baseline
  if(!stats||stats.unit!=='run'||stats.runs!==preset.measuredRuns||stats.runs!==measured.runs||!preset.map?.tier)continue
  const tablets=[]
  for(const mod of measured.modifiers??[]){
   const source=data.catalog.find(row=>row.id===mod.modifierId)
   if(!Number.isInteger(mod.quantity)||mod.quantity<1||mod.quantity>4){tablets.push(null);break}
   for(let i=0;i<mod.quantity;i++)tablets.push(source?.kind==='precursor_tablet'?source.name.replace(/ Tablet$/,''):null)
  }
  const drops=stats.drops.map(row=>({name:names.get(row.itemId),total:Number.isFinite(row.perEncounter)?row.perEncounter*stats.runs:NaN}))
  const extra=data.consumables.some(row=>!row.presetId||row.presetId===preset.id)
  records.push({league:info.forLeague,patch:info.leagueVersion,updated:info.updatedAt,setup:farm_setup(tablets),
   maps:stats.runs,drops,details:'T'+preset.map.tier+' · '+preset.name+(extra?' · 另有耗材':''),creator:data.author?.name||'',
   comparable:!extra&&info.verified===true&&!info.changedSinceApproval&&data.mechanics.length===1&&measured.fixed===true&&!preset.deliriousPercent&&!/chain|city|logbook|simulacrum/i.test(info.name+' '+preset.name)})
 }
 return records
}
function farm_plain(value){
 return value.replace(/<[^>]*>/g,' ').replace(/&(?:#x27|#39|apos);/gi,"'").replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim()
}
function farm_exile(html,entry,league){
 const body=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
 const text=farm_plain(body)
 if(text.includes('Archived strategy')||!text.includes(entry.base+' '+league+' '))return []
 const patch=text.split(entry.base+' '+league+' ')[1]?.match(/^(\d+\.\d+(?:\.\d+)?)\b/)?.[1]
 const maps=Number(text.match(/Based on ([\d,]+) maps\b/i)?.[1]?.replaceAll(',',''))
 if(!maps||!patch||!text.includes('Expenses for one map')||Number(text.match(/Basis: ([\d,]+) observed maps/i)?.[1]?.replaceAll(',',''))!==maps)return []
 const tables=[...body.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)].map(table=>[...table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row=>[...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell=>farm_plain(cell[1])))).filter(table=>table[0]?.[0]==='Item'&&table[0][1]==='Count')
 if(tables.length!==2||!text.includes('Profits Item Count'))return []
 const [expenses,loot]=tables.map(table=>table.slice(1).filter(row=>row[0]||row[1]).map(([name,value])=>({name,total:value?Number(value.replaceAll(',','')):NaN})))
 const names=[]
 for(const row of expenses){
  const count=row.total*10
  if(!row.name.endsWith(' Tablet')||!Number.isInteger(count)||count<1||count>4){names.push(null);break}
  for(let i=0;i<count;i++)names.push(row.name.slice(0,-7))
 }
 // The public costs table is per map; the loot table covers the whole reported batch.
 return [{league,patch,maps,drops:loot,setup:farm_setup(names),creator:entry.creator||'',details:body.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1]?.replace(/<[^>]*>/g,'')||entry.base,
  comparable:false}]
}
export function farm_parse(html,entry,id,league){
 const rows=id==='kalandra'?farm_kalandra(html,entry):farm_exile(html,entry,league)
 return rows.filter(row=>Number.isSafeInteger(row.maps)&&row.maps>0&&row.maps<=100000&&row.drops.length>0&&row.drops.length<=150&&
  row.drops.every(drop=>typeof drop.name==='string'&&drop.name.trim()&&drop.name.length<110&&Number.isFinite(drop.total)&&drop.total>=0&&drop.total<=1e9&&Math.abs(drop.total-Math.round(drop.total))<.00001)&&
  new Set(row.drops.map(drop=>drop.name)).size===row.drops.length
 ).map(row=>({...row,base:entry.base,url:entry.url,source:id,details:String(row.details).slice(0,150),drops:row.drops.map(drop=>({...drop,total:Math.round(drop.total)}))}))
}
// Reviewed public field report, two separate setups, limited to two named drops.
// No map-by-map sequence, no hit rate, no extrapolation to other seasons.
function farm_field_notes(league){
 if(league!=='Conquerors of Wraeclast')return []
 return [[30,2,'深渊单牌 · 深渊深处机率，地图怪物稀有度约 60% 以上'],[20,0,'三块深渊碑牌 · 主堆效果']].map(([maps,light,details])=>({
  league,base:'Abyss',patch:'1.0',source:'reviewed',url:'https://www.reddit.com/r/PathOfExile2/comments/1ylzjak/most_entry_level_exped_farm_outpaces_highest/',
  creator:'-Edo-',updated:'2026-12-16',setup:maps===30?'Abyss':'Abyss+Abyss+Abyss',maps,details,comparable:false,
  drops:[{name:'Omen of Light',total:light},{name:'Omen of Abyssal Echoes',total:4}]
 }))
}
async function farm_fetch(url){
 const response=await fetch(url,{headers:{Accept:'text/html','User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'},signal:AbortSignal.timeout(8500)})
 if(!response.ok)throw Error('HTTP '+response.status)
 if(response.url&&new URL(response.url).origin!==new URL(url).origin)throw Error('异站跳转')
 if(Number(response.headers.get('Content-Length'))>3500000)throw Error('页面过大')
 const text=await response.text()
 if(text.length>3500000)throw Error('页面过大')
 return text
}
function farm_failure(error){
 const message=String(error?.message)
 if(/^(HTTP \d{3}|异站跳转|页面过大|页面结构变化|数据不完整|策略目录不可读|策略链接格式有变|策略链接无法复核)$/.test(message))return message
 return error?.name==='TimeoutError'?'读取超时':error instanceof SyntaxError?'目录格式变化':'连接未完成'
}
async function farm_feed(feed,league,now,previous){
 const result={...feed,checked:now,records:[],older:[],missing:0,unverified:0}
 try{
  const entries=farm_index(await farm_fetch(feed.url),feed.id)
  const current=entries.filter(row=>!row.league||row.league===league)
  result.older=entries.filter(row=>row.league&&row.league!==league).slice(0,12)
  result.found=entries.length
  const queue=current,chosen=new Set()
  for(let i=0;i<Math.min(queue.length,3);i++)chosen.add(queue[(Math.floor(now/(6*farm_hour))*3+i)%queue.length].url)
  result.pending=0
  for(const entry of queue){
   const old=previous?.records?.filter(row=>row.url===entry.url&&now-row.checked<48*farm_hour)||[]
   if(!chosen.has(entry.url)){
    result.records.push(...old)
    if(!old.length)result.pending++
    continue
   }
   try{
    const rows=farm_parse(await farm_fetch(entry.url),entry,feed.id,league)
    if(!rows.length)result.unverified++
    for(const row of rows.slice(0,3)){
     if(row.league===league)result.records.push({...row,checked:now})
     else result.older.push({...entry,league:row.league})
    }
   }catch(error){result.missing++;result.reason=farm_failure(error);result.records.push(...old.map(row=>({...row,stale:true})))}
  }
 }catch(error){
  result.reason=farm_failure(error)
  result.error=true
  result.records=(previous?.records||[]).filter(row=>now-row.checked<48*farm_hour).map(row=>({...row,stale:true}))
 }
 return result
}
export async function farm_evidence(env,league,now=Date.now()){
 const db=env.DB,keys=['__public_farm','strategy_v2',league]
 const read=await db.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind(...keys).first()
 const last=read?JSON.parse(read.value):null
 if(last?.next>now&&last.checked<=now)return last
 if(farm_inflight.has(league))return farm_inflight.get(league)
 const job=(async()=>{
  const sources=await Promise.all(farm_feeds.map(feed=>farm_feed(feed,league,now,last?.sources.find(row=>row.id===feed.id))))
  const next=now+farm_hour*(sources.some(row=>row.error||row.missing)?1:6)
  const data={league,checked:now,next,sources,notes:farm_field_notes(league)}
  // Keep the record comfortably below the storage limit even for unusually large public catalogues.
  for(const feed of sources){
   while(JSON.stringify(feed.records).length>260000){feed.records.pop();feed.pending++}
  }
  await db.prepare('INSERT INTO records(owner,kind,id,value) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET value=excluded.value WHERE json_extract(records.value,\'$.checked\')<json_extract(excluded.value,\'$.checked\')').bind(...keys,JSON.stringify(data)).run()
  return data
 })()
 farm_inflight.set(league,job)
 try{return await job}finally{farm_inflight.delete(league)}
}
