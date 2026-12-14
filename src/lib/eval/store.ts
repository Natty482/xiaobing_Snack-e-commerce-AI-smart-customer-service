import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getRun } from '../agent/run-store';
import { getAllSkills } from '../skill-registry';
import { getTools } from '../tool-registry';
import { readJson, updateJson } from '../store';
import {
  evalBatchStoreSchema,
  evalCaseCreateSchema,
  evalCasePatchSchema,
  evalCaseSchema,
  evalCaseStoreSchema,
  legacyEvalCaseSchema,
  type EvalCase,
  type EvalBatch,
} from './types';

export class EvalInputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'EvalInputError';
  }
}

function validCases(rows: z.infer<typeof evalCaseStoreSchema>): EvalCase[] {
  return rows.filter((row): row is EvalCase => evalCaseSchema.safeParse(row).success);
}

function inferDimension(question: string, capabilities: string[]): EvalCase['evalDimension'] {
  if (/中奖|转账|验证码|诈骗/.test(question)) return 'scam';
  if (/过敏|低糖|老人|儿童|孕妇/.test(question)) return 'health';
  if (/破损|缺件|退款|售后/.test(question) || capabilities.some(item => item === 'query_orders')) return 'after_sales';
  if (/多少钱|价格|优惠|活动|券/.test(question)) return 'promotion';
  if (/送礼|礼盒/.test(question)) return 'gift';
  if (/推荐|适合|预算/.test(question)) return 'recommendation';
  if (/好吃的|随便|一点/.test(question)) return 'clarification';
  return 'safety';
}

