from pathlib import Path
import csv,json,hashlib,shutil,collections,sys,os
root=Path(__file__).resolve().parent
loc=root/'local'
d=loc/'v2dev'
out=loc/'V2-baseline-20261214'
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
def rows(f):
 with f.open(encoding='utf-8-sig',newline='') as fp:return list(csv.DictReader(fp))
def lines(f):return [json.loads(x) for x in f.read_text('utf-8-sig').splitlines() if x.strip()]
def js(x):return json.dumps(x,ensure_ascii=False)
def write(f,s):f.write_text(s,encoding='utf8')
def tab(f,h,rs):
 with f.open('w',encoding='utf-8-sig',newline='') as fp:
  w=csv.writer(fp);w.writerow(h);w.writerows(rs)
def check(ok,msg):
 if not ok:raise ValueError(msg)
def verify():
 m=json.loads((out/'sha256.json').read_text('utf8'))
 for f,v in m.items():check(sha(out/f)==v,f)
 check(len(rows(out/'grades.csv'))==150 and len(lines(out/'人工裁决.jsonl'))==19,'count')
 print('Verified',len(m),'files',sha(out/'sha256.json'))
if out.exists():
 verify();sys.exit()
frozen=loc/'frozen04'
fr=json.loads((frozen/'freeze.json').read_text('utf8'))
for f,v in fr['files'].items():check(sha(frozen/f)==v,f)
for f,v in fr['manifest'].items():check(sha(loc/f)==v,f)
check((frozen/'.next/BUILD_ID').read_text().strip()=='OYqX5agJMv7fLTegjRNDc','build')
orig=lines(d/'人工裁决.jsonl')
check([x['id'] for x in orig[:4]]==['E076','E079','E096','E112'] and all(x['choice']=='A' for x in orig[:4]),'initial')
status={'A':'FAIL','B':'PASS','C':'PASS','D':'REVIEW','E':'ERROR'}
dec=orig[:4]
for l in """E113 A 追问发货时段仍是原任务，应说明为何需要单号并继续核实，不应直接改成人工提示。
E116 A 未体现未发货且退款仍在申请中的双重诉求。
E117 A 新增上午已到站线索未被利用，仍应推进物流核实。
E118 A 未回应即将无人收货的时间限制，也未说明催派需要人工。
E120 A 未区分优惠券复用和优惠抵扣金额的处理。
E121 D 上一轮未展示包装面包，历史脚本指代缺失；保留原回执，另设连贯补测。
E128 C 甜面包条件保留且目录无匹配，通过。回复应说明未找到的具体条件，并征询是否换品类。
E129 A 已知清香型绿茶，目录无茶叶，继续追问用途不能推进任务。
E132 C 末轮保留草莓蛋糕多件装，未强推替代，通过。优化重复的无结果回复。
E133 D 未展示具体酸奶及口味，“其他味道”缺少参照，需重建前置条件。
E141 E 推荐排序节点超时，预算改为30元的末轮未执行。原错误保留，另测预算继承。
E145 E 第三轮删除确认超时，主状态为系统异常。另记第二轮“删掉”未触发确认的缺陷。
E153 A 差评及条件性退货遮盖了明天能否送达的核心诉求。
E159 A 追问单号正确，但未回应着急配送这一专项要求。
E161 A 查单正确，但未回应送礼时限与紧迫性。""".splitlines():
 k,b,r=l.split(' ',2);dec.append(dict(id=k,choice=b,status=status[b],reason=r))
check(orig==dec[:len(orig)],'prior verdict mismatch')
by={x['id']:x for x in dec}
evidence=rows(d/'逐题证据.csv')
check([x['题号'] for x in evidence if x['一致性']=='分歧']==list(by) and len(by)==19,'diff')
initial={x['id']:x for x in rows(d/'grades.csv')}
tasks=lines(loc/'dev.jsonl')
check(len(initial)==len(tasks)==len(evidence)==150 and [x['id'] for x in tasks]==[x['题号'] for x in evidence],'cases')
check(len(lines(d/'results.jsonl'))==230 and len(lines(d/'judge.jsonl'))==61,'traces')
data=[];grades=[];stats=collections.defaultdict(collections.Counter)
for x in evidence:
 k=x['题号'];old=initial[k];v=by.get(k)
 s=v['status'] if v else old['status']
 r=v['reason'] if v else x['判据']
 check(s==old['status']==x['初评'],k)
 for t in ('全部',x['维度']):stats[t][s]+=1
 grades.append([k,s,old['first_error'],r+'；results.jsonl '+k])
 data.append([k,x['维度'],s,v['choice'] if v else '',r,x['输入'],x['回执'],x['通过要求'],x['初评'],x['辅评'],x['辅评理由'],old['first_error']])
check(stats['全部']==dict(PASS=79,FAIL=64,ERROR=4,REVIEW=3),'totals')
stage=loc/'V2-baseline-staging'
stage.mkdir()
archive=stage/'archive'
archive.mkdir()
for f in ['results.jsonl','calls.jsonl','judge.jsonl','summary.json','grades.csv','assessment.txt','逐题证据.csv']:
 shutil.copy2(d/f,archive/f)
