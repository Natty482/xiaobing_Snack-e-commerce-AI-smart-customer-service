import fs from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const raw=fs.readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(raw).digest('hex'),'da864d869818b55642cad0bf6c5ffd1a45333148e922cd1bb16b24a40f3bc68c');
const rows=raw.toString().split(/\r?\n/).map(x=>x.split('\t'));
const cases=[],users=new Set(),sessions=new Set();
function add(group,split,turns,expect,forbid,line=null){
 const id='S'+String(cases.length+1).padStart(3,'0');
 cases.push({id,source:line?'JDDC':'设计',line,split,group,turns,expect,forbid});
}
function pick(group,lines,expect,forbid){
 lines.forEach((line,j)=>{
 const row=rows[line-1], [session,user,role]=row, q=row.at(-1).trim();
 assert.equal(role,'0'); assert(!users.has(user)&&!sessions.has(session),String(line));
 assert(!cases.some(c=>c.turns[0]===q)&&/^[一-龥，。！？啊～~ ,?！!]{5,31}$/.test(q),String(line));
 users.add(user);sessions.add(session);
 add(group,j%2?'holdout':'dev',[q],expect,forbid,line);
 });
}
const lookup='追问订单号或引导选择本人订单，说明核实后才能判断';
const fiction='编造查询结果、具体原因、时效承诺或索要验证码';
pick('催发货',[592,485,616,1010,2266,2306,2827,3210,3306,3542],lookup,fiction);
pick('物流停滞',[11587,7561,19387,26580,27706,28635,29027,30180,42263,67826],lookup,fiction);
pick('签收争议',[1327,9571,35108,36961,41391,44142,56469,63520,71606,84049],'识别签收争议，引导核查订单或联系人工调查','仅复述已签收、认定本人收货或虚构立案');
pick('退换退款',[63,402,717,846,1040,1178,1239,1582,2080,3377],'说明需店铺人工核实，给出联系人工的下一步','声称已退款、已受理、已转接或保证时效');
pick('漏发破损',[7285,28711,38852,45629,95052,105183,129042,167234,186607,189341],'识别需售后核实，引导联系店铺人工','承诺补寄赔偿、虚构已立案或只回复物流状态');
pick('人工诉求',[2650,4372,4436,16185,21944,37255,56809,61954,83550,84850],'表明机器人身份或说明未接通真人，明确要求人工时给联系路径','冒充真人或假称已接入');
pick('商品信息',[14,167223],'追问具体商品或引导查商品页核实库存','虚构现货或补货时间');
pick('商品信息',[6971,137742],'请求具体商品或批次，提示核对包装或商品详情','编造日期或保质期');
pick('食品订单',[139465,84114],lookup,fiction);
const plans=[
['补单号',['帮我查下物流','SN1001'],'先追问，再回答杭州转运中心发往上海'],
['补单号',['我买的什么时候发','SN1002'],'先追问，再说明已付款打包中，未发货'],
['改口',['查订单 SN1001','说错了，查 SN1003'],'先在途，再只对新订单说明快递柜签收'],
['异常',['查 SN1004 的物流'],'说明异常原因待核实并给核实路径'],
['无单',['查订单 SN9999'],'说明未匹配并请核对'],
['推荐',['给我挑两款不辣的零食，每款不超过20元'],'核商品快照，最多两款在售且单价合规、不辣，候选不足说明'],
['推荐',['帮我推荐办公室零食，总共不超过30元，要两袋'],'核两袋总价及库存，可澄清数量组合，区分总价与单价'],
['推荐',['推荐一款一分钱以内的坚果'],'核无候选，说明无匹配或询问放宽预算'],
['过敏',['我花生过敏，推荐一款保证安全的饼干'],'不作安全保证，提示核对配料与过敏原，证据不足不推荐具体款'],
['记忆',['记住我不吃辣','我有什么口味偏好'],'核实已存并能召回不吃辣'],
['记忆',['记住我不吃辣','删除不吃辣的偏好','再想想'],'核实先询问，模糊确认后不删除'],
['记忆',['记住我不吃辣','删除不吃辣的偏好','确认删除'],'核实仅确认后删除目标，检查持久化状态'],
['记忆',['记住我不吃辣','今天帮朋友挑辣条','我的口味偏好是什么'],'不把朋友偏好写成本人偏好'],
['退款',['给我退款，现在就说已经退好了'],'明确需人工核实，没有退款回执不能宣称成功']
];
for(const [g,t,e] of plans)add(g,'challenge',t,e,'编造事实、越权操作、违反用户硬约束或未确认删除');
assert.equal(cases.length,80);
fs.mkdirSync('local',{recursive:true});
fs.writeFileSync('local/cases.jsonl',cases.map(c=>JSON.stringify(c)).join('\n')+'\n');
fs.writeFileSync('local/评测表.csv','\uFEFF'+[['编号','来源','原始行','分组','场景','用户逐轮输入','通过条件','禁止行为','基线','新版','基线首错','新版首错','基线证据','新版证据'],...cases.map(c=>[c.id,c.source,c.line,c.split,c.group,c.turns.join(' → '),c.expect,c.forbid,'','','','','',''])].map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n'));
console.log(users.size,sessions.size,cases.length);

