import {readFileSync} from "node:fs";
import {resolve} from "node:path";
const read=name=>JSON.parse(readFileSync(resolve(process.argv[2],"data",name+".json"),"utf8"));
const runs=read("runs").filter(x=>x.provider==="classroom-fixture");
const cases=read("eval_cases");
console.log("演示记录",runs.length,"不同问题",new Set(runs.map(x=>x.question)).size);
for(const r of runs){
const trace=id=>r.steps.find(x=>x.capabilityId===id);
if(r.question==="每日坚果礼盒买三件，用冬日零食节活动一共多少钱？"){
const total=trace("calculate_price")?.output?.data?.total;
console.log(r.id,r.status,total,total===239.7 && /239\.70?(?!\d)/.test(r.finalReply)?"金额命中，待审语义":"计价或回复异常");
}
if(r.question==="办公室分享，预算 120 元，推荐一款坚果零食"){
console.log(r.id,r.status,trace("query_products")?.input?.query,r.finalReply.includes("海盐苏打饼干")?"需复核品类":"待人工确认");
}}
console.log("参考答案疑似错品类",cases.filter(x=>x.question.includes("推荐一款坚果")&&x.expectedReply?.includes("海盐苏打饼干")).map(x=>x.id));
