import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
const dir=resolve('../../04_snack_1');
const name=process.argv[2];
if(!/^[a-z0-9_-]+$/.test(name))throw Error('name');
const root=resolve('local/'+name);
fs.mkdirSync(root);
const cwd=process.cwd();
process.chdir(root);
process.loadEnvFile(dir+'/.env.local');
if(!process.env.DEEPSEEK_API_KEY)throw Error('missing key');
const original=globalThis.fetch;
let n=0;
globalThis.fetch=async(input,init)=>{
 const url=typeof input==='string'?input:input.url;
 if(url!=='https://api.deepseek.com/chat/completions')return original(input,init);
 const record={idx:n,time:new Date().toISOString()};
 try{
 const req=JSON.parse(init.body);
 record.node=req.messages[0].content.split('\n')[0];record.model=req.model;
 }catch{}
 try{
 const res=await original(input,init);record.status=res.status;
 try{const data=await res.clone().json();record.tokens=data.usage?.total_tokens;record.actual=data.model}catch{}
 return res;
 }catch(err){record.error=err.cause?.code??err.name;throw err}
 finally{fs.appendFileSync('calls.jsonl',JSON.stringify(record)+'\n')}
};
const next=createRequire(dir+'/package.json')('next');
const app=next({dir,dev:false,hostname:'127.0.0.1'});
await app.prepare();
const handle=app.getRequestHandler();
const server=http.createServer((req,res)=>{if(req.url!='/api/chat'){res.writeHead(404).end();return}n++;return handle(req,res)});
server.listen(0,'127.0.0.1',()=>{
 console.log('start',process.env.DEEPSEEK_MODEL,fs.readFileSync(dir+'/.next/BUILD_ID','utf8'));
 const p=spawn(process.execPath,['run-holdout.mjs','holdout',name,String(server.address().port)],{cwd,stdio:'inherit',env:{...process.env,DEEPSEEK_API_KEY:'',NODE_USE_ENV_PROXY:'0'}});
 p.on('exit',code=>server.close(()=>process.exit(code)));
});

