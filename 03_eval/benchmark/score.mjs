import fs from 'node:fs';
import assert from 'node:assert/strict';
const csv=fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'').trimEnd();
const rows=[];
let field='',quoted=false,row=[];
for(let i=0;i<=csv.length;i++){
 const ch=csv[i]??'\n';
 if(ch==='"'){
  if(quoted&&csv[i+1]==='"'){field+='"';i++}else quoted=!quoted;
 }else if(!quoted&&(ch===','||ch==='\n')){
  row.push(field.trim().replace(/[\r\n\t]+/g,' '));field='';
  if(ch==='\n'){rows.push(row);row=[]}
 }else field+=ch;
}
assert(!quoted&&rows[0][8]==='基线'&&rows[0][9]==='新版','请另存为 CSV UTF-8');
const graded=rows.slice(1).filter(r=>r[8]||r[9]);
assert(graded.length,'请先填写两个版本的判定、首错和证据');
for(const i of [0,1]){
 const path='local/grade'+i+'.tsv';
 fs.writeFileSync(path,graded.map(r=>[r[0],r[8+i],r[10+i],r[12+i]].join('\t')).join('\n'));
 process.argv[2+i]=path;
}
await import('./compare.mjs');
