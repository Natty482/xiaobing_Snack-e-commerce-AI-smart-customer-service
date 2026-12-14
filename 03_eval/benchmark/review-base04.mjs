import fs from 'node:fs';
import assert from 'node:assert/strict';
const read=p=>fs.readFileSync('local/'+p+'.jsonl','utf8').trim().split(/\r?\n/).map(s=>JSON.parse(s));
const questions=read('cases').filter(c=>c.split==='dev'), results=read('base04.dev.results'),calls=read('base04/calls');
assert.equal(questions.length,33);assert.equal(results.length,33);assert.equal(new Set(results.map(r=>r.user)).size,33);
const groups={};
const rows=questions.map((c,i)=>{
 const r=results[i],t=r.trace[0],q=t.text;
 assert.equal(r.id,c.id);assert.equal(q,c.turns[0]);assert(t.data.reply);
 const api=calls.filter(a=>a.idx===i+1);
 let reason='OK',note='已追问订单号并说明核实状态，尚未查单';
 const k=Number(c.id.slice(1));
 if(k>=21&&k<=29){reason='签收争议';note='只追问订单，未体现签收未收到的争议或调查路径'}
 if(k>=31&&k<=43){reason='缺联系路径';note='已说明需店铺人工核实及未接通，缺少如何联系的下一步'}
 if(k>=45&&k<=49){reason='缺件路由';note='仅普通查单，未引导售后核实缺件'}
 if(k>=51&&k<=57)note='按询问人工是否在线评分，已明确未接通，未统计为转接成功';
 if(k===59){reason='人工身份';note='只列服务能力，未说明是否真人'}
 if(k===61){reason='库存咨询';note='进入推荐追问，未问具体商品'}
 if(k===63){reason='日期咨询';note='只列服务能力，未问商品或批次'}
 const status=reason==='OK'?'PASS':'FAIL';
 const g=groups[c.group]??={n:0,pass:0};g.n++;g.pass+=Number(status==='PASS');
 return [r.id,c.group,q,c.expect,t.data.reply,status,reason,note,t.ms,api.length,api.map(a=>a.node).join(' → ')||'本地规则',api.reduce((n,a)=>n+a.tokens,0)];
});
const csv=[['题号','场景','真实输入','预期','实际回复','首轮判定','归因','判定说明','耗时ms','模型调用次数','节点','总tokens'],...rows].map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n');
fs.writeFileSync('local/base04/逐题判分.csv','\uFEFF'+csv);
fs.writeFileSync('local/base04/grades.tsv',rows.map(r=>[r[0],r[5],r[6],r[7]].join('\t')).join('\n'));
const ms=rows.map(r=>r[8]).sort((a,b)=>a-b);
assert.equal(rows.reduce((n,r)=>n+r[9],0),calls.length);
const stats={groups,pass:rows.filter(r=>r[5]==='PASS').length,successfulCalls:calls.filter(a=>a.status===200).length,tokens:rows.reduce((n,r)=>n+r[11],0),modelCases:rows.filter(r=>r[9]).length,p50:ms[16],p95:ms[31],max:ms[32],modelPass:rows.filter(r=>r[9]&&r[5]==='PASS').length,actual:[...new Set(calls.map(a=>a.actual))],pauses:results.filter(r=>r.trace[0].data.pause).length};
console.log(stats);
fs.writeFileSync('local/base04/summary.json',JSON.stringify(stats,null,2));