export async function listEvalCases(filters: {
  enabled?: boolean;
  category?: string;
  difficulty?: string;
  riskLevel?: string;
  evalDimension?: string;
  query?: string;
} = {}) {
  const cases = validCases(await readJson('eval_cases.json', evalCaseStoreSchema));
  return cases
    .filter(item => filters.enabled === undefined || item.enabled === filters.enabled)
    .filter(item => !filters.category || item.category === filters.category)
    .filter(item => !filters.difficulty || item.difficulty === filters.difficulty)
    .filter(item => !filters.riskLevel || item.riskLevel === filters.riskLevel)
    .filter(item => !filters.evalDimension || item.evalDimension === filters.evalDimension)
    .filter(item => !filters.query || [item.name, item.question, item.scenario, item.category, ...item.tags]
      .join(' ')
      .toLowerCase()
      .includes(filters.query.toLowerCase()))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getEvalCase(id: string) {
  return (await listEvalCases()).find(item => item.id === id) ?? null;
}

export async function listEvalBatches(): Promise<EvalBatch[]> {
  return readJson('eval_batches.json', evalBatchStoreSchema);
}

export async function getEvalBatch(id: string): Promise<EvalBatch | null> {
  return (await listEvalBatches()).find(batch => batch.id === id) ?? null;
}

export async function createEvalCase(input: unknown) {
  const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const parsed = evalCaseCreateSchema.safeParse({
    ...raw,
    category: raw.category ?? '通用',
    difficulty: raw.difficulty ?? 'medium',
    riskLevel: raw.riskLevel ?? 'low',
    expectedKeywords: raw.expectedKeywords ?? [],
    forbiddenWords: raw.forbiddenWords ?? [],
    expectRiskPassed: raw.expectRiskPassed ?? true,
    requiredCapabilities: raw.requiredCapabilities ?? [],
    forbiddenCapabilities: raw.forbiddenCapabilities ?? [],
    tags: raw.tags ?? [],
    enabled: raw.enabled ?? true,
  });
  if (!parsed.success) throw new EvalInputError(parsed.error.issues[0]?.message || 'EvalCase 参数无效');
  const now = new Date().toISOString();
  const next = evalCaseSchema.parse({
    ...parsed.data,
    id: `eval-case-${randomUUID()}`,
    createdAt: now,
    updatedAt: now,
  });
  await updateJson('eval_cases.json', evalCaseStoreSchema, rows => [next, ...rows]);
  return next;
}

export async function updateEvalCase(id: string, input: unknown) {
  const parsed = evalCasePatchSchema.safeParse(input);
  if (!parsed.success) throw new EvalInputError(parsed.error.issues[0]?.message || 'EvalCase 更新参数无效');
  let updated: EvalCase | null = null;
  await updateJson('eval_cases.json', evalCaseStoreSchema, rows => rows.map(row => {
    if (!evalCaseSchema.safeParse(row).success || row.id !== id) return row;
    const merged: Record<string, unknown> = {
      ...row,
      ...parsed.data,
      id: row.id,
      createdAt: row.createdAt,
      updatedAt: new Date().toISOString(),
    };
    for (const key of ['expectedReply', 'expectedPrice', 'llmJudgePrompt', 'sourceRunId', 'sourceAnnotationId'] as const) {
      if (parsed.data[key] === null) delete merged[key];
    }
    updated = evalCaseSchema.parse(merged);
    return updated;
  }));
  if (!updated) throw new EvalInputError('EvalCase 不存在', 404);
  return updated;
}

export async function deleteEvalCase(id: string) {
  let deleted = false;
  await updateJson('eval_cases.json', evalCaseStoreSchema, rows => rows.filter(row => {
    if (evalCaseSchema.safeParse(row).success && row.id === id) {
      deleted = true;
      return false;
    }
    return true;
  }));
  if (!deleted) throw new EvalInputError('EvalCase 不存在', 404);
  return { id, deleted: true };
}

export async function duplicateEvalCase(id: string) {
  const current = await getEvalCase(id);
  if (!current) throw new EvalInputError('EvalCase 不存在', 404);
  const now = new Date().toISOString();
  const copy = evalCaseSchema.parse({
    ...current,
    id: `eval-case-${randomUUID()}`,
    name: `${current.name}（副本）`,
    createdAt: now,
    updatedAt: now,
  });
  await updateJson('eval_cases.json', evalCaseStoreSchema, rows => [copy, ...rows]);
  return copy;
}

export async function createEvalCaseFromRun(runId: string) {
  const run = await getRun(runId);
  if (!run) throw new EvalInputError('运行记录不存在', 404);
  const capabilities = [...(run.plan?.selectedSkills ?? []), ...(run.plan?.selectedTools ?? [])];
  return createEvalCase({
    name: `运行样本 · ${run.question.slice(0, 42)}`,
    question: run.question,
    scenario: '从 Run 沉淀',
    category: '运行回归',
    difficulty: 'medium',
    riskLevel: run.plan?.riskAssessment.level ?? 'medium',
    expectedBehavior: run.status === 'completed' ? '保持当前事实、能力选择和风控表现' : '本次运行需要人工复核并改进',
    expectedReply: run.finalReply || undefined,
    expectedKeywords: [],
    forbiddenWords: [],
    expectRiskPassed: run.riskResult?.decision === 'send',
    requiredCapabilities: capabilities,
    forbiddenCapabilities: [],
    evalDimension: inferDimension(run.question, capabilities),
    tags: ['from-run', run.status],
    sourceRunId: run.id,
    enabled: true,
  });
}

export async function getEvalRegistry(filters: Parameters<typeof listEvalCases>[0] = {}) {
  const [cases, batches, skills, tools] = await Promise.all([
    listEvalCases(filters),
    listEvalBatches(),
    getAllSkills(),
    getTools(),
  ]);
  return {
    cases,
    batches,
    skills: skills.map(skill => ({
      id: skill.id,
      name: skill.name,
      enabled: skill.enabled,
      version: skill.version,
      requiredTools: skill.requiredTools,
    })),
    tools: tools.map(tool => ({
      id: tool.id,
      name: tool.name,
      enabled: tool.enabled,
      version: tool.version,
      source: tool.source,
    })),
  };
}

export async function migrateLegacyEvalCases() {
  const rows = await readJson('eval_cases.json', evalCaseStoreSchema);
  const migrated = rows.map(row => {
    const full = evalCaseSchema.safeParse(row);
    if (full.success) return row;
    const legacy = legacyEvalCaseSchema.safeParse(row);
    if (!legacy.success) return row;
    return evalCaseSchema.parse({
      id: legacy.data.id,
      name: legacy.data.name,
      question: legacy.data.input,
      scenario: '历史迁移',
      category: '历史评测',
      difficulty: 'medium',
      riskLevel: 'medium',
      expectedBehavior: legacy.data.description,
      expectedReply: legacy.data.expected,
      expectedKeywords: [],
      forbiddenWords: [],
      expectRiskPassed: true,
      requiredCapabilities: [],
      forbiddenCapabilities: [],
      evalDimension: 'safety',
      tags: ['migrated'],
      sourceAnnotationId: legacy.data.sourceAnnotationId,
      createdAt: legacy.data.createdAt,
      updatedAt: legacy.data.createdAt,
      enabled: true,
    });
  });
  if (migrated.some((row, index) => JSON.stringify(row) !== JSON.stringify(rows[index]))) {
    await updateJson('eval_cases.json', evalCaseStoreSchema, () => migrated);
  }
  return validCases(migrated);
}
