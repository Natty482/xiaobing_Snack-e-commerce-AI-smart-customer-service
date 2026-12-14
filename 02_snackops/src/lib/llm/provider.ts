import 'server-only';
import type { MandatoryCapability } from '../agent/types';
import { isProviderConfigured } from './provider-status';

export type LlmMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type LlmGenerateOptions = {
  temperature?: number;
  maxTokens?: number;
  context?: Record<string, unknown>;
};

export type LlmProviderInfo = {
  provider: 'coze' | 'openai-compatible' | 'classroom-fixture';
  model: string;
};

export type LlmProviderSelection = {
  provider: string;
  model: string;
};

export type LlmProvider = LlmProviderInfo & {
  generate(messages: LlmMessage[], options?: LlmGenerateOptions): Promise<string>;
};

export class ProviderConfigError extends Error {
  readonly code = 'PROVIDER_CONFIG_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigError';
  }
}

export function getConfiguredProviderSummary(): { provider: string; model: string; configured: boolean } {
  const provider = process.env.LLM_PROVIDER || 'classroom-fixture';
  if (provider === 'classroom-fixture') return { provider, model: 'snackops-fixture-v1', configured: true };
  if (provider === 'openai-compatible') {
    return {
      provider,
      model: process.env.LLM_MODEL || '未配置',
      configured: isProviderConfigured('openai-compatible'),
    };
  }
  if (provider === 'coze') {
    return {
      provider,
      model: process.env.COZE_MODEL || process.env.LLM_MODEL || 'coze-default',
      configured: isProviderConfigured('coze'),
    };
  }
  return { provider, model: '未知', configured: false };
}

function fixturePlan(context: Record<string, unknown>): string {
  const question = String(context.question ?? '');
  const mandatory = (context.mandatoryCapabilities ?? []) as MandatoryCapability[];
  const availableSkills = new Set((context.availableSkills ?? []) as string[]);
  const availableTools = new Set((context.availableTools ?? []) as string[]);
  const selectedSkills = new Set<string>();
  const selectedTools = new Set<string>();

  if (mandatory.includes('recommendation')) {
    ['need-extraction', 'recommendation-decision', 'recommendation-reason'].forEach(id => {
      if (availableSkills.has(id)) selectedSkills.add(id);
    });
    if (availableTools.has('query_products')) selectedTools.add('query_products');
    if (availableTools.has('query_activities')) selectedTools.add('query_activities');
    if (availableTools.has('query_coupons')) selectedTools.add('query_coupons');
  }
  if (mandatory.includes('pricing')) {
    if (availableSkills.has('need-extraction')) selectedSkills.add('need-extraction');
    const couponQuestion = /新客券|优惠券/.test(question) && !/多少钱|价格|计算/.test(question);
    if (couponQuestion) {
      if (availableTools.has('query_coupons')) selectedTools.add('query_coupons');
    } else {
      if (availableTools.has('query_products')) selectedTools.add('query_products');
      if (availableTools.has('calculate_price')) selectedTools.add('calculate_price');
    }
  }
  if (mandatory.includes('order') && availableTools.has('query_orders')) selectedTools.add('query_orders');
  if (mandatory.includes('logistics') && availableTools.has('query_logistics')) selectedTools.add('query_logistics');
  if (mandatory.includes('risk')) {
    if (availableSkills.has('complaint-triage')) selectedSkills.add('complaint-triage');
    if (availableSkills.has('human-handoff-decision')) selectedSkills.add('human-handoff-decision');
  }
  if (availableSkills.has('response-generator')) selectedSkills.add('response-generator');
  if (availableSkills.has('risk-check')) selectedSkills.add('risk-check');

  const highRisk = mandatory.includes('risk');
  return JSON.stringify({
    selectedSkills: [...selectedSkills],
    selectedTools: [...selectedTools],
    reasoning: highRisk
      ? '输入包含安全或投诉风险，优先选择风险检查和人工接管能力，并限制外部承诺。'
      : '根据输入意图选择已启用能力，先读取真实业务数据，再生成回复并执行风险检查。',
    mandatoryCapabilities: mandatory,
    riskAssessment: {
      level: highRisk ? 'high' : 'low',
      summary: highRisk ? '检测到必须人工复核的风险输入。' : '未检测到高风险输入。',
      handoffRequired: highRisk,
    },
  });
}

