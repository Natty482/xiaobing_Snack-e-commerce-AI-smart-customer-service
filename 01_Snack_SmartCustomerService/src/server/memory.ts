import { pause, list, str, required, type Context } from "./common";
import type { ResponseCard } from "../lib/local";
import { ServiceError } from "./model";

export async function memory(c: Context): Promise<ResponseCard> {
  const { state, ask, q, prefs } = c;
  const pending = state.pending?.data;
  if (pending) {
    if (JSON.stringify(prefs) !== JSON.stringify(pending.before))
      return { reply: "偏好已发生变化，请重新说明需要修改的内容。" };
    if (/先别|不要删|别删|不删|不确认|取消/.test(q))
      return { reply: "好的，原来的偏好已保留。" };
    const resolution = str(
      (
        await ask(
          "确认结果",
          '判断本轮是否明确确认。返回 {"resolution":"accept_new|keep_old|keep_both_by_context|reject_both|confirm_delete|unclear"}。只有删除请求可确认删除，模糊回答用 unclear。',
          { pending_content: pending, user_message: q },
        )
      ).resolution,
    );
    if (
      resolution === "keep_old" ||
      /^(取消|不要|算了|不确认|保留原来)/.test(q)
    )
      return { reply: "好的，保留原来的偏好，不做修改。" };
    const deletion = pending.decision === "delete_required";
    if (
      !(deletion
        ? resolution === "confirm_delete"
        : ["accept_new", "keep_both_by_context", "reject_both"].includes(
            resolution,
          ))
    )
      return pause(c, 2, required(pending.reply), pending);
    const target = list(pending.matched_memory);
    const kept = prefs.filter((x) => !target.includes(x));
    const messages = await ask(
      resolution === "accept_new"
        ? "接受新偏好-生成记忆"
        : "场景保留或删除-生成记忆",
      '返回 {"messageList":["偏好短句"]}。只生成需要新增的口味或饮食偏好，分场景保留时注明各自场景，删除或都不要则为空数组。',
      { ...pending, resolution, user_message: q },
    );
    const next =
      deletion || resolution === "reject_both"
        ? []
        : list(messages.messageList);
    if (!deletion && resolution !== "reject_both" && !next.length)
      throw new ServiceError("未获得有效偏好，原记录已保留。");
    c.prefs = [...new Set([...kept, ...next])];
    return {
      reply:
        resolution === "accept_new"
          ? "好的，我记住您的新偏好了"
          : "好的，已经按照你的确认更新了偏好记录。",
    };
  }
  const recalled = await ask(
    "记忆召回节点",
    '按长期画像、概要、有效碎片、待确认碎片整理已有记忆，不能新增。输出 {"core_profile":[],"summary_memory":[],"active_fragments":[],"pending_fragments":[]}',
    { memory: prefs },
  );
  const facts = await ask(
    "用户偏好提取",
    '只提取当前用户明确的饮食、口味、场景偏好和记忆操作，不记录身份或联系信息。临时需求不长期保存。输出 {"extracted_facts":{"intent":"","memory_action":"","facts":[]}}',
    { conversation_context: state.history, user_message: q },
  );
  const result = await ask(
    "记忆比较与冲突识别",
    '闲聊或删除对象不明确 no_action，查询 query_memory，一致 consistent_update，新事实 new_memory，稳定偏好冲突 confirmation_required，明确删除已有记录 delete_required。场景差异不算冲突，过敏禁食优先，忽略待确认或失效记录。输出 {"decision":"","matched_memory":["原记录完整原文"],"confirmationquestion":""}',
    { ...recalled, ...facts, records: prefs, user_message: q },
  );
  const decision = str(result.decision);
  const removing =
    /删除|删掉|忘掉|忘记|清空|移除/.test(q) &&
    !/(别|不要|不用|不想).{0,2}删/.test(q);
  if (decision === "confirmation_required" || decision === "delete_required") {
    const matched_memory = prefs.filter((x) =>
      list(result.matched_memory).includes(x),
    );
    if (!matched_memory.length || removing !== (decision === "delete_required"))
      return { reply: "请说明要修改或删除哪条偏好，现有记录没有变化。" };
    const data = { decision, matched_memory, new_fact: facts, original: q };
    const reply = required(
      (
        await ask(
          "冲突与删除确认",
          '只询问是否按本次请求修改或删除指定偏好，不得声称已经修改。输出 {"reply":""}',
          data,
        )
      ).reply,
    );
    return pause(c, 2, reply, { ...data, reply, before: prefs });
  }
  if (removing)
    return { reply: "请说明要删除哪条已有偏好，现有记录没有变化。" };
  if (decision === "new_memory") {
    const added = list(
      (
        await ask(
          "记忆内容",
          '只生成本轮明确新增的饮食偏好，保留否定词和场景。输出 {"messageList":["喜欢咸香","不吃辣"]}',
          facts,
        )
      ).messageList,
    ).filter((x) => x.length <= 100 && !/\d{7}|@/.test(x));
    if (!added.length) return { reply: "想让我记住什么口味呢？" };
    c.prefs = [...new Set([...prefs, ...added])];
    return { reply: "好的，我记住你的偏好了" };
  }
  if (!["no_action", "query_memory", "consistent_update"].includes(decision))
    throw new ServiceError("记忆判断失败，未修改记录。");
  return {
    reply: required(
      (
        await ask(
          "客服自然回复",
          '仅根据现有偏好回复，不新增、不推荐商品。输出 {"reply":""}',
          { user_message: q, memory: prefs, decision },
        )
      ).reply,
    ),
  };
}
