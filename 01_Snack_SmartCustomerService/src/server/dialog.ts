import type { Context } from "./common";
import type { ResponseCard } from "../lib/local";
import { intent } from "../lib/flows";
import { action, guard } from "./policy";
import {
  serviceReply,
  productInquiry,
  disputedDelivery,
  manual,
} from "./support";
import { order } from "./order";
import { memory } from "./memory";
import { recommend } from "./recommend";
import items from "../lib/products.json";
import { str } from "./common";

export function empathy(q: string) {
  if (/送礼|送人/.test(q) && /急|快点|赶/.test(q))
    return "您赶着送礼，确实耽误不得。";
  if (/没人收|无人收/.test(q)) return "您担心到时没人收件，我理解。";
  if (/明天.*到|必须.*送/.test(q))
    return "我理解您有收货期限，但目前无法保证送达时间。";
  if (/着急|急用|赶时间|加急/.test(q))
    return "知道您着急用，我会先帮您确认情况。";
  if (/赔偿|补偿/.test(q)) return "理解您想尽快解决问题，避免反复处理。";
  if (/太慢|多久了|无语|不满意|差评|投诉|还.*退不了|不说话/.test(q))
    return "抱歉让您费心了。";
  return "";
}
export async function dialog(c: Context, user: string): Promise<ResponseCard> {
  const { state } = c;
  const q = c.q
    .replace(/\s+/g, "")
    .replace(/地止/g, "地址")
    .replace(/定单/g, "订单");
  const prev = state.topic,
    old = state.pending;
  if (prev !== "shopping" || /重新选|推荐其他|推荐搭配|换个话题/.test(q)) {
    delete state.shopping;
    delete state.shown;
  }

  const emotional = empathy(q);
  const respond = (
    topic: string,
    reply: string,
    suggest?: string[],
  ): ResponseCard => {
    state.topic = topic;
    return { reply: emotional + reply, suggest };
  };
  const help = (reason: string) =>
    respond(
      "service",
      reason + "需要店铺人工客服核实。我是智能助手，目前无法接通真人客服。",
    );
  const safe = guard(q);
  if (safe) return { reply: safe };
  const explicit = /SN\d{4}/i.test(q);
  const waiting = /没人收|无人收|着急配送|急用|着急送|催.*派件/.test(q);
  const deadline = /到不了.*退|送不到.*退|明天.*到.*差评/.test(q);
  const focus = explicit && /再问.*投诉|不用.*退|别.*退/.test(q);
  const delivery =
    /发货|发获|配送|派件|物流|出库|快递|签收|收[到道]货|到货|送到|几天到|什么时候到|到站|发没发/.test(
      q,
    );
  const noBuy = /还没下单|下单前|还未下单|准备买|现在下单|还没买/.test(q);
  const bought =
    !noBuy &&
    /已下单|已经下单|已买|买过|拍下|下的|刚买|订单|昨天下单|下单了/.test(q);
  if (/明确转人工|转接?人工|人工客服|找真人/.test(q) && !/不.*人工/.test(q))
    return respond("service", serviceReply(q) ?? manual);
  if (!focus && !deadline) {
    if (/转.*优惠券|优惠券/.test(q) && /申请退货/.test(q))
      return help("退货时的优惠处理");
    if (/货到付款/.test(q) && /钱|退/.test(q))
      return help("您问的是货到付款后退款退到哪里，具体返款渠道和取件进度");
    if (/优惠券|退券|券码/.test(q)) {
      state.topic = "coupon";
      return {
        reply:
          emotional +
          (/支付|抵扣|实付/.test(q)
            ? "您问的是优惠券抵扣金额如何处理，它和现金实付退款需要分开核对。"
            : "优惠券是否可用、叠加或退回取决于券的使用规则。") +
          manual,
      };
    }
    if (
      prev === "refund" &&
      !explicit &&
      !/查订单|查物流|推荐/.test(q) &&
      /钱|退款|款也|退回|退到|进度/.test(q)
    )
      return respond(
        "refund",
        (/货出不来|申请中/.test(q)
          ? "您说商品还没发出，退款仍在申请中，确实让人着急。"
          : "您是在追问之前申请的退款去向和到账进度。") +
          "具体退回渠道及进度" +
          manual,
      );
    if (/赔偿|补偿|无语.*退|退了.*无语/.test(q))
      return help(
        /赔偿|补偿/.test(q)
          ? "关于您提出的补偿，能否赔付及金额"
          : "您想退货退款，能否办理",
      );
    const notice = action(q) ?? serviceReply(q);
    if (notice) return respond(/退款/.test(q) ? "refund" : "service", notice);
  }
  if (old?.index === 2 && !delivery && !explicit && !/推荐|库存/.test(q))
    return call(2);
  if (
    /删除|删掉|忘记|记住|记下|记一下|还记得|偏好|清空/.test(q) &&
    !/推荐/.test(q)
  )
    return call(2);
  if (old?.index === 2) delete state.pending;
  if (
    (/(?:SKU\d+|库存|现货|生产日期|保质期|有货|缺货|补货|临期)/i.test(q) &&
      !delivery &&
      !/推荐/.test(q)) ||
    (old?.data.inquiry && !explicit && !delivery && !/推荐|订单|查单/.test(q))
  ) {
    if (old && !old.data.inquiry) delete state.pending;
    const id = q.match(/SKU\d+/i)?.[0].toUpperCase();
    if (id) state.sku = id;
    if (id && !/库存|现货|生产|日期|保质期/.test(q)) c.q += " 库存";
    const info = productInquiry(c);
    if (info) {
      state.topic = "stock";
      return info;
    }
  }
  if (
    noBuy ||
    (/运费|寄到|配送范围|可不可以寄/.test(q) && !bought) ||
    (prev === "presale" && !explicit && !bought && !/推荐|退款/.test(q))
  ) {
    if (prev === "presale" && !noBuy)
      return respond(
        "general",
        "我这里没有实时运费或配送时效，您可以在商品页选择收货地区后核对结算页的运费和预计到达时间。",
      );
    return respond(
      "presale",
      "您想了解哪款商品、送到哪个城市或区县？无需具体地址。运费和预计送达时间以结算页为准。",
    );
  }
  const arrival = /多久.*到|什么时候到|几天.*到|何时.*到|大概.*到/.test(q);
  if (
    !bought &&
    !explicit &&
    prev !== "order" &&
    (arrival || /多久送到|什么时候送到|几时能到/.test(q)) &&
    !/物流|快递|包裹|还没|不更新|出库|配送/.test(q)
  )
    return respond(
      "shipping",
      "您是想查已下单的包裹，还是了解下单前的配送时间？",
      ["已下单", "还没下单"],
    );
  if (
    /换一?[下个款]|换换|帮我换$/.test(q) &&
    !/推荐|已购|订单|口味|换个话题/.test(q) &&
    prev !== "shopping"
  )
    return respond("exchange", "您想换一款推荐，还是处理已买的商品？", [
      "换一款推荐",
      "已购商品换货",
      "修改订单",
    ]);
  if (/修改订单/.test(q)) return help("您想修改订单，能否操作");
  if (/小孩|儿童|孩子|宝宝/.test(q) && !/岁/.test(q))
    return respond("child", "孩子多大？有哪些需要避开的配料或饮食限制？");
  if (/一起吃|搭配吃/.test(q))
    return respond(
      "general",
      "您指的是哪几款食品？有没有需要避开的成分？请先核对包装配料，我无法保证搭配食用的安全性。",
    );
  if (prev === "child" && !delivery && !explicit)
    return respond(
      "general",
      "给孩子选零食时请核对包装标注的适用年龄、成分和食用提示；仅凭商品标签我无法确认是否适合。",
    );
  if (
    /申请未成功|申请失败|什么意思|怎么办|怎么处理|怎么回事|什么情况|有急用|不满意|差评/.test(
      q,
    ) &&
    !explicit &&
    !delivery &&
    !deadline
  )
    return respond(
      "general",
      "具体是哪一步遇到了问题？您也可以描述一下看到的提示。",
      ["查订单", "退货退款", "挑零食"],
    );
  if (
    arrival ||
    bought ||
    /(?:收[到道]货|送到|配送|到货|发货|收[到道]货|订单|签收|物流|出库|已下单|催派|快递)/.test(
      q,
    ) ||
    explicit ||
    deadline ||
    disputedDelivery(q) ||
    waiting ||
    (old?.index === 0 && !/推荐|挑零食|帮我选|想买/.test(q))
  ) {
    if (
      old?.index === 0 &&
      !explicit &&
      !/\d{4}/.test(q) &&
      !disputedDelivery(str(old.data.question) + q)
    ) {
      const reason = /快递站|到站/.test(q)
        ? "您提到包裹已到站但尚未派送。"
        : waiting
          ? "我无法直接催派，实际催派需要人工协助，目前无法接通真人。"
          : "要确认发货或配送的时间段，需要先查看这笔订单的状态。";
      old.data.question = (str(old.data.question) + "，" + q).slice(-700);
      return {
        ...respond("order", reason + "请提供订单号，我来核实最新进度。", [
          "SN1001",
          "SN1002",
          "SN1003",
          "SN1004",
        ]),
        pause: { event_id: c.id, type: 0 },
      };
    }
    if (focus) c.q = q.match(/SN\d{4}/i)?.[0] ?? q;
    return call(0);
  }
  if (
    prev === "shopping" &&
    state.shown &&
    /第[一二三123].*(?:多少钱|价格)/.test(q)
  ) {
    const idx = "一二三123".indexOf(q.match(/第([一二三123])/)?.[1] ?? "") % 3;
    const card = items.find((p) => p.sku_id === state.shown?.[idx]);
    return respond(
      "shopping",
      card
        ? card.product_name + "的单价是" + card.price.toFixed(2) + "元。"
        : "上次没有这款，请确认商品名称。",
    );
  }
  if (/挑一款|挑两|选个|给我挑|预算|每包|路上带|挑几|重新选零食/.test(q))
    return call(1);
  if (
    (old?.index === 1 && !old.data.inquiry) ||
    /推荐|帮我选|挑零食|挑几款|想买|预算|口味|礼盒|一盒|一包|一袋|茶叶|酸奶|面包|蛋糕|薯片/.test(
      q,
    ) ||
    (prev === "shopping" &&
      /换|改成|每件|不要|以内|别辣|送给|包装|其他/.test(q))
  )
    return call(1);
  const route = intent(q);
  if (route >= 0) return call(route);
  const result = await c.ask(
    "意图识别",
    '仅输出 {"intent":"order|recommend|memory|human|other"} 中一个值。明确查物流为 order，推荐零食 recommend，偏好 memory，需人工核实的售后 human，不明指代 other。',
    { q, history: state.history },
  );
  const code = ["order", "recommend", "memory", "human"].indexOf(
    str(result.intent),
  );
  if (code === 3) return help("您咨询的处理方式");
  if (code >= 0) return call(code);
  return respond("general", "您想处理哪件事？可以直接说说具体需求。", [
    "查订单",
    "挑零食",
    "退货退款",
  ]);
  async function call(index: number): Promise<ResponseCard> {
    if (state.pending?.index !== index || state.pending?.data.inquiry)
      delete state.pending;
    state.topic = ["order", "shopping", "memory"][index];
    c.called.push(index);
    const card =
      index === 0
        ? await order(c)
        : index === 1
          ? await recommend(c, user)
          : await memory(c);
    if (emotional) card.reply = emotional + card.reply;
    if (
      state.topic === "order" &&
      card.pause &&
      waiting &&
      !card.reply.includes("催派")
    )
      card.reply += " 我可以查进度，实际催派需要人工协助，目前无法接通真人。";
    return card;
  }
}
