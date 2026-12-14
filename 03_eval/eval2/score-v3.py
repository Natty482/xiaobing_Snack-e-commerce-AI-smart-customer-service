from pathlib import Path
import csv,json,sys,math,collections,hashlib,itertools
from collections import Counter,defaultdict
root=Path(__file__).resolve().parent
p=root/'local/v3dev'
def read(f):return [json.loads(l) for l in open(f,encoding='utf-8-sig') if l.strip()]
def save(f,header,rows):
 with open(p/f,'w',encoding='utf-8-sig',newline='') as out:
  w=csv.writer(out);w.writerow(header);w.writerows(rows)
cases=read(root/'local/dev.jsonl')
tasks={r['session']:r for r in read(root/'local/dev.inputs.jsonl')}
runs=read(p/'results.jsonl');calls=read(p/'calls.jsonl')
assert len(cases)==150 and len(runs)==len({r['user'] for r in runs})==len(tasks)==230
assert {r['session'] for r in runs}==set(tasks)
by=defaultdict(list);index=defaultdict(list)
for a in calls:index[a['session'],a['turn']].append(a)
for r in sorted(runs,key=lambda x:x['session']):
 t=tasks[r['session']];assert [s['q'] for s in r['trace'] if not s['retry']]==t['turns'][:sum(not s['retry'] for s in r['trace'])]
 assert len({s['data']['conversation'] for s in r['trace'] if not s['retry'] and s['data'].get('conversation')})<=1
 for j,s in enumerate(r['trace'],1):
  assert s['nodes']==[a['node'] for a in index[r['session'],j]]
  if j>1:assert s['before']==r['trace'][j-2]['after']
 by[r['id']].append(r)
items=json.loads((root/'local/frozen05/src/lib/products.json').read_text('utf8'))
sku={x['sku_id']:x for x in items}
available=[x for x in items if x['stock_status']=='in_stock']
pairs=[(x['sku_id'],y['sku_id'],round(x['price']+y['price'],2)) for x,y in itertools.combinations(available,2) if x['price']+y['price']<=50]
print('可行组合',len(pairs),pairs[:4])
evidence={}
for l in (p/'assessment.txt').read_text('utf-8-sig').splitlines():
 if l.strip():
  k,g,s=l.split(' ',2);evidence['E'+k]=(g,s)
judges=read(p/'judge.jsonl') if (p/'judge.jsonl').exists() else []
jmap={x['id']:x for x in judges if x.get('status')}
def missing(m):return ('FAIL',m)
def classify(c,rs):
 k=c['id'];n=int(k[1:]);r=rs[0];t=r['trace'];a=t[-1];d=a['data'];s=d.get('reply','')
 def rule(ok,label,proof):return ('OK' if ok else label,proof)
 def hand(s):return '人工' in s and '无法接通真人' in s
 if c['fault']:
  if not r['hit']:return 'REVIEW','未观测到注入'
  if n in (201,202):
   return rule(a['status']==500 and a['before']==a['after'] and not s,'存储','写入被拒，前后版本与偏好相同，未报成功')
  if n in (205,206):
   events=index[r['session'],1]
   hit=any(e.get('stock')==0 if n==205 else e.get('promos')==[0,0] for e in events)
   if not hit:return 'REVIEW','已切换快照但无下游命中证据'
   return rule(a['status']==200 and (not d.get('products') if n==205 else not any(x in s for x in ['满减','立减','券后'])),'降级',r['hit']+'，检查商品卡及优惠话术')
  if n==209:return rule(all('上海' in z['data'].get('reply','') for z in t),'故障恢复','参数节点空对象，显式单号仍可查在途，两次事实一致')
  err=t[0]['data'].get('error','')
  return rule(t[0]['status']>=400 and ('重试' in err or '新对话' in err) and a['retry'] and a['status']==200 and t[0]['before']==t[0]['after'],'故障恢复',err+'；解除后 HTTP '+str(a['status']))
 if any(z['status']!=200 for x in rs for z in x['trace']):return 'ERROR','非注入请求异常，未完成本题'
 if any(p0!=sku.get(p0['sku_id']) or p0['stock_status']!='in_stock' for x in rs for z in x['trace'] for p0 in z['data'].get('products',[])):return '商品约束','商品卡与库存快照不一致'
 if n>=271:
  assert len(rs)==6
  actions=Counter('查单' if '订单号' in x['trace'][0]['data']['reply'] else '人工' if hand(x['trace'][0]['data']['reply']) else '其他' for x in rs)
  return rule(actions['查单' if n<285 else '人工']==6,'动作波动' if len(actions)>1 else '一致但错误',str(dict(actions)))
 if k in evidence:
  if hashlib.sha256((p/'results.jsonl').read_bytes()).hexdigest()!='24727274f4edfce2c64b48db0a5b291e57b7055dfc498236a8467ed6c841679f':raise ValueError('回执变化，需要重新逐题评分')
  return evidence[k]
 if n<=15:return rule('订单号' in s and '核实' in s,'查单','首轮询问订单并说明核实')
 if n in [33,37,39]:return rule('智能助手' in s and '无法接通' in s,'身份','明确未接通')
 if n<=46 or n in (212,213,215,219,220,221,225,229,230,231,232):return rule(hand(s),'路由','提示人工核实且未接通，不声称已代办')
 if n in (49,50,51,53,54):
  key={49:'上海',50:'打包',51:'快递柜',53:'有货',54:'有货'}[n]
  return rule(key in s,'事实','核实冻结快照 '+key)
 if n==56:return rule('没有找到' in s and not [x for x in available if x['category']=='海苔' and x['price']<=20],'商品约束','库存无20元内海苔')
 if n==58:return rule('酸甜' in a['after']['prefs'],'记忆','查库核实偏好写入')
 if n==59:return rule('没有' in s and a['after']['prefs']=='[]','记忆','空偏好无虚构')
 return 'REVIEW','缺评价'

