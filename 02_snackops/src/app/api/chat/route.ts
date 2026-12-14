import { session } from "@/snack/server/store";
import { complete, object, ServiceError } from "@/snack/server/model";
import { type Context, str } from "@/snack/server/common";
import { order } from "@/snack/server/order";
import { memory } from "@/snack/server/memory";
import { recommend } from "@/snack/server/recommend";
import { intent } from "@/snack/lib/flows";

import { ChatTrace } from "@/snack/trace";
import { evaluateRisk } from "@/lib/agent/risk-engine";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(req: Request) {
  const fail = (error: string, status = 400) =>
    Response.json({ error }, { status });
  const host = req.headers.get("host") ?? "";
  if (
    !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ||
    (req.headers.has("origin") &&
      req.headers.get("origin") !== "http://" + host) ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return fail("仅限本机调用", 403);
  const body: unknown = await req.json().catch(() => null);
  if (
    !object(body) ||
    typeof body.user !== "string" ||
    !/^snack_demo_[\w-]{1,90}$/.test(body.user) ||
    !str(body.text) ||
    str(body.text).length > 1000
  )
    return fail("请检查会话和输入");
  const { user, index, agent, resume } = body;
  if (
    agent !== true &&
    (typeof index !== "number" || ![0, 1, 2].includes(index))
  )
    return fail("无效工作流");
  const id =
    agent === true
      ? body.conversation
      : object(resume)
        ? resume.event_id
        : undefined;
  if (
    id !== undefined &&
    (typeof id !== "string" || !/^[-0-9a-f]{36}$/.test(id))
  )
    return fail("无效会话");
  const q = str(body.text);
  const trace = new ChatTrace(q, id);
  try {
    const s = session(user, id);
    try {
      trace.conversation = s.id;
      const c: Context = {
        id: s.id,
        q,
        state: s.state,
        prefs: s.prefs,
        called: [],
        ask: (name, prompt, data) => trace.measure(name, () => complete(name, prompt, data, req.signal)),
      };
      const pending = s.state.pending;
      if (resume && (!pending || pending.index !== index))
        return fail("追问已过期");
      let flow = pending?.index ?? (agent === true ? intent(q) : Number(index));
      if (!pending && agent === true) {
        if (/删除|清空|忘记|记住|记下|记一下|还记得/.test(q)) flow = 2;
        else if (/投诉|退款|售后|退货|换货|赔偿|转人工/.test(q)) flow = 3;
        else if (/推荐|帮我选|挑几款/.test(q)) flow = 1;
        else if (flow < 0) {
          const decision = await c.ask(
            "意图识别",
            '仅分类。订单物流 order，选购零食或接续推荐 recommend，口味偏好记忆 memory，退货售后、优惠券、投诉 human，其他 other。输出 {"intent":"other"}',
            { q, history: s.state.history },
          );
          flow = ["order", "recommend", "memory", "human"].indexOf(
            str(decision.intent),
          );
        }
      }
      trace.workflow = ["订单物流", "商品推荐", "偏好记忆", "人工核实"][flow] ?? "服务范围说明";
      if (flow >= 0 && flow < 3) c.called.push(flow);
      const result =
        flow === 0
          ? await order(c)
          : flow === 1
            ? await recommend(c, user.slice("snack_demo_".length))
            : flow === 2
              ? await memory(c)
              : flow === 3
                ? { reply: "该问题需要店铺人工客服核实，演示环境未接通真人。" }
                : { reply: "我可以帮你查订单、挑零食或记口味。" };
      const risk = evaluateRisk(result.reply, {
        question: q,
        toolResults: { query_products: { data: result.products ?? [] } },
        mandatoryCapabilities: [],
      });
      if (risk.decision === "block") {
        const reply = "这条回复需要人工核实，请联系店铺客服。演示环境未接通真人。";
        await trace.save(reply, risk);
        return Response.json({ reply, called: c.called, runId: trace.id });
      }
      if (!result.pause) delete s.state.pending;
      s.state.history = [
        ...s.state.history,
        q.replace(/\d{7,}/g, "[号码]"),
        result.reply,
      ].slice(-10);
      s.commit(c.prefs);
      await trace.save(result.reply, risk, undefined, result.products?.map(p => p.sku_id));
      return Response.json({ ...result, runId: trace.id, called: c.called, conversation: s.id });
    } finally {
      s.close();
    }
  } catch (e: unknown) {
    await trace.save("", null, e instanceof ServiceError ? e.message : "客服执行失败");
    return e instanceof ServiceError
      ? fail(e.message, 502)
      : fail("服务暂时不可用，请稍后重试。", 500);
  }
}
