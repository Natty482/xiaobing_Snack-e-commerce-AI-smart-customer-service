import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

// Input is one row per deduplicated, eligible issue. Unknown evidence stays in the denominator.
function summarize(rows){
  const seen=new Set();
  const groups=new Map();
  for(const row of rows){
    const {issue_id,variant,intent,mature,evidence,human,recontact,critical}=row;
    if(![issue_id,variant,intent].every(v=>typeof v==="string"&&v.trim()) ||
       seen.has(issue_id) || typeof mature!=="boolean" ||
       ![evidence,human,recontact,critical].every(v=>typeof v==="boolean"||v===null))
      throw Error("Invalid or duplicate issue: "+issue_id);
    seen.add(issue_id);
    if(!mature)continue;
    const solved=evidence===true && human===false && recontact===false && critical===false;
    for(const key of [JSON.stringify([variant]),JSON.stringify([variant,intent])]){
      const group=groups.get(key)??{n:0,solved:0,unknown:0,critical:0};
      group.n++;
      group.solved+=Number(solved);
      group.unknown+=Number([evidence,human,recontact,critical].includes(null));
      group.critical+=Number(critical===true);
      groups.set(key,group);
    }
  }
  return Object.fromEntries([...groups].map(([key,g])=>[key,{...g,rate:g.solved/g.n}]));
}
if(process.argv[2]){
  console.table(summarize(readFileSync(process.argv[2],"utf8").trim().split(/\r?\n/).map(s=>JSON.parse(s))));
}else{
  const one={issue_id:"1",variant:"A",intent:"物流",mature:true,evidence:true,human:false,recontact:false,critical:false};
  const rows=[{}, {human:true},{recontact:true},{evidence:null},{critical:true},{mature:false}].map((v,i)=>({...one,...v,issue_id:String(i)}));
  assert.deepEqual(summarize(rows)['["A"]'],{n:5,solved:1,unknown:1,critical:1,rate:0.2});
  assert.throws(()=>summarize([one,one]));
  console.log("模拟数据自检通过");
}
