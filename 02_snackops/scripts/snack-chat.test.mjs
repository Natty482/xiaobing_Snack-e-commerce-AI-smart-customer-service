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
    if (spec === "server-only") return next("node:assert", ctx);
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
process.env.SNACKOPS_DATA_DIR = resolve(".runtime/tests", crypto.randomUUID());
import { writeFileSync } from "node:fs";
mkdirSync(process.env.SNACKOPS_DATA_DIR, { recursive: true });
const runsFile = resolve(process.env.SNACKOPS_DATA_DIR, "runs.json");
writeFileSync(runsFile, "[]");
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
    ["10000000000", "in_transit"],
    ["SN1004", "abnormal_logistics"],
  ]) {
    await send(id);
    assert.equal(inputs.客服回复.finalStatusDesc, status);
  }
});
test("新会话记忆、隔离、推荐追问、库存预算、优惠与合规重写", async () => {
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
  assert.deepEqual(inputs.推荐排序节点.activity_table, []);
  assert.deepEqual(
    a.products.map((x) => x.sku_id),
    ["SKU001"],
  );
  assert.equal(a.reply, "改写");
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

test("运营记录、脱敏和风险阻断", async () => {
  mock.客服回复.output = "保证退款";
  const result = await send("SN1001");
  assert.match(result.reply, /人工/);
  const records = JSON.parse(readFileSync(runsFile, "utf8"));
  assert.equal(records[0].id, result.runId);
  assert.equal(records[0].riskResult.decision, "block");
  assert.ok(records.some(run => run.question === "[号码]"));
  assert.ok(records.some(run => run.status === "error"));
  assert.ok(records.some(run => run.name === "商品推荐"));
});
