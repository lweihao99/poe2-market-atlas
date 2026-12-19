import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { Buffer } from 'node:buffer';

const source = readFileSync('dist/server/index.js');
const { default: worker } = await import('data:text/javascript;base64,'+source.toString('base64'));
const origin = 'http://127.0.0.1:8787';
const ledgerPath = process.env.ATLAS_PREVIEW_LEDGER || '.local-records.json';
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
const DB = {prepare(statement){return {bind(...query_args){return {
  async first(){const [owner,kind,id]=query_args;return records.find(record_row=>record_row.owner===owner&&record_row.kind===kind&&record_row.id===id)||null;},
  async all(){
    if(!statement.startsWith('SELECT'))throw new Error('Unexpected local query');
    const result_rows=records.filter(record_row=>statement.includes('WHERE kind=?')?record_row.kind===query_args[0]:record_row.owner===query_args[0]&&(!statement.includes('AND kind=?')||record_row.kind===query_args[1]));
    if(statement.includes("json_extract(value,'$.league')=?"))return {results:result_rows.filter(row=>JSON.parse(row.value).league===query_args[2])};
    if(statement.includes("json_extract(value,'$.name')"))return {results:result_rows.map(row=>({id:row.id,name:JSON.parse(row.value).name}))};
    return {results:result_rows};
  },
  async run(){
    const [owner,kind,id,value]=query_args;
    if(statement.startsWith('UPDATE')){
      const [next_value,owner_id,kind_name,record_id,expected_value]=query_args;
      const found_row=records.find(record_row=>record_row.owner===owner_id&&record_row.kind===kind_name&&record_row.id===record_id);
      if(!found_row||(query_args.length===5&&found_row.value!==expected_value))return {meta:{changes:0}};
      persist(records.map(record_row=>record_row===found_row?{...record_row,value:next_value}:record_row));return {meta:{changes:1}};
    }
    const found_row=records.find(record_row=>record_row.owner===owner&&record_row.kind===kind&&record_row.id===id);
    const other_rows=records.filter(record_row=>record_row!==found_row);
    if(statement.startsWith('INSERT')){
      if(found_row&&statement.includes('$.revision')&&JSON.parse(found_row.value).revision!==query_args[4])return {meta:{changes:0}};
      if(statement.includes('OR IGNORE')&&found_row)return {meta:{changes:0}};
      persist([...other_rows,{owner,kind,id,value}]);
    }else if(statement.startsWith('DELETE'))persist(other_rows);
    else throw new Error('Unexpected local mutation');
    return {meta:{changes:1}};
  }
};}};},async batch(operations){const result_rows=[];for(const operation of operations)result_rows.push(await operation.run());return result_rows;}};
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
      if(size>(req.url==='/api/filter-audio'?710000:160000)){res.writeHead(413).end();return;}
      chunks.push(chunk);
    }
    const headers = new Headers(req.headers);
    headers.set('oai-authenticated-user-id','local-preview');
    const url=new URL(origin+req.url);
    const request = new Request(url,{method:req.method,headers,body:chunks.length?Buffer.concat(chunks):undefined});
    const response = await worker.fetch(request,{DB,POB_RUNNER_SECRET:'preview-only'},{waitUntil(promise){promise.catch(console.error);}});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){
    console.error(error.message);
    res.writeHead(500).end('Local preview failed');
  }
});
server.listen(8787,'127.0.0.1',()=>console.log(origin));
