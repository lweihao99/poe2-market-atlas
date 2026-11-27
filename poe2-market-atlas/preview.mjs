import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { Buffer } from 'node:buffer';

const source = readFileSync('dist/server/index.js');
const { default: worker } = await import('data:text/javascript;base64,'+source.toString('base64'));
const origin = 'http://127.0.0.1:8787';
const ledgerPath = '.local-records.json';
let records = [];
try { records=JSON.parse(readFileSync(ledgerPath,'utf8')); }
catch (error) { if(error.code!=='ENOENT')throw error; }

const responseCache = new Map();
globalThis.caches = {default:{
  async match(request){
    const entry = responseCache.get(request.url);
    if(!entry || entry.until<Date.now())return undefined;
    return entry.response.clone();
  },
  async put(request,response){
    responseCache.set(request.url,{response:response.clone(),until:Date.now()+300000});
  }
}};
function persist(next){
  writeFileSync(ledgerPath+'.tmp',JSON.stringify(next,null,2));
  renameSync(ledgerPath+'.tmp',ledgerPath);
  records=next;
}
const DB = {prepare(statement){return {bind(owner,kind,id,value){return {
  async all(){
    if(!statement.startsWith('SELECT'))throw new Error('Unexpected local query');
    return {results:records.filter(row=>row.owner===owner)};
  },
  async run(){
    const other=records.filter(row=>row.owner!==owner || row.kind!==kind || row.id!==id);
    if(statement.startsWith('INSERT'))persist([...other,{owner,kind,id,value}]);
    else if(statement.startsWith('DELETE'))persist(other);
    else throw new Error('Unexpected local mutation');
  }
};}};}};
const server=createServer(async (req,res)=>{
  if(req.headers.host!=='127.0.0.1:8787'){
    res.writeHead(403).end();
    return;
  }
  try{
    const chunks=[];
    let size=0;
    for await (const chunk of req){
      size+=chunk.length;
      if(size>160000){res.writeHead(413).end();return;}
      chunks.push(chunk);
    }
    const headers = new Headers(req.headers);
    headers.set('oai-authenticated-user-id','local-preview');
    const url=new URL(origin+req.url);
    const request = new Request(url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
    const response = await worker.fetch(request,{DB},{waitUntil(promise){promise.catch(console.error);}});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){
    console.error(error.message);
    res.writeHead(500).end('Local preview failed');
  }
});
server.listen(8787,'127.0.0.1',()=>console.log(origin));
