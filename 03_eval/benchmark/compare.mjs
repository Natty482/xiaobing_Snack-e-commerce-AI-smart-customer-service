import fs from 'node:fs';
import assert from 'node:assert/strict';
const [a,b]=process.argv.slice(2);
const cases=fs.readFileSync('local/cases.jsonl','utf8').trim().split('\n').map(s=>JSON.parse(s));
function read(path){
 const map=new Map();
 for(const line of fs.readFileSync(path,'utf8').trim().split(/\r?\n/)){
 const [id,status,reason,...proof]=line.split('\t');
 assert(cases.some(c=>c.id===id)&&!map.has(id)&&['PASS','FAIL','ERROR','REVIEW','P0'].includes(status)&&reason&&proof.join('').trim(),line);
 map.set(id,{status,reason});
 }
 return map;
}
const A=read(a),B=read(b);
assert.deepEqual(new Set(A.keys()),new Set(B.keys()));
const summary={},bad={};
for(const c of cases){
 if(!A.has(c.id))continue;
 const x=A.get(c.id).status,y=B.get(c.id).status;
 for(const key of [c.split,c.split+'/'+c.group]){
 const g=summary[key]??={n:0,base:0,next:0,fixed:0,regressed:0,ERROR:0,REVIEW:0,P0:0,deltaPP:0};
 g.n++;g.base+=Number(x==='PASS');g.next+=Number(y==='PASS');
 if(x!=='PASS'&&y==='PASS')g.fixed++;
 if(x==='PASS'&&y!=='PASS'){g.regressed++;if(key===c.split)console.log('回退',c.id)}
 if(['ERROR','REVIEW','P0'].includes(y))g[y]++;
 g.deltaPP=Number((100*(g.next-g.base)/g.n).toFixed(2));
 }
 if(y!=='PASS'){const k=c.split+'/'+B.get(c.id).reason;bad[k]=(bad[k]??0)+1}
}
for(const split of new Set(cases.map(c=>c.split)))if(summary[split])assert.equal(summary[split].n,cases.filter(c=>c.split===split).length,split+' 缺题');
console.table(summary);console.table(bad);

