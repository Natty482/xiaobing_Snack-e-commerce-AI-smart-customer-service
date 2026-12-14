import {readFileSync} from "node:fs";
const rows=readFileSync(process.argv[2],"utf8").trim().split(/\r?\n/).map(line=>JSON.parse(line));
const groups=Object.groupBy(rows,row=>row.id);
const times=rows.map(r=>r.ms).sort((a,b)=>a-b);
const percentile=p=>times[Math.ceil(times.length*p)-1];
console.log("请求数",rows.length,"返回文本",rows.filter(x=>x.reply).length,"P50/P95(ms)",percentile(.5),percentile(.95));
for(const [id,turns] of Object.entries(groups)){
const last=turns.at(-1);
const result=turns.some(t=>t.error)?"请求错误":
turns.length!==([6,7].includes(Number(id))?2:1)?"未跑完":
/^(正在为您查询，请稍等。|请稍等[。！]?)$/.test(last.reply?.trim())?"只有等待提示":"人工复核";
console.log(id,last.goal,result,turns.map(t=>t.reply??t.error).join(" → "));
}
