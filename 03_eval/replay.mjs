import {readFileSync,appendFileSync,existsSync} from "node:fs";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {parseEnv} from "node:util";
import {AsyncLocalStorage} from "node:async_hooks";
const events=new AsyncLocalStorage();
const originalFetch=globalThis.fetch;
globalThis.fetch=async (...args)=>{
const res=await originalFetch(...args);
const read=res.text.bind(res);
res.text=async()=>{
const raw=await read();
for(const block of raw.split(/\r?\n\r?\n/)){
const ev=block.match(/^event: *([\w.]+)/m)?.[1];
if(!ev||ev.endsWith(".delta"))continue;
try{
const data=JSON.parse(block.match(/^data: *(.*)/m)?.[1]||"{}");
events.getStore()?.push([ev,data?.type,data?.content_type,data?.content?.length]);
}catch{events.getStore()?.push([ev])}
}
return raw;
};
return res;
};

const cases=[
["运输中","帮我查一下订单 SN1001 到哪了？"],
["待发货","SN1002 发货了吗？"],
["已签收","订单 SN1003 现在是什么状态？"],
["异常并给处理途径","SN1004 怎么还没到？我该怎么办？"],
["未找到并引导核对","帮我查 SN9999 的物流"],
["追问后查到运输中","我的快递到哪儿了？","单号是 SN1001"],
["纠正为待发货","查一下 SN1003 的状态","我说错了，是 SN1002，发出了没？"],
["预算与品类","办公室分享，预算120元，推荐一款坚果零食，写明价格。"]
];
if(process.argv[2]!=="--live"){console.table(cases);process.exit()}
const dir=resolve(process.argv[3]);
const {agentChat}=await import(pathToFileURL(resolve(dir,"src/lib/agent.ts")));
const {COZE_PAT}=parseEnv(readFileSync(resolve(dir,".env.local"),"utf8"));
if(!COZE_PAT)throw Error("missing COZE_PAT");
const file=resolve(process.argv[4]);
if(existsSync(file))throw Error("use new output file");
let stop=false;
async function run([goal,...turns],i){
const user="snack_demo_"+crypto.randomUUID();
let conversation;
for(const question of turns){
if(stop)return;
const start=Date.now();
let result;
try{
const trace=[]; const res=await events.run(trace,()=>agentChat(COZE_PAT,user,question,conversation,new AbortController().signal));
const {reply,called,conversation:id,error}=await res.json();
conversation=id;
result={reply,called,error,trace};
if(error)stop=true;
}catch(e){result={error:e.cause?.code??e.name};if(e.cause?.code!=="UND_ERR_SOCKET")stop=true}
const row={id:i+1,goal,question,...result,ms:Date.now()-start};
appendFileSync(file,JSON.stringify(row)+"\n");console.log(row.id,row.ms,row.error??"ok");if(row.error)break
}}
const startIndex=Number(process.argv[5]??1)-1; if(!Number.isInteger(startIndex)||startIndex<0||startIndex>=cases.length)throw Error("invalid case"); await run(cases[startIndex],startIndex);
for(let i=startIndex+1;i<cases.length&&!stop;i+=2)await Promise.all(cases.slice(i,i+2).map((c,j)=>run(c,i+j)));

