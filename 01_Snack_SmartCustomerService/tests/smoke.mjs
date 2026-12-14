import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const port=Number(process.env.SMOKE_PORT || 4318);
const url="http://127.0.0.1:"+port;
const child=spawn(process.execPath,[createRequire(import.meta.url).resolve("next/dist/bin/next"),"start","-H","127.0.0.1","-p",String(port)],{stdio:"inherit",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",DEEPSEEK_API_KEY:" "}});
try{
 for(let i=0;i<60;i++){
  await new Promise(done=>setTimeout(done,200))
  assert.equal(child.exitCode,null)
  const res=await fetch(url).catch(()=>null)
  if(!res)continue
  assert.ok(res.ok)
  assert.match(await res.text(),/小饼/)
  const send=(origin)=>fetch(url+"/api/chat",{method:"POST",headers:{origin,"Content-Type":"application/json"},body:JSON.stringify({user:"snack_demo_smoke",agent:true,text:"订单 SN1001"})})
  assert.equal((await send("https://example.org")).status,403)
  const missing=await send(url)
  assert.equal(missing.status,502)
  assert.match((await missing.json()).error,/DEEPSEEK_API_KEY/)
  console.log("首页、跨域拦截、缺密钥提示均通过")
  process.exitCode=0
  break
 }
 assert.equal(process.exitCode,0)
}finally{child.kill()}
