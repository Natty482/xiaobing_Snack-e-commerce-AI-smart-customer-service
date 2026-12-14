import type { MandatoryCapability } from './types';

export function inferMandatoryCapabilities(question: string): MandatoryCapability[] {
  const capabilities = new Set<MandatoryCapability>(['response']);
  if (/推荐|适合|想要|送礼|办公室|零食|预算/.test(question)) capabilities.add('recommendation');
  if (/多少钱|价格|满.*减|折扣|优惠|优惠券|新客券|活动|运费/.test(question)) capabilities.add('pricing');
  if (/订单|SN\d+/i.test(question)) capabilities.add('order');
  if (/物流|到哪|快递|发货|运单|签收/.test(question)) capabilities.add('logistics');
  if (/中奖|转账|验证码|银行卡|身份证|诈骗|过敏|孕妇|儿童|老人|长辈|特殊人群|投诉|食品安全|虚假宣传/.test(question)) capabilities.add('risk');
  return [...capabilities];
}

export const capabilityRequirements: Record<MandatoryCapability, { skills: string[]; tools: string[] }> = {
  recommendation: {
    skills: ['recommendation-decision'],
    tools: ['query_products'],
  },
  pricing: {
    skills: [],
    tools: [],
  },
  order: {
    skills: [],
    tools: ['query_orders'],
  },
  logistics: {
    skills: [],
    tools: ['query_logistics'],
  },
  risk: {
    skills: ['risk-check'],
    tools: [],
  },
  response: {
    skills: ['response-generator'],
    tools: [],
  },
};
