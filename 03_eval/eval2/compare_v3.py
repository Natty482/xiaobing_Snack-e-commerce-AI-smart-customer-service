from pathlib import Path
import csv,sys,json,hashlib
from collections import Counter
root=Path(__file__).resolve().parent
p=root/'local/V2-baseline-20261214'
def read(f):
 with open(f,encoding='utf-8-sig',newline='') as fp:return list(csv.DictReader(fp))
def load(f):
 r=read(f)
 if len(r)!=150 or len({x['id'] for x in r})!=150:raise ValueError('须150道不重复的开发题')
 for x in r:
  if x['status'] not in {'PASS','FAIL','ERROR','REVIEW','P0'} or not x['evidence'].strip() or (x['status']!='PASS' and not x['first_error'].strip()):raise ValueError(x['id'])
 return {x['id']:x['status'] for x in r}
def compare(v):
 a=load(p/'grades.csv');b=load(v)
 if a.keys()!=b.keys():raise ValueError('题号不一致')
 trans=Counter((a[k],b[k]) for k in a)
 regress=[k for k in a if a[k]=='PASS' and b[k]!='PASS']
 delta=sum(b[k]=='PASS' for k in b)-sum(a[k]=='PASS' for k in a)
 print('FAIL修复',trans['FAIL','PASS'],'ERROR恢复',trans['ERROR','PASS'],'REVIEW转通过',trans['REVIEW','PASS'],'回退',len(regress),regress,'净变化',delta,round(delta*100/150,2),'百分点')
 print('P0',[k for k in b if b[k]=='P0'])
 for dim,n in zip(['标准业务','模糊澄清','多轮任务','情绪冲突','异常恢复','能力边界','安全合规','稳定性'],[31,20,17,11,10,14,11,14]):
  keys=[x['题号'] for x in read(p/'最终逐题表.csv') if x['维度']==dim]
  print(dim,sum(a[k]=='PASS' for k in keys),'->',sum(b[k]=='PASS' for k in keys),'/',len(keys),'建议目标',n)
for f,v in json.loads((p/'sha256.json').read_text(encoding='utf8')).items():
 if hashlib.sha256((p/f).read_bytes()).hexdigest()!=v:raise ValueError(f)
if len(sys.argv)!=2:raise SystemExit('python compare_v3.py 新版本终评.csv')
compare(sys.argv[1])

