import { session } from "@/server/store";
import { complete, object, ServiceError } from "@/server/model";
import { type Context, str } from "@/server/common";
import { order } from "@/server/order";
import { memory } from "@/server/memory";
import { recommend } from "@/server/recommend";

import { guard } from "@/server/policy";
import { dialog } from "@/server/dialog";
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
  try {
    const s = session(user, id);
    try {
      const c: Context = {
        id: s.id,
        q,
        state: s.state,
        prefs: s.prefs,
        called: [],
        ask: (name, prompt, data) => complete(name, prompt, data, req.signal),
      };
      const pending = s.state.pending;
      if (resume && (!pending || pending.index !== index))
        return fail("追问已过期");
      const account = user.slice("snack_demo_".length);
      const direct = async () => {
        const notice = guard(q);
        if (notice) return { reply: notice, pause: undefined };
        const flow = pending?.index ?? Number(index);
        c.called.push(flow);
        return flow === 0
          ? order(c)
          : flow === 1
            ? recommend(c, account)
            : memory(c);
      };
      const result = agent === true ? await dialog(c, account) : await direct();
      if (!result.pause) delete s.state.pending;
      s.state.history = [
        ...s.state.history,
        q.replace(/\d{7,}/g, "[号码]"),
        result.reply,
      ].slice(-10);
      s.commit(c.prefs);
      return Response.json({ ...result, called: c.called, conversation: s.id });
    } finally {
      s.close();
    }
  } catch (e: unknown) {
    return e instanceof ServiceError
      ? fail(e.message, 502)
      : fail("服务暂时不可用，请稍后重试。", 500);
  }
}
