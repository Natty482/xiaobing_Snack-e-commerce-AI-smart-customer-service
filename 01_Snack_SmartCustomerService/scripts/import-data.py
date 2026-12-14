from pathlib import Path
import csv,json,zipfile,yaml
root=Path('workflows')
with zipfile.ZipFile(next(root.glob('Chatflow-Check_order*.zip'))) as z:
 d=yaml.safe_load(z.read(next(x for x in z.namelist() if x.endswith('.yaml'))))
assert str(d['id'])=='7716184059492646912'
nodes={n['id']:n['parameters'] for n in d['nodes']}
prompts={i:next(x['input']['value'] for x in nodes[i]['llmParam'] if x['name']=='systemPrompt') for i in ['121016','135675','187444','107669']}
def write(name,data): Path('src/server/'+name+'.json').write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding='utf8')
scripts={k:(root/(v+'.txt')).read_text(encoding='utf-8-sig') for k,v in zip(['in_transit','signed','paid_pending_shipment','abnormal_logistics','order_not_found'],['已发货运输中','已签收','已付款待发货','物流异常','订单未找到'])}
write('order-rules',dict(prompts=prompts,scripts=scripts,question=nodes['130263']['question']))
tables={}
for table in ['activity','coupon','user']:
 with next(root.glob(table+'_*.csv')).open(encoding='utf-8-sig') as f:
  tables[table]=[{k:v for k,v in r.items() if k not in ['id','sys_platform','uuid','bstudio_create_time']} for r in csv.DictReader(f)]
write('tables',tables)
