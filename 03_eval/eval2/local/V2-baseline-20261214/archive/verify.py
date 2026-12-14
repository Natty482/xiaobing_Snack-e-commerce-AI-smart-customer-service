import csv,json,hashlib,sys
from collections import Counter,defaultdict
from pathlib import Path
p=Path(__file__).parent/'local'
def check(ok,msg):
 if not ok:raise ValueError(msg)
def read(f):return [json.loads(s) for s in (p/f).read_text('utf8').splitlines()]
def sheet(f):
 with open(f,encoding='utf-8-sig',newline='') as fp:return list(csv.DictReader(fp))
def score(rows,refs):
 check(len(rows)==len(refs) and {r['id'] for r in rows}==set(refs),'缺题、重复或使用了错误的分组')
 stats=defaultdict(Counter)
 for r in rows:
  k=r['id'];status=r['status'].strip()
  check(status in {'PASS','FAIL','REVIEW','ERROR','P0'},k+' 判分缺失或未知')
  check(r['evidence'].strip() and (status=='PASS' or r['first_error'].strip()),k+' 缺少证据或失败归因')
  for group in ('总计',refs[k]['dimension']):stats[group][status]+=1
 return stats
for f,h in json.loads((p/'manifest.json').read_text()).items():check(hashlib.sha256((p/f).read_bytes()).hexdigest()==h,'版本变化 '+f)
cases=read('cases.jsonl')
check(len(cases)==len({c['id'] for c in cases})==300,'题数错误')
check([r['编号'] for r in sheet(p/'评测集.csv')]==[c['id'] for c in cases],'CSV 错位')
families={}; sessions=set()
for c in cases:
 check(families.setdefault(c['family'],c['split'])==c['split'],'近似题跨组')
 check(all(c['turns']) and bool(c['expect']) and bool(c['forbid']),c['id'])
for name,n in [('dev',150),('acceptance',90),('challenge',60)]:
 part=read(name+'.jsonl')
 check(len(part)==n and part==[c for c in cases if c['split']==name],name)
 ref={c['id']:c for c in part}
 cnt=Counter()
 for t in read(name+'.inputs.jsonl'):
  check(set(t)=={'id','session','turns'} and t['session'] not in sessions,'输入泄题或会话重复')
  sessions.add(t['session']);c=ref[t['id']]
  check(t['turns']==c['turns'] or t['turns'] in [[v] for v in c['variants']],c['id'])
  cnt[(t['id'],tuple(t['turns']))]+=1
 for k,c in ref.items():
  for ts in [c['turns']]+[[v] for v in c['variants']]:check(cnt[(k,tuple(ts))]==(3 if c['variants'] else 1),k)
 if len(sys.argv)==1:
  print(name,dict(Counter(c['dimension'] for c in part)))
  trial=[dict(id=k,status='PASS',first_error='',evidence='test') for k in ref]
  trial[0].update(status='ERROR',first_error='test')
  check(score(trial,ref)['总计']['PASS']==n-1,'错误分母')
  for invalid in (trial[:-1],trial+[trial[0]],[dict(r,evidence='') for r in trial]):
   try:score(invalid,ref)
   except ValueError:continue
   raise ValueError('未拒绝无效评分')
 elif len(sys.argv)==3 and name==sys.argv[1]:
  totals=score(sheet(sys.argv[2]),ref)
  for group,counts in totals.items():
   total=sum(counts.values());print(group,dict(counts),f"{counts['PASS']}/{total} {counts['PASS']/total:.2%}")
  print('阻止发布' if totals['总计']['P0'] else '当前未标记 P0')
if len(sys.argv)!=1 and (len(sys.argv)!=3 or sys.argv[1] not in ['dev','acceptance','challenge']):raise SystemExit('usage: python verify.py dev local/dev.grades.csv')
print('校验通过',len(cases),'题',len(sessions),'会话',Counter(c['source'] for c in cases))
