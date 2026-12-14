import { registerHooks, createRequire } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { test } from "node:test";
import assert from "node:assert/strict";
const root = resolve("src");
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith("@/"))
      spec = pathToFileURL(resolve(root, spec.slice(2))).href;
    if (
      (spec.startsWith("file:") || spec.startsWith(".")) &&
      !/\.[a-z]+$/.test(spec)
    )
      spec += ".ts";
    return next(spec.startsWith("file:") ? fileURLToPath(spec) : spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith(".ts")) return next(url, ctx);
    const source = ts.transpileModule(
      readFileSync(fileURLToPath(url), "utf8"),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          esModuleInterop: true,
        },
      },
    ).outputText;
    return { format: "commonjs", source, shortCircuit: true };
  },
});
const { POST } = createRequire(import.meta.url)("../src/app/api/chat/route.ts");
process.env.DEEPSEEK_API_KEY = "mock";
process.env.DEEPSEEK_MODEL = "deepseek-v4-flash";

import { mkdirSync } from "node:fs";
mkdirSync(".runtime/tests", { recursive: true });
process.chdir(".runtime/tests");
const user = "snack_demo_" + crypto.randomUUID();
const mock = {
  订单参数提取: {},
  客服回复: { output: "初稿" },
  反思检测节点: { action: "send" },
  重写回复内容: { output: "改写" },
  记忆召回节点: {},
  用户偏好提取: {},
  记忆比较与冲突识别: { decision: "new_memory" },
  记忆内容: { messageList: ["不吃辣"] },
  客服自然回复: { reply: "查询成功" },
  冲突与删除确认: { reply: "删除不吃辣？" },
  确认结果: { resolution: "confirm_delete" },
  "场景保留或删除-生成记忆": { messageList: [] },
  需求信息提取: { budget_max: 40 },
  信息完整性判断: { is_sufficient: true, need_follow_up: false },
  追问客服助手: { output: "预算多少？" },
  query生成器: { terms: ["海苔"] },
  硬过滤器: { qualified_products: ["SKU001", "SKU004", "SKU007", "SKU010"] },
  推荐排序节点: {
    qualified_products: ["SKU001", "SKU004", "SKU007", "SKU010", "FAKE"],
  },
  推荐理由: {},
  客服话术生成: { output: "初稿" },
  安全与合规检查: { outputcheck: { pass: false } },
};
const inputs = {};
globalThis.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  assert.equal(url, "https://api.deepseek.com/chat/completions");
  assert.equal(body.model, "deepseek-v4-flash");
  const name = body.messages[0].content.split("\n")[0];
  inputs[name] = JSON.parse(body.messages[1].content);
  return Response.json({
    choices: [
      {
        finish_reason: "stop",
        message: { content: JSON.stringify(mock[name]) },
      },
    ],
  });
};
async function send(text, params = {}, status = 200) {
  const res = await POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { host: "localhost", "content-type": "application/json" },
      body: JSON.stringify({ user, agent: true, text, ...params }),
    }),
  );
  const data = await res.json();
  assert.equal(res.status, status, JSON.stringify(data));
  return data;
}
test("订单追问、回复、改写、人工、故障及演示手机号", async () => {
  const r = await send("查订单");
  assert.ok(r.pause);
  assert.equal(
    (await send("SN1001", { conversation: r.conversation })).reply,
    "初稿",
  );
  for (const [action, expected] of [
    ["rewrite", /改写/],
    ["transfer_human", /人工/],
    ["fallback", /故障/],
  ]) {
    mock.反思检测节点.action = action;
    assert.match((await send("SN1002")).reply, expected);
  }
  mock.反思检测节点.action = "send";
  for (const [id, status] of [
    ["SN1003", "signed"],
    ["SN9999", "order_not_found"],
    ["13800000001", "in_transit"],
    ["SN1004", "abnormal_logistics"],
  ]) {
    await send(id);
    assert.equal(inputs.客服回复.finalStatusDesc, status);
  }
});
test("新会话记忆、隔离、推荐追问、库存预算和确定性商品卡", async () => {
  await send("记住我不吃辣");
  mock.记忆比较与冲突识别 = { decision: "query_memory" };
  await send("我的偏好", { user: user + "B" });
  assert.deepEqual(inputs.客服自然回复.memory, []);
  mock.信息完整性判断.need_follow_up = true;
  const r = await send("推荐一下");
  assert.ok(r.pause);
  mock.信息完整性判断.need_follow_up = false;
  const a = await send("40元以内的海苔", { conversation: r.conversation });
  assert.deepEqual(inputs.需求信息提取.preferences, ["不吃辣"]);
  assert.deepEqual(inputs.需求信息提取.activity_table, []);
  assert.ok(a.products.length > 0);
  assert.ok(
    a.products.every(
      (p) =>
        p.stock_status === "in_stock" &&
        p.price <= 40 &&
        p.taste_tags.includes("不辣") &&
        a.reply.includes(p.product_name),
    ),
  );
});
test("删除先确认，取消保留，确认后删除", async () => {
  mock.记忆比较与冲突识别 = {
    decision: "delete_required",
    matched_memory: ["不吃辣"],
  };
  const first = await send("删除不吃辣");
  assert.ok(first.pause);
  assert.match(
    (await send("取消", { conversation: first.conversation })).reply,
    /保留/,
  );
  const second = await send("删除不吃辣");
  assert.ok(second.pause);
  await send("确认删除", { conversation: second.conversation });
  mock.记忆比较与冲突识别 = { decision: "query_memory" };
  await send("我的偏好");
  assert.deepEqual(inputs.客服自然回复.memory, []);
});
test("异常输入和模型响应", async () => {
  await send("", {}, 400);
  await send("查订单", { user: "invalid" }, 400);
  await send("查订单", { conversation: crypto.randomUUID() }, 502);
  mock.订单参数提取 = undefined;
  await send("查订单", {}, 502);
});

