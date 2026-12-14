import items from "../lib/products.json";
import tables from "./tables.json";
import { list, pause, str, type Context } from "./common";
import type { ResponseCard } from "../lib/local";

type Item = (typeof items)[number];
const cents = (n: number) => Math.round(n * 100);
const money = (n: number) => (n / 100).toFixed(2) + "元";
function num(raw: string) {
  if (!raw) return 0;
  if (/^\d/.test(raw)) return Number(raw);
  const d = (s: string) => (s === "两" ? 2 : "零一二三四五六七八九".indexOf(s));
  if (!raw.includes("十")) return d(raw);
  const [a, b] = raw.split("十");
  return (a ? d(a) : 1) * 10 + (b ? d(b) : 0);
}
function within(start: string, end: string, now: number) {
  const time = (s: string) => Date.parse(s.replace(" ", "T") + "+08:00");
  return time(start) <= now && now <= time(end);
}
export function validPromotions(user: string, now: number) {
  const level =
    tables.user.find((u) => u.user_id === user)?.member_level ?? "普通用户";
  return {
    coupon_table: tables.coupon.filter(
      (c) =>
        level === c.eligible_user_type &&
        within(c.start_time, c.end_until, now),
    ),
    activity_table: tables.activity.filter((a) =>
      within(a.start_time, a.end_time, now),
    ),
  };
}
export function bundle(eligible: Item[], count: number, limit: number) {
  // 按相关性选第一个可行组合；用剩余最便宜商品的价格判断后续是否可行。
  const out: Item[] = [];
  for (let i = 0; i < eligible.length && out.length < count; i++) {
    const p = eligible[i],
      slots = count - out.length - 1;
    const tail = eligible
      .slice(i + 1)
      .map((x) => cents(x.price))
      .sort((a, b) => a - b)
      .slice(0, slots);
    if (
      tail.length === slots &&
      cents(p.price) + tail.reduce((a, b) => a + b, 0) <= limit
    ) {
      out.push(p);
      limit -= cents(p.price);
    }
  }
  return out.length === count ? out : [];
}
export async function recommend(
  c: Context,
  user: string,
): Promise<ResponseCard> {
  const { q, state, ask, prefs } = c;
  const follow = state.shopping ?? str(state.pending?.data.question);
  const input = [follow, q].filter(Boolean).join("，").slice(-1200);
  state.shopping = input;
  const missing = input
    .match(/面包|茶叶|绿茶|红茶|酸奶|蛋糕|薯片|奶粉|牛奶|茶包|雪媚|甜点/g)
    ?.at(-1);
  if (missing && !items.some((p) => p.product_name.includes(missing))) {
    const attributes = [
      "草莓",
      "甜",
      "新鲜",
      "非冷藏",
      "多件装",
      "袋装",
      "清香",
    ].filter((x) => input.includes(x));
    if (/多个装/.test(input)) attributes.push("一盒多件");
    const alternative =
      missing === "薯片"
        ? "薯角"
        : /茶|奶/.test(missing)
          ? "搭配饮品的饼干"
          : "其他糕点";
    return {
      reply:
        "当前商品库没有找到" +
        attributes.join("、") +
        missing +
        "。您愿意换成" +
        alternative +
        "吗？",
      suggest: ["推荐" + alternative, "重新选零食"],
    };
  }
  if (/礼盒/.test(q) && !/预算|送|\d|推荐|哪|什么|帮我选/.test(q) && !follow)
    return {
      ...pause(c, 1, "想要哪类礼盒？可以告诉我偏好或大致预算。", {
        question: input,
      }),
      suggest: ["综合礼盒", "海苔礼盒", "饼干礼盒"],
    };
  const promos = validPromotions(user, Date.now());
  const need = await ask(
    "需求信息提取",
    '从用户连续发言提取最新条件。新预算替换之前的预算，保留未修改限制。预算按人民币数字，不把数量当预算。避免项用正向词。输出 {"budget_max":null,"category":"","avoid_tags":[],"taste":[],"scene":"","package":"","recipient":""}。',
    {
      USER_INPUT: input,
      preferences: prefs,
      history: state.history,
      ...promos,
    },
  );
  const amount = Array.from(
    input.matchAll(
      /(?:预算(?:每件|每款|总共)?|每件|单价|每款|不超过|最多|改成|总共|总价|只有|出)\s*([零一二三四五六七八九十两]+|\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块|以内)/g,
    ),
  ).at(-1);
  const cap = amount
    ? cents(num(amount[1] ?? amount[2]))
    : typeof need.budget_max === "number"
      ? cents(need.budget_max)
      : Infinity;
  const count = num(
    input.match(/([一二两三四五六七八九十]|\d+)(?:款|种|件|包|袋|盒)/)?.[1] ??
      "",
  );
  const per = /单价|每件|每款|每包|每袋/.test(input);
  const total = count > 1 && !per && Number.isFinite(cap);
  const fixed = input.match(/每包([一二两三四五六七八九十]+|\d+)(?:块|元)/);
  if (
    fixed &&
    count > 1 &&
    /只出|就出|总价|总共/.test(input) &&
    cents(num(fixed[1]) * count) > cap
  )
    return {
      reply:
        "按这个单价，" +
        count +
        "包合计" +
        money(cents(num(fixed[1]) * count)) +
        "，超过" +
        money(cap) +
        "预算。您想减少数量，还是换单价更低的商品？",
    };
  const kind = input
    .match(
      /海苔|饼干|果干|果脯|坚果|巧克力|薯角|辣条|牛肉|糖果|曲奇|薯脆片|零食礼盒/g,
    )
    ?.at(-1);
  const scene = input
    .match(/办公室|追剧|早餐|通勤|旅行|分享|送礼|聚会/g)
    ?.at(-1);
  const portable = /路上|方便带|携带|便携/.test(input);
  const small = /独立小包|独立包装|小包装/.test(input);
  const gift =
    /礼盒/.test(input) && !/不要礼盒|不用礼盒|不买礼盒|换独立/.test(input);
  const mild = /不.{0,3}辣|忌辣|别辣|免辣/.test([...prefs, input].join("，"));
  const avoid = list(need.avoid_tags).filter((x) => x !== "辣");
  const tastes = list(need.taste);
  if (
    !kind &&
    !scene &&
    !portable &&
    !small &&
    !gift &&
    !amount &&
    !count &&
    !tastes.length &&
    !/口味|不辣|送同事/.test(input)
  ) {
    const card = pause(c, 1, "您大概想花多少钱，或者喜欢什么口味？", {
      question: input,
    });
    return { ...card, suggest: ["30元以内", "喜欢咸香", "不吃辣"] };
  }
  const terms = [...tastes, str(need.category), str(need.scene)].filter(
    Boolean,
  );
  const eligible = items.filter((p) => {
    const detail = [
      p.product_name,
      p.category,
      p.package_tags,
      p.taste_tags,
      p.scene_tags,
    ].join(" ");
    return (
      p.stock_status === "in_stock" &&
      cents(p.price) <= cap &&
      (!kind || detail.includes(kind)) &&
      (!scene || p.scene_tags.includes(scene)) &&
      (!/办公室/.test(input) || p.scene_tags.includes("办公室")) &&
      (!portable || /便携|小包|旅行/.test(detail)) &&
      (!small || /独立|小包/.test(p.package_tags)) &&
      (!gift || detail.includes("礼盒")) &&
      (!mild || p.taste_tags.includes("不辣")) &&
      !avoid.some((a) => detail.includes(a)) &&
      (!/换一|别的/.test(q) || !state.shown?.includes(p.sku_id))
    );
  });
  const score = (p: Item) =>
    terms.filter((t) =>
      [p.product_name, p.category, p.scene_tags, p.taste_tags]
        .join(" ")
        .includes(t),
    ).length;
  eligible.sort((a, b) => score(b) - score(a) || a.price - b.price);
  const products = total
    ? bundle(eligible, count, cap)
    : eligible.slice(0, count || 3);
  if (!products.length && !items.some((p) => p.stock_status === "in_stock"))
    return { reply: "当前商品库里所有商品均已缺货，暂时没有在售的推荐。" };
  if (!products.length)
    return {
      reply:
        "没有找到同时满足" +
        [
          kind,
          scene,
          mild ? "不辣" : "",
          count ? count + "款" : "",
          Number.isFinite(cap) ? money(cap) + "以内" : "",
        ]
          .filter(Boolean)
          .join("、") +
        "的在售商品。您想调整预算还是品类？",
    };
  state.shown = products.map((p) => p.sku_id);
  const sum = products.reduce((a, p) => a + cents(p.price), 0);
  const intro =
    count && products.length < count
      ? "符合条件的只有" + products.length + "款。"
      : "为您选了" + products.length + "款。";
  return {
    products,
    reply:
      intro +
      products
        .map(
          (p) =>
            p.product_name +
            " " +
            money(cents(p.price)) +
            "（" +
            p.taste_tags +
            "）",
        )
        .join("、") +
      "。" +
      (count ? "合计" + money(sum) + "。" : "") +
      "按商品标价计算。",
  };
}
