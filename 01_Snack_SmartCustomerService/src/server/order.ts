import { pause, required, str, type Context } from "./common";
import rules from "./order-rules.json";
import type { ResponseCard } from "../lib/local";

import { disputedDelivery, manual as transfer } from "./support";
const fault = "出现了故障，很抱歉给您带来了不便，请重新输入";
const orders: Record<string, [keyof typeof rules.scripts, string]> = {
  SN1001: ["in_transit", "包裹已离开杭州转运中心，正在发往上海。"],
  SN1002: ["paid_pending_shipment", "已付款，仓库正在打包。"],
  SN1003: ["signed", "系统显示已签收，包裹放入小区快递柜。"],
  SN1004: ["abnormal_logistics", "物流异常，具体原因待核实。"],
};
export async function order(c: Context): Promise<ResponseCard> {
  const { q, ask, state } = c;
  const pending = state.pending?.data;
  const question = pending ? str(pending.question) + "，" + q : q;
  const dispute = disputedDelivery(question);
  const number = q
    .match(/(?:[a-z]+[-_]?)?\d{4,}[a-z\d-]*/i)?.[0]
    ?.toUpperCase();
  const phone = number && /^1\d{10}$/.test(number);
  const input = question.replace(/1\d{10}/g, "[已提供手机号]");
  const params = await ask(
    "订单参数提取",
    rules.prompts["121016"] +
      "\n手机号已由本地识别。输出 JSON，含 need_more_info,order_id,phone_number,query_type。",
    { input },
  );
  const extracted = str(params.order_id).toUpperCase();
  const id = phone
    ? number === "13800000001"
      ? "SN1001"
      : ""
    : number ||
      (extracted && extracted !== "NULL" && q.toUpperCase().includes(extracted)
        ? extracted
        : "");
  if (
    (!id && !phone) ||
    (!pending && !number && params.need_more_info === true)
  ) {
    if (pending && (!dispute || disputedDelivery(str(pending.question))))
      return { reply: transfer };
    const prompt = dispute
      ? "您说物流显示已签收，但实际没有收到。请提供订单号，我先核对签收记录。若记录与实际不符，需要人工调查，目前无法接通真人客服。"
      : /物流.*(?:不动|更新|停|没变)/.test(question)
        ? "请发一下订单号，我来核实最近的物流进度，看看包裹停在哪一步。"
        : /发货/.test(question)
          ? "请提供订单号，我先核实发货状态，再确认是否有预计发货时间。"
          : "请提供演示订单号，我来核实这笔订单的最新状态。";
    return {
      ...pause(c, 0, prompt, { question }),
      suggest: Object.keys(orders),
    };
  }
  const [status, detail] = orders[id] ?? [
    "order_not_found",
    "未匹配到演示订单",
  ];
  if (dispute && status === "signed")
    return {
      reply:
        detail +
        "您反馈没有收到，请先核对取件通知和代收情况。若仍未找到，" +
        transfer,
    };
  const facts = {
    USER_INPUT: input,
    finalStatusDesc: status,
    statusDetail: detail,
    output1: rules.scripts[status],
    人工服务: "仅引导联系人工，不能声称已转接。请勿索取真实个人信息。",
  };
  const draft = required(
    (
      await ask(
        "客服回复",
        rules.prompts["135675"] + ' 输出 {"output":"回复"}',
        facts,
      )
    ).output,
  );
  const check = await ask(
    "反思检测节点",
    rules.prompts["187444"] +
      ' 输出 {"action":"send|rewrite|transfer_human|fallback","issues":[],"rewrite_instruction":""}',
    { ...facts, output: draft },
  );
  if (status === "order_not_found")
    return {
      reply: "暂未查到匹配的订单，请先核对下单账号和订单号。" + transfer,
    };
  if (
    check.action === "transfer_human" ||
    status === "abnormal_logistics" ||
    (status === "signed" && /没收到|未收到|没拿到|找不到/.test(question)) ||
    (/退款|赔偿|换货|退货|差评|投诉/.test(question) &&
      !/不用.*退|再问.*投诉|到不了.*退|送不到.*退/.test(question))
  )
    return {
      reply:
        (status === "abnormal_logistics"
          ? "物流状态异常，具体原因待核实。"
          : "") + transfer,
    };
  if (check.action !== "send" && check.action !== "rewrite")
    return { reply: fault };
  const reply =
    check.action === "send"
      ? draft
      : required(
          (
            await ask(
              "重写回复内容",
              rules.prompts["107669"] + ' 输出 {"output":"回复"}',
              {
                ...facts,
                output: draft,
                issues: check.issues,
                rewrite_instruction: check.rewrite_instruction,
              },
            )
          ).output,
        );
  return {
    reply: /已.{0,5}转接|保证送达|承诺赔偿/.test(reply) ? transfer : reply,
  };
}