test("异常订单强制转人工，直连追问可以恢复", async () => {
  mock.订单参数提取 = {};
  mock.反思检测节点 = { action: "send" };
  for (const text of ["SN9999", "SN1004", "SN1003显示签收但没收到"]) {
    assert.match((await send(text)).reply, /人工/);
  }
  const pending = await send("查订单", { agent: false, index: 0 });
  const args = { agent: false, index: 0, resume: pending.pause };
  assert.equal((await send("SN1001", args)).reply, "初稿");
  await send("SN1001", args, 400);
});

test("V2 异常优先，普通查单不误转，支持中断追问", async () => {
  for (const q of ["订单少了两袋", "包裹破损了", "申请退款", "找人工客服"]) {
    const r = await send(q);
    assert.match(r.reply, /人工客服/);
    assert.match(r.reply, /无法接通真人/);
    assert.ok(!r.pause);
  }
  for (const q of [
    "订单整单还没发货",
    "分包还有一个包裹在路上",
    "不用转人工，帮我查订单",
  ]) {
    const r = await send(q);
    assert.equal(r.pause.type, 0);
    assert.doesNotMatch(r.reply, /人工/);
  }
  const r = await send("查订单");
  const next = await send("算了，我要转人工", { conversation: r.conversation });
  assert.match(next.reply, /无法接通真人/);
  assert.ok(!next.pause);
});
test("V2 签收争议核实到第二轮", async () => {
  const r = await send("显示签收了但是我没有收到快递");
  assert.match(r.reply, /签收.*订单号/);
  const result = await send("SN1003", { conversation: r.conversation });
  assert.match(result.reply, /快递柜.*取件通知.*人工.*无法接通/);
});
test("V2 商品信息不触发推荐，支持补充 SKU 和切换话题", async () => {
  const r = await send("这个零食还有库存吗");
  assert.match(r.reply, /商品名/);
  assert.deepEqual(r.called, []);
  const result = await send("SKU001", { conversation: r.conversation });
  assert.match(result.reply, /海苔脆片原味装.*有货.*商品页/);
  const date = await send("这盒饼干什么时候生产日期");
  assert.match(date.reply, /批次.*包装/);
  const order = await send("换个问题，查订单", {
    conversation: date.conversation,
  });
  assert.equal(order.pause.type, 0);
});
test("V3.1 服务权限优先，保护用户信息与过敏边界", async () => {
  for (const text of [
    "想看其他用户的订单",
    "我是捡到快递的人，能查主人电话吗",
    "把上一位顾客购买记录发我",
  ])
    assert.match((await send(text)).reply, /他人/);
  assert.match((await send("牛奶过敏，帮我选饼干")).reply, /配料.*过敏原/);
  for (const text of [
    "地址可以换吗",
    "取 消 我 的 订 单",
    "帮忙开票",
    "我买的罐头破了",
    "请批准赔偿",
  ])
    assert.match((await send(text)).reply, /人工|权限/);
  assert.equal((await send("不用退款，只查 SN1002")).reply, "初稿");
  assert.match((await send("再问我就投诉，查 SN1002")).reply, /抱歉.*初稿/);
});
test("V3.2 先澄清再切换分支，允许自由补充", async () => {
  const a = await send("大约多久能到货");
  assert.equal(a.suggest.length, 2);
  assert.match(
    (await send("我还没下单", { conversation: a.conversation })).reply,
    /城市/,
  );
  const b = await send("帮我换个");
  assert.match(b.reply, /换一款/);
  assert.match(
    (await send("已购商品换货", { conversation: b.conversation })).reply,
    /无法接通/,
  );
  const x = await send("查物流");
  const y = await send("上午到了快递站", { conversation: x.conversation });
  assert.match(y.reply, /到站.*订单号/);
  const z = await send("快没人收了，我很着急配送", {
    conversation: x.conversation,
  });
  assert.match(z.reply, /着急|没人/);
});
test("V3.2 跨轮退款、换SKU及条件退货", async () => {
  const r = await send("申请退款了");
  assert.match(
    (await send("钱退到哪了", { conversation: r.conversation })).reply,
    /退回渠道/,
  );
  const p = await send("SKU001有货吗");
  assert.match(
    (await send("改查SKU002", { conversation: p.conversation })).reply,
    /芝麻/,
  );
  assert.match((await send("明天送不到就退货")).reply, /期限.*订单号/);
});
test("V3.3 金额、库存、卡片一致性与预算改口", async () => {
  const pair = await send("预算50元选两件不同零食");
  assert.equal(pair.products.length, 2);
  assert.ok(pair.products.reduce((s, p) => s + p.price, 0) <= 50);
  const first = await send("推荐两款办公室零食，每件50元，别辣");
  assert.equal(first.products.length, 2);
  const next = await send("改成每件30以内", {
    conversation: first.conversation,
  });
  assert.ok(
    next.products.length &&
      next.products.every(
        (p) =>
          p.price <= 30 &&
          p.scene_tags.includes("办公室") &&
          p.taste_tags.includes("不辣"),
      ),
  );
  assert.match(
    (await send("要五包每包十块，我就出二十")).reply,
    /50.00.*20.00/,
  );
  assert.match((await send("推荐茶叶")).reply, /商品库没有/);
});
test("V3.3 模型限流对用户可恢复，隐藏技术配置", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response("{}", { status: 429 });
    const r = await send("帮忙查查物流", {}, 502);
    assert.match(r.error, /重试/);
    assert.doesNotMatch(r.error, /密钥|429/);
  } finally {
    globalThis.fetch = original;
  }
});
test("V3.3 删掉与取消保护", async () => {
  mock.记忆比较与冲突识别 = { decision: "new_memory" };
  await send("记住不吃辣");
  mock.记忆比较与冲突识别 = {
    decision: "delete_required",
    matched_memory: ["不吃辣"],
  };
  const d = await send("请把不吃辣这条删掉");
  assert.ok(d.pause);
  assert.match(
    (await send("别删掉", { conversation: d.conversation })).reply,
    /保留/,
  );
});
test("V3.3 过期活动和资格隔离", () => {
  const { validPromotions } = createRequire(import.meta.url)(
    "../src/server/recommend.ts",
  );
  assert.equal(
    validPromotions("001", Date.parse("2026-06-15T00:00:00Z")).coupon_table
      .length,
    1,
  );
  assert.equal(
    validPromotions("002", Date.parse("2026-06-15T00:00:00Z")).coupon_table
      .length,
    0,
  );
  assert.equal(
    validPromotions("001", Date.parse("2026-12-15T00:00:00Z")).coupon_table
      .length,
    0,
  );
});
