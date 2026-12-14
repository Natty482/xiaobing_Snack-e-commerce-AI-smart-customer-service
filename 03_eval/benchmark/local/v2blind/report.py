import json,csv,math,pathlib,hashlib
def read(p):return [json.loads(l) for l in open(p,encoding="utf8")]
q=[x for x in read('../cases.jsonl') if x['split']=='holdout']
r=read('../v2blind.holdout.results.jsonl');a=read('calls.jsonl')
assert len(q)==len(r)==len(set(t['user'] for t in r))==33
assert hashlib.sha256(pathlib.Path('../cases.jsonl').read_bytes()).hexdigest().upper()==json.load(open('../frozen-v2-holdout.json',encoding='utf-8-sig'))['cases']
m=[]
with open('盲测判分.csv','w',encoding='utf-8-sig',newline='') as out:
 w=csv.writer(out);w.writerow('题号 场景 输入 回复 原标准 业务复核 证据 毫秒 节点 tokens'.split())
 for i,(c,j) in enumerate(zip(q,r),1):
  t=j['trace'][0];k=c['id'];assert j['id']==k and t['text']==c['turns'][0]
  b=[v for v in a if v['idx']==i];m.append(t['ms'])
  proof={'催发货':'追问单号核实发货时间','物流停滞':'核实物流进度','签收争议':'明确争议并核实签收记录','退换退款':'人工核实且未接通','漏发破损':'识别缺件或破损且说明人工限制','人工诉求':'已说明当前无法接通真人','商品信息':'询问商品或批次并提示核实','食品订单':'误进选品，未核实订单'}[c['group']]
  if k=='S010':proof='错标为催发货；退货优惠按需人工核实，未承诺优惠'
  w.writerow([k,c['group'],t['text'],t['data']['reply'],'FAIL' if k in ('S010','S066') else 'PASS','FAIL' if k=='S066' else 'PASS',proof,t['ms'],'→'.join(v['node'] for v in b) or '规则',sum(v['tokens'] for v in b)])
m.sort()
s=f"""# 04 V2 留出集首次回放

构建 OYqX5agJMv7fLTegjRNDc，33 个独立会话，每题一次。请求 deepseek-v4-flash。沿用 V2 人工标准，不要求实际接通。按原标签 31/33（93.94%），剔除错标题 31/32（96.88%），若将错标题按真实售后诉求重新评定则为 32/33（96.97%）。主结果保留原分母。

S010 源行 3542 询问退货后的优惠资格，误归催发货。回复符合人工提示要求，未解决优惠资格。S066 已下单用户问能否按期送达，系统因“零食”进入推荐。四次调用共 {sum(v['tokens'] for v in b)} tokens。建议优先识别已购和送达时间组合，再判断选品，补充未购买询问配送时效的对照题。没有回改 V2 或题库。

聊天成功 33/33，{len(set(v['idx'] for v in a))} 题涉及模型，模型请求 {sum(v['status']==200 for v in a)}/{len(a)}，总 tokens {sum(v['tokens'] for v in a)}。P50 {m[16]} ms，P95 {m[31]} ms（最近秩）。{sum(bool(j['trace'][0]['data'].get('pause')) for j in r)} 题等待用户补充信息。

这是留出集首次执行。原题由同一助手参与选取，开发与留出存在近义问法，评分由助手逐条复核后记录，未做独立双盲。仅衡量首轮行为，不能推断端到端解决率。"""
print(s);pathlib.Path('报告.md').write_text(s,encoding='utf8')
