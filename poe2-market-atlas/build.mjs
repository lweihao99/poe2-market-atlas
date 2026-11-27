import {mkdirSync,readFileSync,writeFileSync,copyFileSync} from 'node:fs';
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
const sources = Object.fromEntries(['index.html','style.css','app.js'].map(path=>[path,readFileSync('public/'+path,'utf8')]));
writeFileSync('dist/server/index.js','const assets = '+JSON.stringify(sources)+';\n'+readFileSync('worker.js','utf8'));
