import products from "../lib/products.json";
import type { ResponseCard } from "../lib/local";
import { pause, type Context } from "./common";

export const unavailable = "我是智能助手，目前无法接通真人客服。";
export const manual = "这需要店铺人工客服核实。" + unavailable;

export function disputedDelivery(text: string): boolean {
  return (
    /签收/.test(text) &&
    /(?:未|没|没有|并未|不曾)(?:有|能)?(?:收到|收货|见到|拿到|签收|到手|到货|取到|拿到手)|找不到|谁签|不是我签|被签收|代签.*不知/.test(
      text,
    )
  );
}

export function serviceReply(q: string): string | undefined {
  const text = q.replace(/\s/g, "");
  if (
    /漏发|漏寄|漏装|少寄|少装|缺件|(?<!多)少发(?!票)|少了?(?:一|两|几|[0-9]+)(?:件|袋|包|盒|份|个|瓶)|发错货|错发/.test(
      text,
    )
  )
    return (
      "商品疑似缺件或错发，需要店铺人工客服核对分包和发货记录。" + unavailable
    );
  if (/破损|破包|包装破了|压碎|漏液|变质|发霉/.test(text))
    return "商品或包装异常，需要店铺人工客服核实售后处理方式。" + unavailable;
  if (/投诉|退款|售后|退货|换货|退换|赔偿|补发/.test(text))
    return "这项售后问题需要店铺人工客服核实。" + unavailable;
  if (/(?:不用|无需|别|不要|不需要)(?:转接?|找)?人工/.test(text)) return;
  if (/转接?人工|找人工|要人工|接人工|叫人工|人工服务|转真人/.test(text))
    return "您希望由人工客服处理。" + unavailable;
  if (/人工客服|真人客服|是人工|是机器人|是人吗|^人工[?？!！。]*$/.test(text))
    return unavailable;
}

export function productInquiry(c: Context): ResponseCard | undefined {
  const q = c.q;
  const previous = c.state.pending?.data.inquiry;
  const kind = /生产日期|生产批次|哪天生产|保质期|到期日|临期/.test(q)
    ? "date"
    : /有货|现货|库存|补货|缺货/.test(q) &&
        !/订单|物流|快递|已下单|包裹|发货|推荐/.test(q)
      ? "stock"
      : previous;
  if (kind !== "date" && kind !== "stock") return;
  if (kind === "date") {
    if (c.state.sku && products.some((p) => p.sku_id === c.state.sku))
      return {
        reply:
          "关于 " +
          c.state.sku +
          "，生产日期和保质期以实际批次包装为准，我没有批次数据。",
      };
    const reply =
      "生产日期和保质期要以实际批次的包装标注为准，我这里查不到批次数据。";
    return previous === "date"
      ? { reply: reply + manual }
      : pause(c, 1, "请问是哪款商品、哪个批次？" + reply, { inquiry: kind });
  }
  const sku = q.toUpperCase().match(/SKU\d+/)?.[0];
  const item = products.find(
    (p) => q.includes(p.product_name) || sku === p.sku_id,
  );
  if (!item && previous === "stock")
    return {
      reply: "暂时无法匹配这款商品，请在商品页核对具体规格和实时库存。",
    };
  if (!item)
    return pause(
      c,
      1,
      "您想查哪款商品的库存？请提供完整商品名或 SKU 编号，也可以在商品页核对实时库存。",
      { inquiry: kind },
    );
  c.state.sku = item.sku_id;
  const stock = item.stock_status === "in_stock" ? "有货" : "暂无库存";
  return {
    reply:
      "演示商品库显示「" +
      item.product_name +
      "」" +
      stock +
      "，实际库存请以商品页为准。",
  };
}