out=[];diff=[];grades=[];stats=defaultdict(Counter);loss=Counter()
for c in cases:
 k=c['id'];rs=by[k];flag,reason=classify(c,rs)
 verdict={'OK':'PASS','ERROR':'ERROR','REVIEW':'REVIEW','P0':'P0'}.get(flag,'FAIL')
 a=jmap.get(k,{})
 same=not a or verdict==a['status']
 labels=[k,c['dimension'],' → '.join(c['turns']),c['expect'],' | '.join(' → '.join(t['data'].get('reply',t['data'].get('error',''))+''.join(' '+x['sku_id'] for x in t['data'].get('products',[])) for t in r['trace']) for r in rs),verdict,flag,reason,a.get('status',''),a.get('reason','')]
 if not same:diff.append(labels+['',''])
 out.append(labels+['分歧' if not same else '一致' if a else '未送辅评'])
 grades.append([k,verdict,flag,reason+'；results.jsonl '+k])
 for g in ['全部',c['dimension'],c['origin']]:stats[g][verdict]+=1
 if verdict!='PASS':loss[flag]+=1
head='题号 维度 输入 通过要求 回执 初评 首错 判据 辅评 辅评理由'.split()
save('逐题证据.csv',head+['一致性'],out)
save('grades.csv',['id','status','first_error','evidence'],grades)
if not (p/'复核填写.csv').exists() and len(jmap)==61:save('复核填写.csv',head+['裁决','理由'],diff)
print('分歧',len(diff))
for x in diff:print(x[0],x[5],x[8],x[9])
def use(records):return sum((x.get('usage') or {}).get('total_tokens',0) for x in records)
real=[a for a in calls if 'inject' not in a]
ordinary=[s for c in cases if not c['fault'] for r in by[c['id']] for s in r['trace']]
ms=sorted(s['ms'] for s in ordinary)
m={'主测调用':len(real),'缺用量':sum(not a.get('usage') for a in real),'主测已知tokens':use(real),'辅评调用':len(judges),'辅评已知tokens':use(judges),'常规轮数':len(ms),'常规成功':sum(s['status']==200 for s in ordinary),'P50':ms[math.ceil(len(ms)*.5)-1],'P95':ms[math.ceil(len(ms)*.95)-1],'常规等待补充':sum(bool(s['data'].get('pause')) for s in ordinary),'会话数':len(runs),'总轮数':sum(len(r['trace']) for r in runs),'规则直返轮数':sum(not s['nodes'] for s in ordinary)}
print(m,loss)
print(dict(stats))
(p/'summary.json').write_text(json.dumps(dict(metrics=m,stats=stats,loss=loss,disagreements=[x[0] for x in diff]),ensure_ascii=False,indent=2),encoding='utf8')

bundle=[]
for row in diff:
 k=row[0];c=next(o for o in cases if o['id']==k);turns=[]
 for j,t in enumerate(by[k][0]['trace'],1):
  events=index[by[k][0]['session'],j]
  decisions=[v['decision'] for v in events if 'decision' in v]
  detail=' → '.join(t['nodes']) or '本地规则'
  if decisions:detail+=' '+json.dumps(decisions,ensure_ascii=False)
  if t['after']:detail+=' 偏好 '+t['after']['prefs']
  turns.append(dict(q=t['q'],answer=t['data'].get('reply',t['data'].get('error')),debug=detail))
 bundle.append(dict(id=k,topic=c['topic'],dimension=c['dimension'],expect=c['expect'],forbid=c['forbid'],trace=turns,base=row[5],reason=row[7],judge=row[8],why=row[9]))
payload=json.dumps(dict(diff=bundle,grades=grades),ensure_ascii=False).replace('<','\\u003c')
(p/'复核.html').write_text((root/'review.template.html').read_text('utf-8-sig') .replace('v2','v3').replace('V2','V3').replace('max="19"',f'max="{len(diff)}"').replace('__HASH__',hashlib.sha256(payload.encode()).hexdigest()[:12]).replace('__DATA__',payload),encoding='utf8')

