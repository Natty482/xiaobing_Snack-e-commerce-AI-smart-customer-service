import items from "../lib/products.json";
import tables from "./tables.json";
import { list, required, pause, str, type Context } from "./common";
import { object, ServiceError } from "./model";
import type { ResponseCard } from "../lib/local";
const none = { reply: "抱歉，我这边没有找到适合您的，要不您重新选一下？" };
function active(start: string, end: string, now: number) {
  const ms = (s: string) => Date.parse(s.replace(" ", "T") + "+08:00");
  return ms(start) <= now && now <= ms(end);
}
export async function recommend(
  c: Context,
  user: string,
): Promise<ResponseCard> {
  const { ask, prefs, state, q } = c;
  const input = [str(state.pending?.data.question), q]
    .filter(Boolean)
    .join("，")
    .slice(-1600);
  const need = await ask(
    "需求信息提取",
    '提取明确需求。结合长期偏好，以当前场景为准，保留禁忌。输出 {"budget_max":null,"avoid_tags":[],"category":"","taste":[],"scene":"","purpose":"","package":"","recipient":"","special":"","raw_user_need":""}。无预算用 null，避开项用正向关键词如辣。',
    { USER_INPUT: input, preferences: prefs, history: state.history },
  );
  const check = await ask(
    "信息完整性判断",
    '预算、品类、口味、场景、目的、包装、排除项、送礼对象、特殊人群中有两项或强约束即可推荐。泛问需追问，特殊人群缺关键信息需追问。输出 {"is_sufficient":true,"need_follow_up":false,"missing_critical":[],"available_constraint":[],"follow_up_question":""}',
    need,
  );
  if (check.need_follow_up !== false || check.is_sufficient !== true) {
    const reply = required(
      (
        await ask(
          "追问客服助手",
          '简短追问缺失的关键条件，不重复询问。输出 {"output":""}',
          { USER_INPUT: input, ...check },
        )
      ).output,
    );
    return pause(c, 1, reply, { question: input });
  }
  const query = await ask(
    "query生成器",
    '将需求转换为商品库检索词，按词分开，使用短词。输出 {"terms":["海苔","咸香","追剧"]}',
    { input, need },
  );
  const terms = list(query.terms);
  const context = [...prefs, input].join("，");
  const mild = /不.{0,3}辣|忌辣/.test(context);
  const avoid = list(need.avoid_tags);
  const explicit = input.match(
    /(?:预算|不超过|最多)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:元|块)/,
  );
  const cap = Math.min(
    Number(explicit?.[1] ?? explicit?.[2] ?? Infinity),
    Number(need.budget_max ?? Infinity),
  );
  const candidates = items
    .map((p) => {
      const desc = [
        p.category,
        p.product_name,
        p.taste_tags.replace("不辣", ""),
        p.scene_tags,
        p.package_tags,
        p.people_tags,
      ].join(" ");
      return { p, desc, score: terms.filter((k) => desc.includes(k)).length };
    })
    .filter((x) => x.score || !terms.length)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15);
  if (!candidates.length) return none;
  const filter = await ask(
    "硬过滤器",
    '过滤缺货、超预算、禁忌、品类不符、不能确认过敏安全的商品，只返回通过的SKU编号。输出 {"qualified_products":["SKU001"],"filtered_out_product":[]}',
    {
      candidate_products: candidates.map((x) => x.p),
      need,
      avoid_tags: avoid,
      preferences: prefs,
    },
  );
  const allowed = list(filter.qualified_products);
  const qualified = candidates
    .filter(
      ({ p, desc }) =>
        allowed.includes(p.sku_id) &&
        p.stock_status === "in_stock" &&
        p.price <= cap &&
        (!mild || p.taste_tags.includes("不辣")) &&
        !avoid.some((k) => desc.includes(k)),
    )
    .map((x) => x.p);
  if (!qualified.length) return none;
  const level =
    tables.user.find((u) => u.user_id === user)?.member_level ?? "普通用户";
  const now = Date.now();
  const coupon_table = tables.coupon.filter(
    (x) =>
      level === x.eligible_user_type && active(x.start_time, x.end_until, now),
  );
  const activity_table = tables.activity.filter((x) =>
    active(x.start_time, x.end_time, now),
  );
  const rank = await ask(
    "推荐排序节点",
    '按需求匹配、会员资格、适用SKU、门槛、可叠加性和优惠后价值排序，最多三个方案。允许单品、多件、组合、合理凑单、送礼、对比，不能超预算。输出 {"qualified_products":["SKU001"],"plans":[]}',
    {
      raw_user_need: need,
      member_level: level,
      qualified_products: qualified,
      coupon_table,
      activity_table,
    },
  );
  const products = [...new Set(list(rank.qualified_products))]
    .flatMap((id) => qualified.filter((p) => p.sku_id === id))
    .slice(0, 3);
  if (!products.length) return none;
  const facts = {
    USER_INPUT: input,
    raw_user_need: need,
    qualified_products: products,
    coupon_table,
    activity_table,
    plans: rank.plans,
  };
  const reasons = await ask(
    "推荐理由",
    '只依据入选商品事实说明匹配理由。输出 {"recommend_reasons":[]}',
    facts,
  );
  const draft = required(
    (
      await ask(
        "客服话术生成",
        '结合理由简洁介绍商品，下方另有商品卡片。不虚构优惠或健康保证。输出 {"output":""}',
        { ...facts, ...reasons },
      )
    ).output,
  );
  const review = await ask(
    "安全与合规检查",
    '检查预算、禁忌、库存、商品事实、优惠和安全性。输出 {"outputcheck":{"pass":true,"issues":[],"rewrite_instruction":""}}',
    { ...facts, input: draft, avoid_tags: avoid, budget_max: need.budget_max },
  );
  if (
    !object(review.outputcheck) ||
    typeof review.outputcheck.pass !== "boolean"
  )
    throw new ServiceError("推荐结果未完成合规检查，请重试。");
  const reply = review.outputcheck.pass
    ? draft
    : required(
        (
          await ask(
            "重写回复内容",
            '根据合规意见改写，仅提及入选商品。输出 {"output":""}',
            { ...facts, ...reasons, output: draft, ...review.outputcheck },
          )
        ).output,
      );
  return { reply, products };
}
