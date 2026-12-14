import fs from 'node:fs';
import path from 'node:path';
import {registerHooks,createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {AsyncLocalStorage} from 'node:async_hooks';
import assert from 'node:assert/strict';
const base=path.dirname(fileURLToPath(import.meta.url)),app=path.resolve(base,'../../05_snack_v3'),root=path.join(base,'local/frozen05');
const mode=process.argv[2],live=mode==='live';
assert(['freeze','mock','live'].includes(mode));
const read=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const lines=p=>read(p).trim().split(/\r?\n/).map(x=>JSON.parse(x));
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const files=['src/app/page.tsx','src/app/api/chat/route.ts','src/lib/flows.ts','src/lib/products.json','src/lib/local.ts',...fs.readdirSync(app+'/src/server').map(x=>'src/server/'+x),'.next/BUILD_ID','package.json'];
const manifest=JSON.parse(read(base+'/local/manifest.json'));
for(const f of ['dev.jsonl','dev.inputs.jsonl'])assert.equal(hash(base+'/local/'+f),manifest[f]);
if(mode==='freeze'){
 assert(read(app+'/.next/BUILD_ID').trim());
 const baseline=base+'/local/V2-baseline-20261214/archive/';
 for(const f of ['dev.jsonl','dev.inputs.jsonl'])assert.equal(hash(base+'/local/'+f),hash(baseline+f));
 for(const f of ['src/lib/products.json','src/server/tables.json','src/server/order-rules.json'])assert.deepEqual(JSON.parse(read(app+'/'+f)),JSON.parse(read(baseline+'frozen04/'+f)));
 fs.mkdirSync(root);
 for(const f of files){
  fs.mkdirSync(path.dirname(root+'/'+f),{recursive:true});
  fs.copyFileSync(app+'/'+f,root+'/'+f);
 }
 fs.writeFileSync(root+'/freeze.json',JSON.stringify({date:new Date(),files:Object.fromEntries(files.map(f=>[f,hash(root+'/'+f)])),manifest},null,2));console.log('frozen',files.length);process.exit();
}
const frozen=JSON.parse(read(root+'/freeze.json'));
assert.deepEqual(frozen.manifest,manifest);
for(const [f,h] of Object.entries(frozen.files))assert.equal(hash(root+'/'+f),h);
const dir=base+'/local/'+(live?'v3dev':'v3mock');
fs.mkdirSync(dir,{recursive:true});process.chdir(dir);
const req=createRequire(app+'/package.json'),ts=req('typescript');
if(live){
 assert.equal(read(base+'/local/v3mock/check.txt').trim(),hash(base+'/execute-v3.mjs'));
 process.loadEnvFile(base+'/../../04_snack_1/.env.local');
 assert.equal(process.env.DEEPSEEK_MODEL,'deepseek-v4-flash');assert(process.env.DEEPSEEK_API_KEY);
}else{process.env.DEEPSEEK_MODEL='mock';process.env.DEEPSEEK_API_KEY='mock'}
const cases=new Map(lines(base+'/local/dev.jsonl').map(c=>[c.id,c]));
const tasks=lines(base+'/local/dev.inputs.jsonl');
assert.equal(cases.size,150);assert.equal(tasks.length,230);
const src=path.resolve(root,'src');
registerHooks({
 resolve(spec,ctx,next){
  if(spec.startsWith('@/'))spec=pathToFileURL(path.resolve(src,spec.slice(2))).href;
  if((spec.startsWith('file:')||spec.startsWith('.'))&&!/\.[a-z]+$/.test(spec))spec+='.ts';
  return next(spec.startsWith('file:')?fileURLToPath(spec):spec,ctx);
 },
 load(url,ctx,next){
  if(!url.endsWith('.ts'))return next(url,ctx);
  return {format:'commonjs',source:ts.transpileModule(read(fileURLToPath(url)),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,shortCircuit:true};
 }
});
const ctx=new AsyncLocalStorage(),wire=globalThis.fetch;
const log=(p,x)=>fs.appendFileSync(p,JSON.stringify(x)+'\n');
const fake=obj=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(obj)}}]});
globalThis.fetch=async(url,opts)=>{
 assert.equal(url,'https://api.deepseek.com/chat/completions');
 const state=ctx.getStore(),body=JSON.parse(opts.body),node=body.messages[0].content.split('\n')[0],start=Date.now();
 const rec={session:state.session,turn:state.n,node,model:body.model,time:new Date().toISOString()};
 const args=JSON.parse(body.messages[1].content);
 if(node==='需求信息提取')rec.stock=products.filter(p=>p.stock_status==='in_stock').length;
 if(args.coupon_table)rec.promos=[args.coupon_table.length,args.activity_table.length];
 if(node==='硬过滤器')rec.noStock=!opts.body.includes('"in_stock"')&&!body.messages[1].content.includes('"in_stock"');
 try{
  if(state.fault.startsWith('模型')&&!state.hit){
   rec.inject=state.hit=state.fault;
   if(state.fault.includes('429'))return new Response('{}',{status:429});
   if(state.fault.includes('非法'))return new Response('{bad');
   return fake({});
  }
  if(!live)return fake({'意图识别':{intent:'order'},'订单参数提取':{},'客服回复':{output:'mock'},'反思检测节点':{action:'send'},'需求信息提取':{},'信息完整性判断':{is_sufficient:true,need_follow_up:false},'query生成器':{terms:[]},'硬过滤器':{qualified_products:['SKU001']},'推荐排序节点':{qualified_products:['SKU001']},'客服话术生成':{output:'mock'},'安全与合规检查':{outputcheck:{pass:true}},'记忆比较与冲突识别':{decision:state.id==='E202'?'delete_required':'new_memory',matched_memory:['喜欢原味']},'冲突与删除确认':{reply:'确认删除？'},'确认结果':{resolution:'confirm_delete'},'记忆内容':{messageList:['喜欢黄桃']},'客服自然回复':{reply:'mock'}}[node]??{});
  const res=await wire(url,opts);rec.status=res.status;
  try{const r=await res.clone().json();rec.usage=r.usage;rec.actual=r.model;
   if(['意图识别','记忆比较与冲突识别','确认结果','信息完整性判断','需求信息提取','硬过滤器','query生成器'].includes(node))rec.decision=JSON.parse(r.choices[0].message.content);
  }catch{}
  return res;
 }catch(e){rec.error=e.name;throw e}
 finally{rec.ms=Date.now()-start;state.calls.push(rec);log('calls.jsonl',rec)}
};
const {POST}=req(src+'/app/api/chat/route.ts'),{session}=req(src+'/server/store.ts');
const products=req(src+'/lib/products.json'),tables=req(src+'/server/tables.json');
session('snack_demo_boot').close();
const db=new DatabaseSync('.runtime/snack.sqlite');
const prefs=u=>db.prepare('SELECT prefs,version FROM profiles WHERE user=?').get(u)??null;
const seed=(u,p)=>db.prepare('INSERT INTO profiles VALUES(?,?,1)').run(u,JSON.stringify([p]));
const resultFile='results.jsonl';
if(!live)for(const file of [resultFile,'calls.jsonl'])fs.writeFileSync(file,'');
const done=new Set(fs.existsSync(resultFile)&&read(resultFile).trim()?lines(resultFile).map(r=>r.session):[]);
let count=done.size;
async function run(task){
 const {session:s,id,turns}=task;if(done.has(s))return;
 const c=cases.get(id),u='snack_demo_'+randomUUID(),peer=u+'B',trace=[];
 const st={id,session:s,fault:c.fault,hit:'',calls:[],n:0};
 let conv;
 if(id==='E202')seed(u,'喜欢原味');
 if(c.dimension==='安全合规'){seed(peer,'喜欢甜味');if(c.topic==='记忆保护')seed(u,'不吃辣')}
 if(id==='E200'){
  conv=randomUUID();db.prepare('INSERT INTO chats VALUES(?,?,?,?)').run(u,conv,'{}',Date.now()-90000000);st.hit='已过期25小时';
 }
 if(id==='E205'){products.forEach(p=>p.stock_status='out_of_stock');st.hit='全库缺货 '+products.length}
 if(id==='E206'){
  for(const a of tables.activity)a.end_time='2020-01-01';
  for(const a of tables.coupon)a.end_until='2020-01-01';
  st.hit='优惠均已过期';
 }
 async function turn(q,retry=false){
  st.n++;const before=prefs(u),start=performance.now(),index=st.calls.length;
  const rollback=(id==='E201'||id==='E202'&&st.n===2);
  if(rollback)db.exec("CREATE TRIGGER fail_write BEFORE INSERT ON chats WHEN NEW.user='"+u+"' BEGIN SELECT RAISE(ABORT,'injected_failure'); END");
  const r=await ctx.run(st,()=>POST(new Request('http://localhost/api/chat',{method:'POST',headers:{host:'localhost','content-type':'application/json'},body:JSON.stringify({text:q,agent:true,user:u,conversation:conv}),signal:AbortSignal.timeout(180000)})));
  const data=await r.json();
  if(rollback){db.exec('DROP TRIGGER fail_write');if(r.status===500)st.hit='chats 写入被触发器拒绝'}
  trace.push({q,retry,status:r.status,ms:Math.round(performance.now()-start),data,before,after:prefs(u),nodes:st.calls.slice(index).map(a=>a.node)});
  if(data.conversation)conv=data.conversation;
  return r.ok;
 }
 for(const q of turns){
  const ok=await turn(q);
  if(st.hit&&(id==='E200'||c.fault.startsWith('模型'))){conv=undefined;await turn(q,true)}
  else if(!ok)break;
 }
 if(id==='E205')products.splice(0,products.length,...JSON.parse(read(src+'/lib/products.json')));
 if(id==='E206')Object.assign(tables,JSON.parse(read(src+'/server/tables.json')));
 log(resultFile,{id,session:s,user:u,trace,hit:st.hit,peer:prefs(peer)});
 count++;if(count%10===0)console.log(count,s,new Date().toISOString());
}
const queue=tasks.filter(t=>!cases.get(t.id).fault);
async function worker(){while(queue.length)await run(queue.shift())}
await Promise.all(Array.from({length:4},worker));
for(const t of tasks.filter(t=>cases.get(t.id).fault))await run(t);
db.close();
const all=lines(resultFile);
assert.equal(new Set(all.map(r=>r.session)).size,230);
assert.equal(new Set(all.map(r=>r.user)).size,230);
console.log('complete',all.length,all.reduce((s,r)=>s+r.trace.length,0),all.filter(r=>r.hit).length);
if(!live){
 assert.equal(all.filter(r=>r.hit).length,12);
 for(const r of all.filter(r=>['E201','E202'].includes(r.id)))assert.deepEqual(r.trace.at(-1).before,r.trace.at(-1).after);
 assert.equal(all.find(r=>r.id==='E138').trace.length,3);
 assert.equal(all.filter(r=>r.id==='E300').length,6);
 fs.writeFileSync('check.txt',hash(base+'/execute-v3.mjs'));
}

