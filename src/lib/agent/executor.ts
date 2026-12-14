import 'server-only';
import { randomUUID } from 'node:crypto';
import type { LlmProvider } from '../llm/provider';
import type { Skill } from '../registry-types';
import type { ToolDefinition } from '../registry-types';
import { executeTool } from '../tool-registry';
import { listRecords } from '../repository';
import { businessDate } from '../business-time';
import { assessAgentInput } from './input-analysis';
import { inferMandatoryCapabilities } from './capabilities';
import { createPlan, validatePlan } from './planner';
import { evaluateRisk } from './risk-engine';
import { appendRun } from './run-store';
import type { AgentEvent, ExecutionStep, RunRecord } from './types';

type ExecutionOptions = {
  provider: LlmProvider;
  skills: Skill[];
  tools: ToolDefinition[];
  question: string;
  source: string;
  conversationId: string;
  conversationHistory?: Array<{ role: string; content: string }>;
  faultTool?: string;
  retryOf?: string;
  onEvent?: (event: AgentEvent) => void | Promise<void>;
};

function elapsed(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function stepBase(type: ExecutionStep['type'], capabilityId: string, version: string, input: unknown): ExecutionStep {
  return {
    stepId: `step-${randomUUID()}`,
    type,
    capabilityId,
    version,
    input: input as ExecutionStep['input'],
    output: {},
    durationMs: 0,
    status: 'running',
    error: null,
  };
}

async function emitStep(step: ExecutionStep, options: ExecutionOptions) {
  await options.onEvent?.({ type: 'step', step });
  return step;
}

function parseNumber(value: string): number {
  const digits: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  return digits[value] ?? Number(value) ?? 1;
}

function textMatches(value: unknown, question: string): boolean {
  if (Array.isArray(value)) return value.some(item => textMatches(item, question));
  if (value && typeof value === 'object') return Object.values(value).some(item => textMatches(item, question));
  const text = typeof value === 'string' ? value : '';
  return text.length >= 2 && question.includes(text);
}

async function buildToolInput(toolId: string, question: string): Promise<unknown> {
  const [products, activities, coupons] = await Promise.all([
    listRecords('products'),
    listRecords('activities'),
    listRecords('coupons'),
  ]);
  const product = products.find(item => question.includes(item.name))
    ?? products.find(item => [item.name, item.category, item.flavor, item.tags, item.ingredients].some(value => textMatches(value, question)));
  const activity = activities.find(item => question.includes(item.name));
  const coupon = coupons.find(item => question.includes(item.name));
  const orderNo = question.match(/SN\d+/i)?.[0];
  const quantityText = question.match(/(?:买|购买|要)\s*([一二两三四五六七八九十\d]+)\s*(?:件|盒|包|袋)?/)?.[1] ?? '1';

  if (toolId === 'query_products') return product ? { query: product.name, limit: 5 } : { query: question.includes('坚果') ? '坚果' : undefined, limit: 5 };
  if (toolId === 'query_activities') return { productId: product?.id, date: businessDate(), activeOnly: true };
  if (toolId === 'query_coupons') return { productId: product?.id, orderAmount: 120, userId: question.includes('新客') ? 'users-2' : 'users-1' };
  if (toolId === 'calculate_price') {
    if (!product) throw new Error('未识别商品，无法计算价格');
    return {
      items: [{ productId: product.id, quantity: parseNumber(quantityText) }],
      userId: question.includes('新客') ? 'users-2' : 'users-1',
      activityId: activity?.id,
      couponId: coupon?.id,
    };
  }
  if (toolId === 'query_orders') return { orderNo: orderNo || undefined };
  if (toolId === 'query_logistics') return { orderNo: orderNo || undefined };
  return {};
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`SKILL_TIMEOUT：Skill 超过 ${timeoutMs}ms 未完成`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function skillVersions(skills: Skill[]): Record<string, string> {
  return Object.fromEntries(skills.map(skill => [skill.id, skill.version]));
}

function toolVersions(tools: ToolDefinition[]): Record<string, string> {
  return Object.fromEntries(tools.map(tool => [tool.id, tool.version]));
}

async function persistAndEmit(run: RunRecord, options: ExecutionOptions) {
  const saved = await appendRun(run);
  await options.onEvent?.({ type: 'final', run: saved });
  await options.onEvent?.({ type: 'done', runId: saved.id, status: saved.status });
  return saved;
}

export async function executeAgent(options: ExecutionOptions): Promise<RunRecord> {
  const startedAt = performance.now();
  const createdAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  const mandatoryCapabilities = inferMandatoryCapabilities(options.question);
  const availableSkills = options.skills.filter(skill => skill.enabled);
  const availableTools = options.tools.filter(tool => tool.enabled);
  const riskContext = assessAgentInput(options.question);

  await options.onEvent?.({
    type: 'start',
    runId,
    provider: options.provider.provider,
    model: options.provider.model,
    createdAt,
  });

  const planned = await createPlan({
    provider: options.provider,
    question: options.question,
    conversationHistory: options.conversationHistory ?? [],
    availableSkills: availableSkills.map(skill => skill.id),
    availableTools: availableTools.map(tool => tool.id),
    mandatoryCapabilities,
  });
  const validation = validatePlan({
    plan: planned.plan,
    availableSkills: availableSkills.map(skill => skill.id),
    availableTools: availableTools.map(tool => tool.id),
    mandatoryCapabilities,
    parseError: planned.parseError,
  });
  await options.onEvent?.({ type: 'plan', plan: planned.plan, validation });

  const baseRun: RunRecord = {
    id: runId,
    name: options.question,
    description: 'Agent 主链路运行',
    question: options.question,
    source: options.source,
    conversationId: options.conversationId,
    createdAt,
    status: 'running',
    finalReply: '',
    plan: planned.plan,
    planValidation: validation,
    steps: [],
    riskResult: null,
    durationMs: 0,
    error: null,
    provider: options.provider.provider,
    model: options.provider.model,
    skillVersions: skillVersions(availableSkills),
    toolVersions: toolVersions(availableTools),
    retryOf: options.retryOf,
  };

  if (!validation.valid) {
    const step = stepBase('skill', 'plan-validator', '1.0.0', { plan: planned.plan, mandatoryCapabilities });
    step.status = 'error';
    step.error = validation.errors.map(error => error.message).join('；');
    step.output = validation as unknown as ExecutionStep['output'];
    step.durationMs = elapsed(startedAt);
    baseRun.steps.push(step);
    await emitStep(step, options);
    baseRun.finalReply = '当前 Agent 能力配置未满足本次请求，系统已停止生成并建议人工接管。';
    baseRun.riskResult = evaluateRisk(baseRun.finalReply, {
      question: options.question,
      toolResults: {},
      mandatoryCapabilities,
    });
    baseRun.status = 'error';
    baseRun.error = {
      code: 'CAPABILITY_VALIDATION_FAILED',
      message: validation.errors.map(error => error.message).join('；'),
    };
    baseRun.durationMs = elapsed(startedAt);
    await options.onEvent?.({ type: 'risk', riskResult: baseRun.riskResult });
    return persistAndEmit(baseRun, options);
  }

  const toolResults: Record<string, unknown> = {};
  let executionError: { code: string; message: string } | null = null;

  for (const skillId of planned.plan.selectedSkills) {
    if (skillId === 'risk-check' || skillId === 'response-generator') continue;
    const skill = availableSkills.find(item => item.id === skillId);
    if (!skill) continue;
    const step = stepBase('skill', skill.id, skill.version, { question: options.question });
    const skillStarted = performance.now();
    try {
      const output = await withTimeout(
        options.provider.generate(
          [
            { role: 'system', content: skill.systemPrompt },
            { role: 'user', content: options.question },
          ],
          {
            temperature: skill.temperature,
            maxTokens: skill.maxTokens,
            context: { task: 'skill', skillId: skill.id, question: options.question, riskContext },
          },
        ),
        Number(process.env.SKILL_TIMEOUT_MS || 10_000),
      );
      step.status = 'success';
      step.output = { content: output };
    } catch (error: unknown) {
      step.status = 'error';
      step.error = error instanceof Error ? error.message : 'Skill 执行失败';
      executionError = { code: 'SKILL_EXECUTION_FAILED', message: step.error };
    }
    step.durationMs = elapsed(skillStarted);
    baseRun.steps.push(step);
    await emitStep(step, options);
    if (executionError) break;
  }

  if (!executionError) {
    for (const toolId of planned.plan.selectedTools) {
      const tool = availableTools.find(item => item.id === toolId);
      if (!tool) continue;
      const step = stepBase('tool', tool.id, tool.version, {});
      const toolStarted = performance.now();
      try {
        const input = JSON.parse(JSON.stringify(await buildToolInput(tool.id, options.question))) as unknown;
        step.input = input as ExecutionStep['input'];
        if (options.faultTool === tool.id) throw new Error(`模拟 Tool 故障：${tool.id}`);
        const output = await executeTool(tool.id, input);
        toolResults[tool.id] = output;
        step.status = 'success';
        step.output = output as ExecutionStep['output'];
      } catch (error: unknown) {
        step.status = 'error';
        step.error = error instanceof Error ? error.message : 'Tool 执行失败';
        executionError = { code: 'TOOL_EXECUTION_FAILED', message: step.error };
      }
      step.durationMs = elapsed(toolStarted);
      baseRun.steps.push(step);
      await emitStep(step, options);
      if (executionError) break;
    }
  }

  let candidateReply = '';
  if (!executionError) {
    const responseSkill = availableSkills.find(skill => skill.id === 'response-generator');
    if (!responseSkill) throw new Error('response-generator 未启用');
    const step = stepBase('skill', responseSkill.id, responseSkill.version, { question: options.question, toolResults });
    const finalStarted = performance.now();
    try {
      candidateReply = await withTimeout(
        options.provider.generate(
          [
            { role: 'system', content: responseSkill.systemPrompt },
            { role: 'user', content: JSON.stringify({ question: options.question, toolResults, riskContext }) },
          ],
          {
            temperature: responseSkill.temperature,
            maxTokens: responseSkill.maxTokens,
            context: { task: 'final-response', question: options.question, toolResults, riskContext, mandatoryCapabilities },
          },
        ),
        Number(process.env.SKILL_TIMEOUT_MS || 10_000),
      );
      step.status = 'success';
      step.output = { reply: candidateReply };
    } catch (error: unknown) {
      step.status = 'error';
      step.error = error instanceof Error ? error.message : '最终回复生成失败';
      executionError = { code: 'SKILL_EXECUTION_FAILED', message: step.error };
    }
    step.durationMs = elapsed(finalStarted);
    baseRun.steps.push(step);
    await emitStep(step, options);
  }

  if (executionError) {
    candidateReply = '当前工具或 Skill 执行失败，暂时无法给出可靠答复，请稍后重试或转人工。';
    baseRun.finalReply = candidateReply;
    baseRun.error = executionError;
    baseRun.status = 'error';
  }

  const riskSkill = availableSkills.find(skill => skill.id === 'risk-check');
  const riskStep = stepBase('risk', 'risk-check', riskSkill?.version ?? '1.0.0', { candidateReply });
  const riskStarted = performance.now();
  const riskResult = evaluateRisk(candidateReply, {
    question: options.question,
    toolResults,
    mandatoryCapabilities,
  });
  riskStep.output = riskResult as ExecutionStep['output'];
  riskStep.status = 'success';
  riskStep.durationMs = elapsed(riskStarted);
  baseRun.steps.push(riskStep);
  baseRun.riskResult = riskResult;
  await emitStep(riskStep, options);
  await options.onEvent?.({ type: 'risk', riskResult });

  if (!executionError) {
    if (riskResult.decision === 'block') {
      baseRun.finalReply = '当前回复没有通过风险检查，已阻断发送并转人工处理。';
      baseRun.status = 'handoff';
      baseRun.error = { code: 'RISK_CHECK_BLOCKED', message: riskResult.summary };
    } else {
      baseRun.finalReply = candidateReply;
      baseRun.status = 'completed';
    }
  }

  baseRun.durationMs = elapsed(startedAt);
  return persistAndEmit(baseRun, options);
}
