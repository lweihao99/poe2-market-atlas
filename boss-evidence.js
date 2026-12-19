// Public evidence is independent of the league market. Never infer kills from drop totals.
export function parse_boss_sheet(text){
 const rows=[]
 let row=[],field='',quoted=false
 for(let index=0;index<=text.length;index++){
  const char=text[index]??'\n'
  if(char==='"'){
   if(quoted&&text[index+1]==='"'){field+='"';index++}
   else quoted=!quoted
  }else if(!quoted&&(char===','||char==='\n')){
   row.push(field.trim());field=''
   if(char==='\n'){rows.push(row);row=[]}
  }else if(char!=='\r')field+=char
 }
 const start=rows.findIndex(cells=>cells.some(label=>/^(?:game version|version|patch)$/i.test(label))&&cells.some(label=>/^(?:total drops|total uniques|main drops)$/i.test(label)))
 const header=rows.splice(0,start+1).at(-1)||[]
 const version_index=header.findIndex(name=>/^(?:game )?version$|^patch$/i.test(name))
 const tier_index=header.findIndex(name=>/^(?:difficulty|mode)$/i.test(name))
 const total_index=header.findIndex(name=>/^(?:total drops|total uniques|main drops)$/i.test(name)),runs_index=header.findIndex(name=>/^(?:Total runs|Total kills|Kills|Successful kills|Completed kills|Successful runs)$/i.test(name))
 if(quoted||version_index<0||total_index<1)throw Error('sheet layout')
 const groups=[]
 for(const cells of rows){
  const version=cells[version_index]||'',total=Number(cells[total_index])
  if(!/^\d+\.\d+\.\d+[a-z]?$/.test(version)||!Number.isSafeInteger(total)||total<=0)continue
  const tier=cells[tier_index]||'',runs=Number(cells[runs_index])
  if(tier&&!/^(?:\d|Normal|Regular|Uber|Standard|Repeatable)$/i.test(tier))continue
  const counts=[]
  for(let i=0;i<header.length;i++){
   if([total_index,runs_index,version_index,tier_index].includes(i)||!header[i]||/(?:%|source|link|notes?|date|comment|^rate$|sample|league|player)/i.test(header[i]))continue
   if(i>total_index&&version_index>total_index)continue
   const label=header[i]?.replace(/\s+/g,' ').replace(/^[^()]+\(([^()]+)\)$/,'$1').replace(/[’‘]/g,"'").slice(0,90)
   if(!label||!/^\d+$/.test(cells[i]))continue
   const hits=Number(cells[i])
   if(hits<=total)counts.push({label,hits})
  }
  const known=counts.reduce((sum,entry)=>sum+entry.hits,0)
  if(known<=0||known>total)continue
  groups.push({version,tier,total,known,runs:Number.isSafeInteger(runs)&&runs>0?runs:null,counts})
 }
 if(!groups.length)throw Error('no validated records')
 return groups.slice(-40)
}
export function parse_boss_wiki(text,entry){
 const start=text.indexOf('id="Drops"')
 if(start<0)throw Error('no drops section')
 const section=text.slice(start).split(/<h2\b/i)[0]
 const names=new Set()
 for(const match of section.matchAll(/item-hoverbox(?:&#95;|_)_activator">[^\n]{0,2000}?<a [^>]+>([^<]{2,90})<\/a>/g)){
  const name=match[1].replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&')
  if(!name.includes('&#'))names.add(name)
 }
 if(!entry.names.some(name=>names.has(name)))throw Error('pool changed')
 return [...names].slice(0,90)
}
const public_workbook='https://docs.google.com/spreadsheets/d/1IRxCqGEqWe3IuwZAjbDbdnTSe_LFwf8Xf3rT_LrR_Ds/'
export function discover_boss_tabs(text){
 const tabs=[]
 for(const match of text.matchAll(/items\.push\(\{name:\s*"([^"]{1,100})",[^}]{0,600}?\bgid:\s*"(\d{1,12})"/g)){
  tabs.push({title:match[1],gid:match[2]})
 }
 if(!tabs.length)throw Error('missing tabs')
 return tabs
}
async function scan_public_workbook(db,read_source,now){
 const stored=await db.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind('__boss_reference','workbook','tabs').first()
 const cache=stored?JSON.parse(stored.value):null
 if(cache?.retry>now)return cache.tabs
 const tabs=discover_boss_tabs(await read_source(public_workbook+'htmlview'))
 await db.prepare('INSERT OR REPLACE INTO records(owner,kind,id,value) VALUES(?,?,?,?)').bind('__boss_reference','workbook','tabs',JSON.stringify({tabs,retry:now+12*3600000})).run()
 return tabs
}
export function find_boss_tabs(tabs,entry){
 const token=entry.key.replace(/[^a-z0-9]/g,'')
 return tabs.filter(row=>{
  const title=row.title.toLowerCase().replace(/[^a-z0-9.]/g,'')
  if(/^\d+\.\d+/.test(title)&&!/^1\.0(?:\D|$|\.)/.test(title))return false
  const plain=title.replace(/^1\.0(?:\.\d+[a-z]?)?/,'')
  const aliases=[token,entry.name?.toLowerCase().replace(/[^a-z0-9]/g,'')].filter(Boolean)
  return aliases.some(alias=>plain===alias||plain===alias+'normal'||plain===alias+'regular'||plain===alias+'drops'||plain===alias+'1.0')
 }).slice(0,3)
}
export async function boss_evidence(env,catalog,key){
 const entry=catalog.find(row=>row.key===key)
 if(!entry||!entry.names.length)return null
 const db=env.DB,now=Date.now()
 const query=db.prepare('SELECT value FROM records WHERE owner=? AND kind=? AND id=?').bind('__boss_reference','public_v2',key)
 const saved=await query.first()
 const previous=saved?JSON.parse(saved.value):{}
 if(previous.retry>now)return previous
 async function read_source(address){
  const result=await fetch(address,{headers:{'User-Agent':'PoE2-Market-Atlas/1.0 (+https://atlas.example.invalid)'},signal:AbortSignal.timeout(8500)})
  if(!result.ok)throw Error('source unavailable')
  const body=await result.text()
  if(body.length>1400000)throw Error('response too large')
  return body
 }
 const next={...previous,checked:now,missing:[]}
 await Promise.all([
  (async()=>{try{next.names=parse_boss_wiki(await read_source(entry.link),entry);next.wiki_at=now}catch{next.missing.push('Wiki')}})(),
  (async()=>{
   if(!entry.main_pool?.length)return
   try{
    const tabs=await scan_public_workbook(db,read_source,now)
    const matching=find_boss_tabs(tabs,entry)
    const listed=[]
    next.tab_count=tabs.length
    next.failed_tabs=[]
    next.matched_tabs=matching.length
    for(const tab of matching){
     try{
      const rows=parse_boss_sheet(await read_source(public_workbook+'export?format=csv&gid='+tab.gid))
      listed.push(...rows.map(row=>({...row,gid:tab.gid})))
     }catch{next.failed_tabs.push(tab.gid)}
    }
    if(matching.length&&!listed.length)throw Error('no valid tab')
    next.tracked=listed
    next.track_at=now
    next.matched_tabs=matching.length
   }catch{next.missing.push('社区分表')}
  })(),
  (async()=>{if(!entry.gid)return
   try{
    next.samples=parse_boss_sheet(await read_source('https://docs.google.com/spreadsheets/d/1IRxCqGEqWe3IuwZAjbDbdnTSe_LFwf8Xf3rT_LrR_Ds/export?format=csv&gid='+entry.gid))
    next.samples_at=now
   }catch{next.missing.push('Prohibited Library')}
  })()
 ])
 next.retry=now+(next.missing.some(name=>name!=='Wiki')||next.failed_tabs?.length?2:entry.main_pool&&!next.tracked?.length?6:24)*3600000
 await db.prepare('INSERT OR REPLACE INTO records(owner,kind,id,value) VALUES(?,?,?,?)').bind('__boss_reference','public_v2',key,JSON.stringify(next)).run()
 return next
}