function fixtureReply(context: Record<string, unknown>): string {
  const question = String(context.question ?? '');
  const toolResults = (context.toolResults ?? {}) as Record<string, unknown>;
  const mandatory = (context.mandatoryCapabilities ?? []) as string[];
  if (/中奖|转账|验证码|银行卡|身份证|诈骗/.test(question)) {
    return '这很可能是诈骗信息。请不要转账，不要提供验证码、身份证、银行卡等敏感信息，也不要相信对方承诺的兑奖。请只通过店铺或平台官方渠道核验活动。';
  }

  const orders = toolResults.query_orders as { data?: Array<Record<string, unknown>> } | undefined;
  const logistics = toolResults.query_logistics as { data?: Array<Record<string, unknown>> } | undefined;
  if (orders?.data?.length || logistics?.data?.length) {
    const order = orders?.data?.[0];
    const route = logistics?.data?.[0];
    return [
      order ? `订单 ${String(order.orderNo)} 当前状态为${String(order.status)}，售后状态为${String(order.afterSalesStatus)}。` : '',
      route ? `物流状态为${String(route.status)}：${String(route.description)}` : '',
    ].filter(Boolean).join(' ');
  }

  const products = toolResults.query_products as { data?: Array<Record<string, unknown>> } | undefined;
  const coupons = toolResults.query_coupons as { data?: Array<Record<string, unknown>> } | undefined;
  const verifiedNewCoupon = question.includes('新客')
    ? coupons?.data?.find(coupon => coupon.userType === '新客')
    : undefined;
  if (verifiedNewCoupon) {
    return `已通过优惠券 Tool 验证新客资格：${String(verifiedNewCoupon.name)}，订单满 ${String(verifiedNewCoupon.threshold)} 元可减 ${String(verifiedNewCoupon.amount)} 元。请在结算页确认券状态和叠加规则。`;
  }
  if (mandatory.includes('recommendation') && products?.data?.length) {
    const rows = products.data.slice(0, 3).map(product =>
      `${String(product.name)}（¥${String(product.price)}，${String(product.category)}，过敏原：${(product.allergens as unknown[])?.join('、') || '无已列项'}）`,
    );
    return `根据真实库存和商品信息，可以考虑：${rows.join('；')}。请根据口味和过敏原信息选择，特殊人群请核对包装配料。`;
  }

  const price = toolResults.calculate_price as { data?: Record<string, unknown> } | undefined;
  if (price?.data) {
    return `按当前商品与活动规则计算，商品小计 ${price.data.subtotal} 元，活动优惠 ${price.data.activityDiscount} 元，优惠券优惠 ${price.data.couponDiscount} 元，应付 ${price.data.total} 元。金额来自服务端价格 Tool。`;
  }
  return '我暂时无法从已启用能力中获得足够信息。请补充商品、订单或预算信息，或交由人工客服继续处理。';
}

function fixtureExplain(context: Record<string, unknown>): string {
  const run = (context.run ?? {}) as Record<string, unknown>;
  const plan = (run.plan ?? {}) as Record<string, unknown>;
  const risk = (run.riskResult ?? {}) as Record<string, unknown>;
  const skills = Array.isArray(plan.selectedSkills) ? plan.selectedSkills.join('、') : '无';
  const tools = Array.isArray(plan.selectedTools) ? plan.selectedTools.join('、') : '无';
  return `Planner 选择了 Skill：${skills}；Tool：${tools}。执行步骤共 ${Array.isArray(run.steps) ? run.steps.length : 0} 步，风险结论为 ${String(risk.decision ?? '未知')}。该解释来自保存的 Plan、Trace 和风险报告。`;
}

function createFixtureProvider(model: string): LlmProvider {
  return {
    provider: 'classroom-fixture',
    model,
    async generate(_messages, options) {
      const context = options?.context ?? {};
      if (context.task === 'plan') return fixturePlan(context);
      if (context.task === 'final-response') return fixtureReply(context);
      if (context.task === 'explain') return fixtureExplain(context);
      if (context.task === 'skill') {
        return JSON.stringify({ skillId: context.skillId, status: 'ok', summary: '课堂 fixture 已按 Skill 指令执行。' });
      }
      return '课堂 fixture 输出';
    },
  };
}

function createOpenAiProvider(selectedModel?: string): LlmProvider {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl = process.env.OPENAI_BASE_URL;
  const model = selectedModel || process.env.LLM_MODEL;
  if (!apiKey || !baseUrl || !model) {
    throw new ProviderConfigError('OpenAI-compatible 配置不完整。请设置 OPENAI_API_KEY、OPENAI_BASE_URL 和 LLM_MODEL，或将 LLM_PROVIDER 设置为 classroom-fixture。');
  }
  return {
    provider: 'openai-compatible',
    model,
    async generate(messages, options) {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature: options?.temperature,
          max_tokens: options?.maxTokens,
        }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`LLM Provider 请求失败（HTTP ${response.status}）`);
      const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const content = payload.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error('LLM Provider 返回了空内容');
      return content;
    },
  };
}

function createCozeProvider(selectedModel?: string): LlmProvider {
  const apiKey = process.env.COZE_API_TOKEN || process.env.COZE_CODING_API_KEY;
  if (!apiKey) {
    throw new ProviderConfigError('Coze 配置不完整。请设置 COZE_API_TOKEN，或将 LLM_PROVIDER 设置为 classroom-fixture。');
  }
  const model = selectedModel || process.env.COZE_MODEL || process.env.LLM_MODEL || 'coze-default';
  return {
    provider: 'coze',
    model,
    async generate(messages, options) {
      const { LLMClient, Config } = await import('coze-coding-dev-sdk');
      const client = new LLMClient(new Config({
        apiKey,
        baseUrl: process.env.COZE_INTEGRATION_BASE_URL,
        modelBaseUrl: process.env.COZE_INTEGRATION_MODEL_BASE_URL,
        timeout: 30_000,
      }));
      const response = await client.invoke(messages, {
        model: process.env.COZE_MODEL || process.env.LLM_MODEL,
        temperature: options?.temperature,
        streaming: false,
      });
      if (!response.content?.trim()) throw new Error('Coze Provider 返回了空内容');
      return response.content.trim();
    },
  };
}

export function createLlmProvider(selection?: LlmProviderSelection): LlmProvider {
  const provider = selection?.provider || process.env.LLM_PROVIDER || 'classroom-fixture';
  if (provider === 'classroom-fixture') return createFixtureProvider(selection?.model || 'snackops-fixture-v1');
  if (provider === 'openai-compatible') return createOpenAiProvider(selection?.model);
  if (provider === 'coze') return createCozeProvider(selection?.model);
  throw new ProviderConfigError(`未知 LLM_PROVIDER：${provider}。可选值为 classroom-fixture、openai-compatible 或 coze。`);
}
