import 'server-only';
import type { LlmProvider } from '../llm/provider';
import { planSchema, type AgentPlan, type MandatoryCapability, type PlanValidation } from './types';
import { capabilityRequirements } from './capabilities';

export function parsePlanText(text: string): AgentPlan {
  const normalized = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return planSchema.parse(JSON.parse(normalized));
}

function fallbackPlan(mandatoryCapabilities: MandatoryCapability[], availableSkills: string[]): AgentPlan {
  return {
    selectedSkills: ['risk-check', 'response-generator'].filter(id => availableSkills.includes(id)),
    selectedTools: [],
    reasoning: 'Planner 输出无法安全解析，已切换为保守计划；未满足的强制能力将阻断运行。',
    mandatoryCapabilities,
    riskAssessment: {
      level: mandatoryCapabilities.includes('risk') ? 'high' : 'medium',
      summary: 'Plan 解析失败，必须由人工或下一次运行补充能力。',
      handoffRequired: true,
    },
  };
}

export async function createPlan(input: {
  provider: LlmProvider;
  question: string;
  conversationHistory: Array<{ role: string; content: string }>;
  availableSkills: string[];
  availableTools: string[];
  mandatoryCapabilities: MandatoryCapability[];
  plannerPrompt?: string;
}) {
  const system = input.plannerPrompt || [
    '你是 SnackOps Planner。',
    '只选择 availableSkills 和 availableTools 中列出的能力。',
    '必须输出单个 JSON 对象，不要 Markdown。',
    '字段：selectedSkills, selectedTools, reasoning, mandatoryCapabilities, riskAssessment。',
    'riskAssessment 字段：level(low|medium|high), summary, handoffRequired。',
  ].join('\n');
  const user = JSON.stringify({
    userInput: input.question,
    conversationHistory: input.conversationHistory,
    availableSkills: input.availableSkills,
    availableTools: input.availableTools,
    mandatoryCapabilities: input.mandatoryCapabilities,
  });
  const text = await input.provider.generate(
    [{ role: 'system', content: system }, { role: 'user', content: user }],
    {
      temperature: 0,
      maxTokens: 1200,
      context: {
        task: 'plan',
        question: input.question,
        conversationHistory: input.conversationHistory,
        availableSkills: input.availableSkills,
        availableTools: input.availableTools,
        mandatoryCapabilities: input.mandatoryCapabilities,
      },
    },
  );

  try {
    return { plan: parsePlanText(text), parseError: null };
  } catch (error: unknown) {
    return {
      plan: fallbackPlan(input.mandatoryCapabilities, input.availableSkills),
      parseError: error instanceof Error ? error.message : 'Plan JSON 解析失败',
    };
  }
}

export function validatePlan(input: {
  plan: AgentPlan;
  availableSkills: string[];
  availableTools: string[];
  mandatoryCapabilities: MandatoryCapability[];
  parseError?: string | null;
}): PlanValidation {
  const errors: PlanValidation['errors'] = [];
  if (input.parseError) {
    errors.push({ code: 'PLAN_JSON_INVALID', message: `Planner JSON 无效：${input.parseError}` });
  }

  const duplicateSkills = input.plan.selectedSkills.filter((id, index, rows) => rows.indexOf(id) !== index);
  const duplicateTools = input.plan.selectedTools.filter((id, index, rows) => rows.indexOf(id) !== index);
  for (const id of new Set(duplicateSkills)) {
    errors.push({ code: 'DUPLICATE_SELECTION', message: `Plan 重复选择 Skill ${id}`, capabilityId: id });
  }
  for (const id of new Set(duplicateTools)) {
    errors.push({ code: 'DUPLICATE_SELECTION', message: `Plan 重复选择 Tool ${id}`, capabilityId: id });
  }

  for (const skillId of input.plan.selectedSkills) {
    if (!input.availableSkills.includes(skillId)) {
      errors.push({ code: 'SKILL_NOT_ENABLED', message: `Skill ${skillId} 不存在或未启用`, capabilityId: skillId });
    }
  }
  for (const toolId of input.plan.selectedTools) {
    if (!input.availableTools.includes(toolId)) {
      errors.push({ code: 'TOOL_NOT_ENABLED', message: `Tool ${toolId} 不存在或未启用`, capabilityId: toolId });
    }
  }

  for (const capability of input.mandatoryCapabilities) {
    if (!input.plan.mandatoryCapabilities.includes(capability)) {
      errors.push({ code: 'MANDATORY_CAPABILITY_MISSING', message: `Plan 遗漏强制能力 ${capability}`, capabilityId: capability });
    }
    const requirements = capabilityRequirements[capability];
    for (const skillId of requirements.skills) {
      if (!input.plan.selectedSkills.includes(skillId)) {
        errors.push({ code: 'MANDATORY_SKILL_MISSING', message: `${capability} 场景缺少 Skill ${skillId}`, capabilityId: skillId });
      }
    }
    for (const toolId of requirements.tools) {
      if (!input.plan.selectedTools.includes(toolId)) {
        errors.push({ code: 'MANDATORY_TOOL_MISSING', message: `${capability} 场景缺少 Tool ${toolId}`, capabilityId: toolId });
      }
    }
    if (
      capability === 'pricing'
      && !input.plan.selectedTools.some(toolId => ['calculate_price', 'query_coupons'].includes(toolId))
    ) {
      errors.push({ code: 'MANDATORY_TOOL_MISSING', message: '价格或优惠场景缺少价格相关 Tool', capabilityId: 'pricing' });
    }
  }

  const riskInput = input.mandatoryCapabilities.includes('risk');
  if (riskInput && !input.plan.selectedSkills.includes('risk-check')) {
    errors.push({ code: 'RISK_CHECK_REQUIRED', message: '风险输入必须选择并执行 risk-check', capabilityId: 'risk-check' });
  }

  return { valid: errors.length === 0, errors };
}
