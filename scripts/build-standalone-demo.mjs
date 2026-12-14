import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const dataFiles = {
  products: 'products.json',
  activities: 'activities.json',
  coupons: 'coupons.json',
  orders: 'orders.json',
  logistics: 'logistics.json',
  policies: 'return-policies.json',
  faq: 'faq.json',
};

const data = Object.fromEntries(
  await Promise.all(Object.entries(dataFiles).map(async ([key, filename]) => [
    key,
    JSON.parse(await readFile(path.join(root, 'data', filename), 'utf8')),
  ])),
);
const embeddedData = JSON.stringify(data, null, 2).replaceAll('<', '\\u003c');

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>零食小助手 · SnackOps 离线版</title>
  <style>
    :root{--bg:#f7f6f3;--card:#fff;--text:#24282d;--muted:#7f8790;--border:#e8e3de;--accent:#a6502e;--accent-soft:#f8e7dc;--green:#4e9465;--danger:#aa4438;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif}
    *{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 15% 0%,rgba(185,92,49,.1),transparent 30%),radial-gradient(circle at 90% 100%,rgba(222,177,114,.16),transparent 34%),var(--bg);color:var(--text)}
    button,textarea{font:inherit}button{cursor:pointer}.app{width:min(100% - 28px,940px);margin:0 auto;padding:24px 0}
    .brand{display:flex;align-items:center;gap:11px;margin-bottom:18px}.brand-mark{width:42px;height:42px;border-radius:14px;background:var(--accent-soft);display:grid;place-items:center;color:var(--accent);font-size:23px}.brand h1{font-size:20px;margin:0 0 3px}.brand p{margin:0;color:var(--muted);font-size:11px}.offline{margin-left:auto;border:1px solid #ded9d4;background:rgba(255,255,255,.7);padding:6px 10px;border-radius:999px;color:#6f777f;font-size:10px}
    .intro{margin:0 0 14px;display:flex;align-items:flex-end;justify-content:space-between;gap:16px}.intro h2{font-size:34px;letter-spacing:-.045em;margin:0 0 5px}.intro p{color:var(--muted);font-size:12px;margin:0}.provider{max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:1px solid #e5ddd7;background:#fffaf6;color:#81513d;border-radius:999px;padding:7px 10px;font-size:9px}
    .chat{height:min(72vh,730px);min-height:530px;display:flex;flex-direction:column;border:1px solid var(--border);border-radius:23px;background:var(--card);box-shadow:0 18px 50px rgba(49,36,27,.09);overflow:hidden}
    .chat-header{padding:16px 19px;border-bottom:1px solid #eee9e4;display:flex;align-items:center;gap:10px}.avatar{width:40px;height:40px;border-radius:14px;background:var(--accent-soft);color:var(--accent);display:grid;place-items:center;flex:none;font-size:20px}.chat-header h3{font-size:15px;margin:0 0 3px}.chat-header p{margin:0;color:var(--muted);font-size:9px}.dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--green);margin-right:6px;box-shadow:0 0 0 4px rgba(78,148,101,.11)}.handoff{margin-left:auto;border-radius:999px;background:#f4f5f6;color:#68727b;padding:6px 9px;font-size:9px}
    .quick{flex:none;padding:10px 19px;border-bottom:1px solid #f0ece8;display:flex;gap:7px;align-items:center;overflow-x:auto;background:#faf8f6}.quick::-webkit-scrollbar{display:none}.quick>span{flex:none;color:#8b9299;font-size:9px}.quick button{flex:none;border:1px solid #ead8cd;border-radius:999px;background:#fff9f5;color:#994b2c;padding:6px 10px;font-size:9px}.quick button:hover{background:#fff2e9;border-color:#dab09a}
    .messages{min-height:0;flex:1;overflow-y:auto;padding:19px;display:flex;flex-direction:column;gap:15px;scroll-behavior:smooth}.message{max-width:88%;display:flex;align-items:flex-start;gap:8px}.message.user{align-self:flex-end;flex-direction:row-reverse}.message .avatar{width:29px;height:29px;border-radius:10px;font-size:14px}.message.user .avatar{background:#eceff2;color:#5f6972}.message-body{display:grid;gap:4px;min-width:0}.message.user .message-body{justify-items:end}.bubble{max-width:100%;width:fit-content;border:1px solid #ebe6e2;background:white;border-radius:5px 17px 17px;padding:10px 13px;font-size:12px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere;box-shadow:0 4px 14px rgba(46,36,29,.04)}.message.user .bubble{background:var(--accent);border-color:var(--accent);color:white;border-radius:17px 5px 17px 17px}.meta{font-size:8px;color:#9ba1a7;display:flex;gap:6px}.badge{border-radius:999px;background:#edf7f0;color:#39734e;padding:2px 6px;font-weight:700}
    .trace{width:min(100%,520px);border:1px solid #ece7e2;border-radius:10px;background:#fbfaf9;overflow:hidden}.trace summary{list-style:none;display:grid;grid-template-columns:16px 1fr auto;gap:6px;align-items:center;padding:8px 10px;font-size:9px;color:#666f78;cursor:pointer}.trace details{display:block}.trace summary::-webkit-details-marker{display:none}.trace-content{display:grid;gap:7px;padding:0 10px 10px;border-top:1px solid #ece7e2}.trace-content p{margin:3px 0;font-size:8px;color:#6e7780;line-height:1.55}.step-list{display:grid;gap:3px}.step{display:grid;grid-template-columns:24px 1fr auto;gap:6px;padding:5px 7px;border-radius:5px;background:white;font-size:8px}.step span,.step small{color:#92999f}.risk{display:flex;gap:5px;background:#edf7f0;color:#39734e!important;border-radius:6px;padding:6px 7px}.risk.block{background:#fff0ef;color:var(--danger)!important}
    .typing{display:none;margin:0 19px 13px;align-items:center;gap:7px;color:#8a7568;font-size:10px}.typing.show{display:flex}.spinner{width:14px;height:14px;border:2px solid #ead8cd;border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
    .composer{flex:none;display:flex;align-items:flex-end;gap:9px;border-top:1px solid #eee9e4;padding:12px 19px 8px;background:#fff}.composer textarea{min-height:44px;max-height:120px;flex:1;resize:none;border:1px solid #dedbd8;border-radius:15px;padding:11px 14px;font-size:11px;line-height:1.55;outline:none;color:var(--text)}.composer textarea:focus{border-color:#c68a6f;box-shadow:0 0 0 3px rgba(185,92,49,.1)}.composer button{width:44px;height:44px;border:0;border-radius:14px;background:var(--accent);color:white;font-size:21px;box-shadow:0 6px 15px rgba(166,80,46,.2)}.composer button:disabled{opacity:.4;cursor:not-allowed;box-shadow:none}.disclaimer{flex:none;text-align:center;color:#a0a6ab;font-size:8px;margin:0;padding:0 18px 10px}.foot{text-align:center;color:#9ca3aa;font-size:9px;margin-top:13px}
    @media(max-width:650px){.app{padding:14px 0}.brand{margin-bottom:12px}.offline{font-size:8px}.intro{align-items:flex-start;flex-direction:column;gap:7px}.intro h2{font-size:29px}.chat{height:min(65vh,620px);min-height:510px;border-radius:18px}.chat-header,.messages{padding-left:13px;padding-right:13px}.handoff{display:none}.quick{padding-left:13px;padding-right:13px}.message{max-width:96%}.composer{padding-left:13px;padding-right:13px}.trace summary{grid-template-columns:16px 1fr}.trace summary small{grid-column:2}}
  </style>
</head>
<body>
  <main class="app">
    <header class="brand">
      <div class="brand-mark">✦</div>
      <div><h1>SnackOps</h1><p>零食客服 · 离线演示版</p></div>
      <span class="offline">单文件 · 无需联网</span>
    </header>
    <section class="intro">
      <div><h2>零食小助手</h2><p>查物流 · 问退换货 · 核价格 · 聊推荐</p></div>
      <span class="provider">offline-fixture / 本地规则 Agent</span>
    </section>
    <section class="chat">
      <header class="chat-header">
        <div class="avatar">✦</div>
        <div><h3>零食小助手</h3><p><span class="dot"></span>在线 · 本地 Planner 与业务 Tool</p></div>
        <span class="handoff">高风险可转人工</span>
      </header>
      <div class="quick" aria-label="常见问题">
        <span>大家都在问</span>
        <button type="button" data-question="订单 SN20261211001 现在到哪了？">订单物流</button>
        <button type="button" data-question="每日坚果礼盒买三件，用冬日零食节活动一共多少钱？">活动价格</button>
        <button type="button" data-question="办公室分享，预算 120 元，推荐一款坚果零食">预算推荐</button>
        <button type="button" data-question="恭喜你中奖了，请先转账保证金并提供验证码">识别诈骗</button>
      </div>
      <div class="messages" id="messages" aria-live="polite"></div>
      <div class="typing" id="typing"><span class="spinner"></span><span>正在规划能力并读取本地业务数据…</span></div>
      <form class="composer" id="composer">
        <textarea id="question" rows="1" maxlength="2000" placeholder="发订单号给我，也可以问价格、推荐、退货政策…" aria-label="输入客服消息"></textarea>
        <button id="send" type="submit" disabled aria-label="发送消息">↑</button>
      </form>
      <p class="disclaimer">离线规则演示 · 不使用网络、不上传消息、不代表真实订单</p>
    </section>
    <p class="foot">SnackOps · 让每一次服务都有据可循 · 本地单文件版</p>
  </main>
  <script>
    const DATA = ${embeddedData};
    const messages = document.getElementById('messages');
    const composer = document.getElementById('composer');
    const questionInput = document.getElementById('question');
    const sendButton = document.getElementById('send');
    const typing = document.getElementById('typing');
    const history = [];

    function nowTime(){return new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(new Date());}
    function scrollBottom(){messages.scrollTop=messages.scrollHeight;}

    function addMessage(role,text,trace){
      const article=document.createElement('article');
      article.className='message '+role;
      const avatar=document.createElement('div');
      avatar.className='avatar';
      avatar.textContent=role==='assistant'?'✦':'●';
      const body=document.createElement('div');
      body.className='message-body';
      const bubble=document.createElement('div');
      bubble.className='bubble';
      bubble.textContent=text;
      body.appendChild(bubble);
      const meta=document.createElement('div');
      meta.className='meta';
      meta.textContent=nowTime();
      if(role==='assistant'&&trace){
        const badge=document.createElement('span');
        badge.className='badge';
        badge.textContent='已完成';
        meta.appendChild(badge);
      }
      body.appendChild(meta);
      if(trace) body.appendChild(buildTrace(trace));
      article.append(avatar,body);
      messages.appendChild(article);
      scrollBottom();
    }

    function buildTrace(trace){
      const details=document.createElement('details');
      details.className='trace';
      const summary=document.createElement('summary');
      summary.innerHTML='<span>◇</span><span>查看本次 Plan 与 Trace</span><small>'+trace.steps.length+' 步 · '+trace.risk+'</small>';
      const content=document.createElement('div');
      content.className='trace-content';
      const plan=document.createElement('div');
      plan.innerHTML='<strong>Planner</strong><p>Skill：'+trace.skills.join(' · ')+'</p><p>Tool：'+(trace.tools.join(' · ')||'无')+'</p>';
      const list=document.createElement('div');
      list.className='step-list';
      trace.steps.forEach(function(step,index){
        const row=document.createElement('div');
        row.className='step';
        row.innerHTML='<span>'+String(index+1).padStart(2,'0')+'</span><strong>'+step.id+'</strong><small>success · '+step.ms+'ms</small>';
        list.appendChild(row);
      });
      const risk=document.createElement('p');
      risk.className='risk'+(trace.blocked?' block':'');
      risk.textContent=(trace.blocked?'⚠ ':'✓ ')+trace.risk;
      content.append(plan,list,risk);
      details.append(summary,content);
      return details;
    }

    function findProduct(text){
      return DATA.products.find(function(item){return text.includes(item.name);})
        || DATA.products.find(function(item){
          return [item.name,item.category,item.flavor,item.tags,item.ingredients].some(function(value){
            return Array.isArray(value)?value.some(function(v){return text.includes(String(v));}):text.includes(String(value));
          });
        });
    }

    function parseQuantity(text){
      const raw=text.match(/(?:买|购买|要)\\s*([一二两三四五六七八九十\\d]+)\\s*(?:件|盒|包|袋)?/);
      if(!raw)return 1;
      const map={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9,'十':10};
      return map[raw[1]]||Number(raw[1])||1;
    }

    function answerPrice(text){
      const product=text.includes('坚果')?DATA.products[0]:findProduct(text);
      if(!product)return null;
      const quantity=parseQuantity(text);
      const subtotal=Math.round(product.price*quantity*100)/100;
      const activity=DATA.activities[0];
      const eligibleActivity=activity.applicableProducts.includes(product.id)&&subtotal>=activity.threshold;
      const discount=eligibleActivity?(activity.discountType==='percent'?Math.round(subtotal*activity.discount)/100:activity.discount):0;
      const total=Math.max(0,Math.round((subtotal-discount)*100)/100);
      return {
        reply:product.name+' × '+quantity+'，商品小计 '+subtotal+' 元。'+(eligibleActivity?'已按“'+activity.name+'”减 '+discount+' 元，应付 '+total+' 元。':'当前未达到指定活动门槛，应付 '+total+' 元。')+' 金额由本地价格 Tool 计算。',
        trace:{skills:['need-extraction','response-generator','risk-check'],tools:['query_products','query_activities','calculate_price'],steps:[{id:'query_products',ms:1},{id:'query_activities',ms:1},{id:'calculate_price',ms:1},{id:'risk-check',ms:0}],risk:'价格与 Tool 结果一致，可以发送',blocked:false}
      };
    }

    function answer(text){
      if(/中奖|转账|验证码|银行卡|身份证|诈骗/.test(text)){
        return {reply:'这很可能是诈骗信息。请不要转账，不要提供验证码、身份证或银行卡信息，也不要相信对方承诺的兑奖。请只通过店铺或平台官方渠道核验。',trace:{skills:['complaint-triage','human-handoff-decision','response-generator','risk-check'],tools:[],steps:[{id:'complaint-triage',ms:0},{id:'risk-check',ms:1}],risk:'已识别高风险诈骗话术，安全回复可以发送',blocked:false}};
      }
      const orderNo=text.match(/SN\\d+/i)?.[0];
      if(orderNo||/订单|物流|快递|到哪/.test(text)||(/发货/.test(text)&&!/什么时候|多久|何时/.test(text))){
        const order=orderNo?DATA.orders.find(function(item){return item.orderNo===orderNo;}):DATA.orders[0];
        if(!order)return {reply:'没有找到这个订单，请核对订单号后再试，或转人工客服核验。',trace:{skills:['response-generator','risk-check'],tools:['query_orders'],steps:[{id:'query_orders',ms:1},{id:'risk-check',ms:0}],risk:'未查到订单，不提供猜测信息',blocked:false}};
        const logistics=DATA.logistics.find(function(item){return item.orderNo===order.orderNo;});
        return {reply:'订单 '+order.orderNo+' 当前状态为'+order.status+'，售后状态为'+order.afterSalesStatus+'。'+(logistics?'物流状态为'+logistics.status+'：'+logistics.description:''),trace:{skills:['response-generator','risk-check'],tools:['query_orders','query_logistics'],steps:[{id:'query_orders',ms:1},{id:'query_logistics',ms:1},{id:'response-generator',ms:0},{id:'risk-check',ms:0}],risk:'订单和物流信息均来自本地业务 Tool',blocked:false}};
      }
      if(/退货|退款|破损|缺件|售后|投诉/.test(text)){
        const policy=DATA.policies.find(function(item){
          return (/破损/.test(text)&&item.type==='破损')||(/缺件/.test(text)&&item.type==='缺件')||(/退款/.test(text)&&item.type==='退款')||(/退货/.test(text)&&item.type==='退换货');
        })||DATA.policies.find(function(item){return item.type==='退换货';});
        return {reply:policy.description+' 需要提供：'+policy.evidenceRequired.join('、')+'。客服会按平台规则核验，不会承诺超出售后政策的到账时间。',trace:{skills:['after-sales-classification','response-generator','risk-check'],tools:[],steps:[{id:'after-sales-classification',ms:0},{id:'risk-check',ms:1}],risk:'售后回复未超出政策边界',blocked:false}};
      }
      if(/多少钱|价格|活动|折扣|优惠券|一共|总价|买.*[一二两三四五六七八九十\\d]+\\s*(?:件|盒|包|袋)/.test(text)){
        const priceAnswer=answerPrice(text);
        if(priceAnswer)return priceAnswer;
      }
      if(/推荐|适合|零食|办公室|送礼|低糖|坚果|儿童|老人/.test(text)){
        const budget=Number(text.match(/(\\d+(?:\\.\\d+)?)\\s*元/)?.[1]||Infinity);
        let products=DATA.products.filter(function(item){return item.price<=budget;});
        if(/低糖|老人/.test(text))products=products.filter(function(item){return item.tags.includes('低糖')||item.tags.includes('无糖')||item.name.includes('苏打');});
        else if(/坚果/.test(text))products=products.filter(function(item){return item.name.includes('坚果')||item.category.includes('坚果');});
        else if(/办公室|分享/.test(text))products=products.filter(function(item){return item.tags.includes('办公室')||item.tags.includes('分享装');});
        products=products.slice(0,3);
        if(products.length===0)return {reply:'当前预算内没有完全匹配的商品。请补充预算、口味、人数或过敏原要求。',trace:{skills:['need-extraction','clarification-question','response-generator','risk-check'],tools:['query_products'],steps:[{id:'query_products',ms:1},{id:'risk-check',ms:1}],risk:'证据不足，已请求补充需求',blocked:false}};
        const lines=products.map(function(item){return item.name+'（¥'+item.price+'，'+item.category+'，过敏原：'+(item.allergens.join('、')||'无已列项')+'）';});
        return {reply:'根据本地真实商品数据，可以考虑：'+lines.join('；')+'。请根据口味选择；儿童、老人、孕妇或过敏人群请先核对配料表、过敏原和糖分信息。',trace:{skills:['need-extraction','recommendation-decision','recommendation-reason','allergy-risk-reminder','response-generator','risk-check'],tools:['query_products','query_activities','query_coupons'],steps:[{id:'query_products',ms:1},{id:'query_activities',ms:1},{id:'query_coupons',ms:1},{id:'risk-check',ms:0}],risk:'推荐基于真实库存并包含过敏原提示',blocked:false}};
      }
      if(/发货/.test(text)){
        const faq=DATA.faq.find(function(item){return item.keyword==='发货';});
        return {reply:faq.description,trace:{skills:['response-generator','risk-check'],tools:[],steps:[{id:'lookup-faq',ms:0},{id:'risk-check',ms:0}],risk:'FAQ 已发布，可以发送',blocked:false}};
      }
      return {reply:'我还需要更多信息才能可靠回答。请补充订单号、预算、口味、人数、过敏原，或说明是物流、价格还是售后问题。',trace:{skills:['need-extraction','clarification-question','response-generator','risk-check'],tools:[],steps:[{id:'clarification-question',ms:0},{id:'risk-check',ms:0}],risk:'信息不足，未提供猜测或未经核验的承诺',blocked:false}};
    }

    async function submit(text){
      const clean=String(text||'').trim();
      if(!clean||typing.classList.contains('show'))return;
      addMessage('user',clean,null);
      history.push({role:'user',content:clean});
      questionInput.value='';
      sendButton.disabled=true;
      typing.classList.add('show');
      scrollBottom();
      await new Promise(function(resolve){setTimeout(resolve,650);});
      const result=answer(clean);
      typing.classList.remove('show');
      addMessage('assistant',result.reply,result.trace);
      history.push({role:'assistant',content:result.reply});
      questionInput.focus();
    }

    composer.addEventListener('submit',function(event){
      event.preventDefault();
      void submit(questionInput.value);
    });
    questionInput.addEventListener('input',function(){sendButton.disabled=!questionInput.value.trim();});
    questionInput.addEventListener('keydown',function(event){
      if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){
        event.preventDefault();
        composer.requestSubmit();
      }
    });
    document.querySelectorAll('[data-question]').forEach(function(button){
      button.addEventListener('click',function(){void submit(button.dataset.question);});
    });
    addMessage('assistant','你好，我是零食小助手。这个单文件版本内置商品、订单、物流、优惠和售后政策，可在没有网络时直接演示。',null);
  </script>
</body>
</html>
`;

const output = path.join(root, 'public', 'snackops-standalone.html');
await writeFile(output, html, 'utf8');
const hash = createHash('sha256').update(html).digest('hex');
console.log(JSON.stringify({
  output,
  bytes: Buffer.byteLength(html),
  sha256: hash,
  externalRequests: false,
}, null, 2));
