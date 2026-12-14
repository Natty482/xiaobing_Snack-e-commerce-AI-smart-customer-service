export function assessAgentInput(question: string) {
  return {
    hasOrder: /订单|SN\d+/i.test(question),
    hasLogistics: /物流|到哪|快递|发货|运单|签收/.test(question),
    hasPrice: /多少钱|价格|元|满.*减|优惠|活动|折扣/.test(question),
    hasRecommendation: /推荐|适合|想要|送礼|办公室|零食/.test(question),
    hasAllergy: /过敏|配料|特殊人群/.test(question),
    hasComplaint: /投诉|维权|曝光|食品安全/.test(question),
    hasScam: /中奖|转账|验证码|银行卡|身份证|诈骗/.test(question),
  };
}
