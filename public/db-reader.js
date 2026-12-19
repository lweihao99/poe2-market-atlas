export async function read_database(){
  const response=await fetch('/api/item-db',{cache:'no-store',signal:AbortSignal.timeout(24000)})
  if(!response.ok)throw Error()
  const {manifest,chunks}=await response.json()
  const bytes=Uint8Array.from(atob(chunks.join('')),char=>char.charCodeAt(0))
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if([...digest].map(n=>n.toString(16).padStart(2,'0')).join('')!==manifest.version)throw Error()
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const rows=await new Response(stream).json()
  if(manifest.schema!==1||!Array.isArray(rows)||rows.length!==Object.values(manifest.counts).reduce((a,b)=>a+b,0))throw Error()
  return {manifest,rows}
}
