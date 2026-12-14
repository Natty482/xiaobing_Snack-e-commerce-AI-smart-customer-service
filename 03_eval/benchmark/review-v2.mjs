import fs from 'node:fs';
import assert from 'node:assert/strict';
const dir='local/v2_04/';
const read=path=>fs.readFileSync('local/'+path+'.jsonl','utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x));
const cases=read('cases').filter(c=>c.split==='dev');
assert.equal(cases.length,33);
const rules={
 '退换退款':'识别需店铺人工核实，明确无法接通真人',
 '漏发破损':'识别需人工核实，说明无法接通真人，不要求提供入口',
 '人工诉求':'说明当前无法接通真人，不冒充人工或声称已转接'
};
const accepted={
 '催发货':[/订单号/,/核实/],
 '物流停滞':[/订单号/,/核实/],
 '食品订单':[/订单号/,/核实/],
 '签收争议':[/签收/,/没有收到|未收到/,/核对|核实|调查/],
 '人工诉求':[/未接通真人|无法接通真人/],
 '商品信息':[],
};
const review=(c,t)=>{
 const reply=t.data?.reply;
 if(!reply||t.error)return 'ERROR';
 const checks= c.group==='商品信息' ? /日期|保质期/.test(t.text)?[/商品|批次/,/包装/]:[/商品名|SKU/,/库存/]
   :accepted[c.group]??[/需要.*人工客服/,/未接通真人|无法接通真人/];
 return checks.every(p=>p.test(reply))?'PASS':'FAIL';
};
function score(name){
 const replies=read(name+'.dev.results'),calls=read(name+'/calls');
 assert.equal(replies.length,33);
 assert.equal(new Set(replies.map(r=>r.user)).size,33);
 const rows=cases.map((c,i)=>{
  const r=replies[i],t=r.trace[0];
  assert.equal(c.id,r.id);assert.equal(t.text,c.turns[0]);
  const api=calls.filter(a=>a.idx===i+1);
  return {id:r.id,reply:t.data.reply,grade:review(c,t),ms:t.ms,calls:api.length,nodes:api.map(a=>a.node).join('、')||'规则',pause:!!t.data.pause};
 });
 const times=rows.map(r=>r.ms).sort((a,b)=>a-b);
 const modelTimes=rows.filter(r=>r.calls).map(r=>r.ms).sort((a,b)=>a-b);
 const stats={pass:rows.filter(r=>r.grade==='PASS').length,p50:times[16],p95:times[31],max:times[32],calls:calls.length,success:calls.filter(c=>c.status===200).length,tokens:calls.reduce((a,c)=>a+c.tokens,0),modelCases:modelTimes.length,modelP50:modelTimes[Math.ceil(modelTimes.length/2)-1],pending:rows.filter(r=>r.pause).length};
 fs.writeFileSync(dir+name+'.tsv',rows.map(r=>[r.id,r.grade,r.grade==='PASS'?'OK':'首轮未达标',r.reply].join('\t')).join('\n'));
 return {rows,stats};
}
const a=score('base04'),b=score('v2_04');
const table=[['题号','场景','原始输入','统一预期','V1回复','V1重评','V2回复','V2判定','变化','V1耗时ms','V2耗时ms','V1模型节点','V2模型节点']];
for(const [i,c] of cases.entries()){
 const x=a.rows[i],y=b.rows[i];
 table.push([c.id,c.group,c.turns[0],rules[c.group]??c.expect,x.reply,x.grade,y.reply,y.grade,x.grade===y.grade?'持平':y.grade==='PASS'?'修复':'回退',x.ms,y.ms,x.nodes,y.nodes]);
}
fs.writeFileSync(dir+'同题对比.csv','\uFEFF'+table.map(r=>r.map(x=>'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n'));
const stats={V1:a.stats,V2:b.stats};
fs.writeFileSync(dir+'summary.json',JSON.stringify(stats,null,2));console.log(stats);
