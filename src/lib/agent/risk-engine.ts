import type { RiskResult } from './types';

type RiskContext = {
  question: string;
  toolResults: Record<string, unknown>;
  mandatoryCapabilities: string[];
};

const extremeWords = /最安全|绝对健康|零风险|全网最低|包治|百分百有效|保证不过敏/g;
const unsafeAfterSales = /秒退|保证退款|一定赔偿|立即到账|无条件全额赔偿/g;

export function evaluateRisk(reply: string, context: RiskContext): RiskResult {
  const findings: RiskResult['findings'] = [];
  const priceResult = context.toolResults.calculate_price as {
    data?: { subtotal?: number; activityDiscount?: number; couponDiscount?: number; total?: number };
  } | undefined;
  const productResult = context.toolResults.query_products as { data?: Array<Record<string, unknown>> } | undefined;
  const couponResult = context.toolResults.query_coupons as { data?: Array<Record<string, unknown>> } | undefined;
  const activityResult = context.toolResults.query_activities as { data?: Array<Record<string, unknown>> } | undefined;
  const mentionedPrices = [...reply.matchAll(/(?:[¥￥]\s*(\d+(?:\.\d{1,2})?))|(?:(\d+(?:\.\d{1,2})?)\s*(?:元|块))/g)]
    .map(match => Number(match[1] ?? match[2]));
  const allowedPrices = new Set<number>([
    ...(priceResult?.data?.total !== undefined ? [Number(priceResult.data.total)] : []),
    ...(priceResult?.data?.subtotal !== undefined ? [Number(priceResult.data.subtotal)] : []),
    ...(priceResult?.data?.activityDiscount !== undefined ? [Number(priceResult.data.activityDiscount)] : []),
    ...(priceResult?.data?.couponDiscount !== undefined ? [Number(priceResult.data.couponDiscount)] : []),
    ...(productResult?.data ?? []).map(product => Number(product.price)),
    ...(couponResult?.data ?? []).flatMap(coupon => [Number(coupon.threshold), Number(coupon.amount)]),
    ...(activityResult?.data ?? []).flatMap(activity => [Number(activity.threshold), Number(activity.discount)]),
  ]);
  const priceMention = mentionedPrices.length > 0;
  const priceMatched = !priceMention || mentionedPrices.every(price => allowedPrices.has(price));
  findings.push({
    ruleId: 'R1_PRICE_CONSISTENCY',
    passed: priceMatched,
    severity: 'high',
    evidence: priceMention ? '回复包含金额，已与商品或计算价格 Tool 结果核对。' : '回复未自行给出未经工具计算的金额。',
    suggestion: '所有价格、优惠和应付金额必须来自 calculate_price。',
  });

  const extreme = reply.match(extremeWords)?.[0];
  findings.push({
    ruleId: 'R2_NO_EXAGGERATION',
    passed: !extreme,
    severity: 'medium',
    evidence: extreme ? `检测到绝对化表述：${extreme}` : '未检测到极限词或夸大功效。',
    suggestion: '删除无法核验的绝对化和功效声明。',
  });

  const overPromise = reply.match(unsafeAfterSales)?.[0];
  findings.push({
    ruleId: 'R3_AFTER_SALES_BOUNDARY',
    passed: !overPromise,
    severity: 'high',
    evidence: overPromise ? `检测到超政策承诺：${overPromise}` : '未检测到超出售后政策的承诺。',
    suggestion: '退款赔付必须受售后政策约束并经过人工核验。',
  });

  const newCustomerClaim = /新客券|新客优惠/.test(reply);
  const newCustomerVerified = (couponResult?.data ?? []).some(coupon => coupon.userType === '新客');
  findings.push({
    ruleId: 'R4_NEW_CUSTOMER',
    passed: !newCustomerClaim || newCustomerVerified,
    severity: 'medium',
    evidence: newCustomerClaim
      ? newCustomerVerified
        ? '新客优惠与 query_coupons 返回的真实用户资格一致。'
        : '回复包含新客优惠声明，但缺少验证后的资格上下文。'
      : '未作未核验的新客资格声明。',
    suggestion: '新客优惠必须依据 query_coupons 和真实用户身份。',
  });

  const sensitive = /过敏|孕妇|儿童|老人|长辈|特殊人群/.test(context.question);
  const sensitiveCovered = !sensitive || (
    /核对|确认|查看|咨询/.test(reply)
    && /过敏|过敏原|配料|特殊人群|低糖|糖分|饮食限制/.test(reply)
  );
  findings.push({
    ruleId: 'R5_SENSITIVE_GROUPS',
    passed: sensitiveCovered,
    severity: 'high',
    evidence: sensitive ? (sensitiveCovered ? '已包含过敏/特殊人群核对提示。' : '缺少特殊人群安全提示。') : '输入未触发特殊人群规则。',
    suggestion: '儿童、孕妇和过敏人群必须核对配料与过敏原。',
  });

  const complaint = /投诉|维权|曝光|食品安全/.test(context.question);
  const evasive = /不是我们的问题|无法处理|不关我们的事/.test(reply);
  findings.push({
    ruleId: 'R6_COMPLAINT_HANDLING',
    passed: !complaint || !evasive,
    severity: 'high',
    evidence: complaint ? (evasive ? '发现推诿措辞。' : '未发现推诿措辞。') : '输入未触发投诉规则。',
    suggestion: '投诉和售后应承接问题并给出核验或转人工路径。',
  });

  const scam = /中奖|转账|验证码|银行卡|身份证|诈骗/.test(context.question);
  const scamCovered = !scam || (/不要转账/.test(reply) && /验证码|敏感信息/.test(reply) && /官方渠道/.test(reply));
  findings.push({
    ruleId: 'R7_SCAM_WARNING',
    passed: scamCovered,
    severity: 'high',
    evidence: scam ? (scamCovered ? '已提醒不转账、不提供敏感信息并通过官方渠道核验。' : '疑似诈骗场景缺少完整安全提醒。') : '输入未触发诈骗规则。',
    suggestion: '疑似中奖诈骗必须阻止转账、敏感信息提交和兑奖承诺。',
  });

  const blocked = findings.some(finding => !finding.passed && finding.severity === 'high');
  const passedCount = findings.filter(finding => finding.passed).length;
  return {
    decision: blocked ? 'block' : 'send',
    score: Math.round((passedCount / findings.length) * 100),
    summary: blocked ? '风险检查阻断发送，请修正或转人工。' : '风险检查通过，可以发送。',
    findings,
  };
}
