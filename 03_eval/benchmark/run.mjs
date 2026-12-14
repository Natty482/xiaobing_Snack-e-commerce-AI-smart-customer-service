import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const [split,name,port]=process.argv.slice(2);
const cases=fs.readFileSync('local/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s)).filter(c=>c.split===split);
assert(cases.length);
console.log(split,cases.length,'题',cases.reduce((n,c)=>n+c.turns.length,0),'次聊天请求上限');
if(!port)process.exit();
assert(/^\d{2,5}$/.test(port)&&/^[a-zA-Z0-9_-]+$/.test(name));
const file='local/'+name+'.'+split+'.results.jsonl';
fs.writeFileSync(file,'',{flag:'wx'});
for(const c of cases){
 const user='snack_demo_'+randomUUID(), trace=[];
 let conversation;
 for(const text of c.turns){
  const start=performance.now();
  try{
   const r=await fetch('http://127.0.0.1:'+port+'/api/chat',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({user,agent:true,text,conversation}),signal:AbortSignal.timeout(180000)});
   const data=await r.json();
   if(!r.ok||!data.reply)throw Error('HTTP '+r.status+' '+(data.error||'无回复'));
   trace.push({text,ms:Math.round(performance.now()-start),data});
   if(!data.conversation&&trace.length<c.turns.length)throw Error('会话中断');
   conversation=data.conversation;
  }catch(error){trace.push({error:error.message,elapsedMs:Math.round(performance.now()-start)});break}
 }
 fs.appendFileSync(file,JSON.stringify({id:c.id,user,trace})+'\n');
 console.log(c.id,trace.at(-1).error??'已记录');
 if(trace.length===1&&trace[0].error)break;
}
