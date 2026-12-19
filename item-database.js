const database_owner='__public_item_database'
const valid_version=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
async function database_parts(env,version){
 const rows=await env.DB.prepare('SELECT value FROM records WHERE owner=? AND kind=? ORDER BY id').bind(database_owner,version).all()
 return rows.results.map(row=>JSON.parse(row.value))
}
export async function publish_database(env,input){
 const {version,index,chunk,manifest}=input
 if(!manifest){
  if(!valid_version(version)||!Number.isInteger(index)||index<0||index>=24||typeof chunk!=='string'||chunk.length>120000||
     !/^[a-zA-Z0-9+/]+={0,2}$/.test(chunk))return json({error:'资料分段无效'},400)
  const active=await read_filter_record(env,database_owner,'index','current')
  if(active?.version!==version)await put_queue_record(env,database_owner,version,String(index).padStart(3,'0'),chunk)
  return json({ok:true})
 }
 if(!valid_version(manifest.version)||manifest.schema!==1||!Number.isInteger(manifest.parts)||manifest.parts<1||manifest.parts>24||
  !['base','mod','keyword','skill','support','unique'].every(key=>Number.isSafeInteger(manifest.counts?.[key])&&manifest.counts[key]>0))return json({error:'索引格式无效'},400)
 const chunks=await database_parts(env,manifest.version)
 if(chunks.length!==manifest.parts)return json({error:'资料不完整'},409)
 const payload=Uint8Array.from(atob(chunks.join('')),char=>char.charCodeAt(0))
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',payload))
 if([...digest].map(n=>n.toString(16).padStart(2,'0')).join('')!==manifest.version)return json({error:'资料校验未通过'},409)
 const active=await read_filter_record(env,database_owner,'index','current')
 const previous=active?.version===manifest.version?active.previous:active?.version
 await put_queue_record(env,database_owner,'index','current',{...manifest,previous,at:Date.now()})
 if(previous)await env.DB.prepare("DELETE FROM records WHERE owner=? AND kind NOT IN ('index',?,?)").bind(database_owner,manifest.version,previous).run()
 return json({ok:true})
}

export async function serve_database(env,url){
 const manifest=await read_filter_record(env,database_owner,'index','current')
 if(!manifest)return json({error:'等待本机助手首次同步资料'},503)
 if(url.searchParams.has('status'))return json({manifest})
 const chunks=await database_parts(env,manifest.version)
 if(chunks.length!==manifest.parts)return json({error:'资料同步中，请重新打开'},503)
 return json({manifest,chunks})
}
