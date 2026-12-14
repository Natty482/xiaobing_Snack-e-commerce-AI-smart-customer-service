export const flows = [
  {
    name: "订单查询",
    id: "7716184059492646912",
    desc: "查询订单状态与物流进度",
  },
  {
    name: "商品推荐",
    id: "7717205677421346835",
    desc: "根据口味和预算挑选零食",
  },
  { name: "记忆模块", id: "7718786669768736804", desc: "记录和读取顾客偏好" },
];
export const defaults = flows.map((_, i) => ({
  input: JSON.stringify(
    {
      USER_INPUT: "$text",
      user_id: "$user",
      CONVERSATION_NAME: "$user",
      ...(i === 0 ? { order_id: "$order" } : { preferences: "$memory" }),
    },
    null,
    2,
  ),
  output: "",
}));
export type Mapping = (typeof defaults)[number];
export function orderOf(s: string) {
  return s.match(/[a-z]*\d{4,}[a-z\d-]*/i)?.[0].toUpperCase() || "";
}
export function intent(s: string) {
  if (/记住|记一下|记得|忘掉|偏好|记忆|记下/.test(s)) return 2;
  if (
    /查单|订单|发货|快递|物流|包裹|签收|到哪|配送|运单|发获|出库|(?:已|刚|昨天).{0,5}(?:拍|下单|下的|买).*(?:到|发)/.test(
      s,
    ) ||
    orderOf(s)
  )
    return 0;
  if (
    /推荐|想吃|来点|零食|预算|买|换一|元|什么好|海苔|饼干|坚果|薯|果干/.test(s)
  )
    return 1;
  if (/喜欢|不吃|爱吃|不要|忌口/.test(s)) return 2;
  return -1;
}