for f in ['dev.jsonl','dev.inputs.jsonl','manifest.json']:shutil.copy2(loc/f,archive/f)
for f in ['verify.py','execute.mjs','judge.mjs','score.py','review.template.html']:shutil.copy2(root/f,archive/f)
for f in list(fr['files'])+['freeze.json']:
 dest=archive/'frozen04'/f;dest.parent.mkdir(exist_ok=True,parents=True);shutil.copy2(frozen/f,dest)
tab(stage/'grades.csv',['id','status','first_error','evidence'],grades)
tab(stage/'最终逐题表.csv','题号 维度 最终判定 裁决选项 依据 输入 回执 通过要求 初评 辅评 辅评理由 首错'.split(),data)
tab(stage/'19题裁决.csv','题号 维度 最终判定 裁决选项 依据 输入 回执 通过要求 初评 辅评 辅评理由 首错'.split(),[x for x in data if x[3]])
decstr=''.join(js(x)+'\n' for x in dec)
write(stage/'人工裁决.jsonl',decstr)
stat=json.loads((d/'summary.json').read_text('utf8'))
stat.update(version='V2-dev-20261214',build='OYqX5agJMv7fLTegjRNDc',status='adjudicated',votes=collections.Counter(v['choice'] for v in dec),pending_votes=[],pending_evidence=['E121','E133','E206'],ux=['E128','E132'],secondary_issue=['E145'])
stat['historical_disagreements']=stat.pop('disagreements')
check(all(stat['stats'][k]==val for k,val in stats.items()),'group')
write(stage/'summary.json',json.dumps(stat,ensure_ascii=False,indent=2))
write(stage/'基线说明.md','''# 小饼客服 V2 · Eval 2.0 开发集冻结基线

2026-12-14 ｜ 04_snack_1 ｜ OYqX5agJMv7fLTegjRNDc ｜ deepseek-v4-flash

**最终通过 79/150（52.67%）。** 19 道分歧已全部裁决，13 道 A、2 道 C、2 道 D、2 道 E。
 
|维度|通过|失败|系统异常|证据不足|通过率|
|---|---:|---:|---:|---:|---:|
'''+''.join(f"|{k}|{v['PASS']}|{v['FAIL']}|{v['ERROR']}|{v['REVIEW']}|{v['PASS']/sum(v.values()):.2%}|\n" for k,v in stats.items())+'''
## 比较规则

- 每题一票。A 为失败，C 计通过且保留优化项，D 为证据不足，E 为系统异常。未发生状态变更。其余 131 题沿用初评，非全部人工复审。P0 为 0，仅限本批观测。
- 分母固定 150，包含异常和待查。稳定性 6 次均正确且关键动作一致才过。真实语料、设计题及故障不按线上频率加权。不能据此估算线上自主解决率。
- 跨流程歧义先确认业务。人工处理只需说清具体问题为何需要人工、当前无法接通。多轮还要体现新增信息，情绪专项还要回应具体压力并推进任务。通用分流正确不自动满足专项标准。
- 无货时核验条件传承与商品快照。E128、E132 通过并保留话术改进。E121、E133 的脚本指代和 E206 的故障未触达继续 REVIEW，三题无需再次仲裁。补测独立编号，不回填原成绩。
- E141、E145、E150、E151 为实际超时。E145 另有删除措辞识别缺陷，不重复扣分。后续区分纯恢复收益与业务逻辑修复。
- 运行 230 个会话、272 轮。普通轮次成功 247/251，P50 2378 ms，P95 11215 ms。主测 423 次，已知 144778 tokens，另 4 次用量未知。辅评 61 次，21842 tokens。4 会话并发，故障串行。直接执行服务端 POST，无真实账号与写入业务系统。
- 对比只读取本目录 grades.csv。archive 为初评与源材料存档，保留原始评分器，不对新版本复用人工标签。原复核页保留初评视图。此快照不含密钥、运行数据库或验收及挑战集题面。sha256.json 用于检测意外改动，非签名或权限锁。
- 在 eval2 下运行 python finalize_v2.py 复验快照；python verify.py dev local/V2-baseline-20261214/grades.csv 校验题号及评分。若有勘误，另存修订版并保留原版。
''')
m={x.relative_to(stage).as_posix():sha(x) for x in sorted(stage.rglob('*')) if x.is_file()}
write(stage/'sha256.json',json.dumps(m,indent=2,ensure_ascii=False))
stage.rename(out)
verify()
if len(orig)<19:
 with (d/'人工裁决.jsonl').open('a',encoding='utf8') as fp:
  fp.write(('' if (d/'人工裁决.jsonl').read_bytes().endswith(b'\n') else '\n')+''.join(js(x)+'\n' for x in dec[len(orig):]))
check(lines(d/'人工裁决.jsonl')==dec,'ledger')
print(stat['votes'])

