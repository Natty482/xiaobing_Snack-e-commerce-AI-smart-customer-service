export function orderOf(s: string) {
  return s.match(/[a-z]*\d{4,}[a-z\d-]*/i)?.[0].toUpperCase() || "";
}
export function intent(s: string) {
  if (/记住|记一下|记得|忘掉|偏好|记忆|记下/.test(s)) return 2;
  if (/查单|订单|发货|快递|物流|包裹|签收|到哪|配送|运单/.test(s) || orderOf(s))
    return 0;
  if (
    /推荐|想吃|来点|零食|预算|买|换一|元|什么好|海苔|饼干|坚果|薯|果干/.test(s)
  )
    return 1;
  if (/喜欢|不吃|爱吃|不要|忌口/.test(s)) return 2;
  return -1;
}
