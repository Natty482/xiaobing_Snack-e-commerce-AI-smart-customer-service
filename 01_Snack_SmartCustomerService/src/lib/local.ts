import items from "./products.json";
import { orderOf } from "./flows";
export type ResponseCard = {
  reply: string;
  products?: typeof items;
  tags?: string[];
  steps?: string[];
  suggest?: string[];
  pause?: { event_id: string; type: number };
  error?: string;
  failedIndex?: number;
  conversation?: string;
  called?: number[];
};
export function local(i: number, q: string, tags: string[]): ResponseCard {
  if (i === 0) {
    const id = orderOf(q);
    if (!id)
      return {
        reply: "请发一下订单号，我来帮你查进度。可以试试下面的演示订单。",
        suggest: ["SN1001", "SN1002", "SN1003", "SN1004"],
      };
    const state: Record<string, string> = {
      SN1001: "运输中 · 包裹已离开杭州转运中心，正在发往上海。请留意配送通知。",
      SN1002: "已付款，仓库正在打包。发货后就能查看物流。",
      SN1003: "已签收 · 包裹已放入小区快递柜，请查看取件短信。",
      SN1004: "物流异常 · 配送地址待确认。建议通过店铺人工客服核实地址。",
    };
    return {
      reply: state[id]
        ? "订单 " + id + "\n" + state[id]
        : "没有找到订单 " + id + "，请核对订单号，或试试 SN1001。",
      steps:
        id === "SN1001" ? ["已下单", "已发货", "运输中", "已签收"] : undefined,
      suggest: ["查订单 SN1002", "查订单 SN1004"],
    };
  }
  if (i === 2) {
    if (/忘掉|清空|删除/.test(q))
      return { tags: [], reply: "已清空本地偏好。" };
    if (/记得|有哪些|查看|什么偏好/.test(q))
      return {
        reply: tags.length
          ? "我记得你说过：" + tags.join("，")
          : "还没有保存偏好，告诉我你爱吃什么吧。",
      };
    const next = q
      .replace(
        /^(请|帮我|麻烦|你|记住|记下|记一下|我|的偏好是|偏好|[：:，, ])+/,
        "",
      )
      .split(/[，,。！、]/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (!next.length)
      return {
        reply: "想让我记住什么口味呢？",
        suggest: ["记住我喜欢咸香，不吃辣"],
      };
    return {
      tags: Array.from(new Set([...tags, ...next])),
      reply:
        "记住啦！" + next.join("，") + "。下次推荐零食时我会参考这些偏好。",
      suggest: ["推荐 40 元以内的追剧零食"],
    };
  }
  const context = [...tags, q].join("，");
  const cap = Number(
    q
      .match(/(\d+(?:\.\d+)?)\s*元|预算\s*(\d+)/)
      ?.slice(1)
      .find(Boolean) ?? Infinity,
  );
  const mild = /不.{0,3}辣|忌辣/.test(context);
  const keys = [
    "海苔",
    "薯",
    "饼干",
    "果干",
    "芒果",
    "坚果",
    "巧克力",
    "糖果",
    "辣",
    "甜",
    "咸香",
    "清淡",
    "原味",
    "追剧",
    "办公室",
    "分享",
    "低盐",
    "牛肉",
    "礼盒",
    "爆米花",
    "低甜",
    "无糖",
  ];
  const avoid = keys.filter(
    (k) =>
      context.includes("不吃" + k) ||
      context.includes("不要" + k) ||
      context.includes("不喜欢" + k),
  );
  const wanted = keys.filter(
    (k) => context.includes(k) && !avoid.includes(k) && !(k === "辣" && mild),
  );
  const required = wanted.filter(
    (k) =>
      q.includes(k) &&
      [
        "海苔",
        "薯",
        "饼干",
        "果干",
        "芒果",
        "坚果",
        "巧克力",
        "糖果",
        "牛肉",
        "礼盒",
        "爆米花",
      ].includes(k),
  );
  const ranked = items
    .flatMap((p) => {
      const desc = [
        p.product_name,
        p.category,
        p.taste_tags.replace("不辣", ""),
        p.scene_tags,
      ].join(",");
      if (required.length && !required.some((k) => desc.includes(k))) return [];
      if (
        p.stock_status !== "in_stock" ||
        p.price > cap ||
        (mild && !p.taste_tags.includes("不辣")) ||
        avoid.some((k) => desc.includes(k)) ||
        (/低糖|无糖/.test(context) && !desc.includes("无糖"))
      )
        return [];
      const score = wanted.reduce(
        (n, k) => n + (desc.includes(k) ? (q.includes(k) ? 3 : 1) : 0),
        0,
      );
      return [{ p, score }];
    })
    .sort((a, b) => b.score - a.score);
  const products = ranked.slice(0, 3).map((x) => x.p);
  return {
    reply: products.length
      ? (tags.length ? "参考了你记下的「" + tags.join("、") + "」。\n" : "") +
        (Number.isFinite(cap) ? "单件不超过 " + cap + " 元，" : "") +
        "这几款现货可以看看："
      : "暂时没找到合适的现货，试试调整预算或口味？",
    products,
    suggest: ["推荐 60 元以内的坚果", "记住我喜欢咸香，不吃辣"],
  };
}
