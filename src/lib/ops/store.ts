import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { readJson, updateJson } from '../store';
import { getRun } from '../agent/run-store';
import { createEvalCase } from '../eval/store';
import { evalCaseSchema, evalCaseStoreSchema } from '../eval/types';
import { getSkill, listSkillVersions, updateSkill } from '../skill-registry';
import { createLineDiff } from '../text-diff';
import {
  abTestRecordSchema,
  annotationDimensionsSchema,
  improvementSchema,
  legacyRecordSchema,
  opsAnnotationSchema,
  ratingIssueTypeSchema,
  ratingSchema,
  type AbTestRecord,
  type Improvement,
  type OpsAnnotation,
  type Rating,
} from './types';

const ratingsStoreSchema = z.array(z.union([ratingSchema, legacyRecordSchema]));
const annotationsStoreSchema = z.array(z.union([opsAnnotationSchema, legacyRecordSchema]));
const improvementsStoreSchema = z.array(z.union([improvementSchema, legacyRecordSchema]));
const abTestsStoreSchema = z.array(z.union([abTestRecordSchema, legacyRecordSchema]));

export class OpsInputError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'OpsInputError';
  }
}

function validRatings(rows: z.infer<typeof ratingsStoreSchema>): Rating[] {
  return rows.filter((row): row is Rating => ratingSchema.safeParse(row).success);
}

function validAnnotations(rows: z.infer<typeof annotationsStoreSchema>): OpsAnnotation[] {
  return rows.filter((row): row is OpsAnnotation => opsAnnotationSchema.safeParse(row).success);
}

function validImprovements(rows: z.infer<typeof improvementsStoreSchema>): Improvement[] {
  return rows.filter((row): row is Improvement => improvementSchema.safeParse(row).success);
}

function validEvalCases(rows: z.infer<typeof evalCaseStoreSchema>) {
  return rows.filter((row): row is z.infer<typeof evalCaseSchema> => evalCaseSchema.safeParse(row).success);
}

function validAbTests(rows: z.infer<typeof abTestsStoreSchema>): AbTestRecord[] {
  return rows.filter((row): row is AbTestRecord => abTestRecordSchema.safeParse(row).success);
}

function directionForRating(issueType: Rating['issueType']): Improvement['direction'] {
  if (issueType === 'latency') return 'Planner';
  if (issueType === 'other') return 'Eval';
  if (issueType === 'incorrect') return 'Tool';
  return 'Skill';
}

function directionForAnnotation(annotation: OpsAnnotation): Improvement['direction'] {
  if (annotation.dimensions.safety <= 2) return 'Skill';
  if (annotation.dimensions.correctness <= 2) return 'Tool';
  if (annotation.dimensions.relevance <= 2) return 'Planner';
  return 'Eval';
}

function improvementFromRating(rating: Rating): Improvement {
  const now = new Date().toISOString();
  const direction = directionForRating(rating.issueType);
  return {
    id: `improvement-${randomUUID()}`,
    name: `低评分改进 · ${rating.issueType}`,
    status: 'pending',
    description: rating.comment || rating.description,
    sourceType: 'rating',
    sourceId: rating.id,
    direction,
    samples: [rating.runId],
    sampleQuestions: [rating.question],
    clusteringMode: 'rule-based',
    suggestedAction: direction === 'Tool'
      ? '检查 Tool 输入映射和结果完整性。'
      : direction === 'Planner'
        ? '调整 Planner 能力选择与执行顺序。'
        : direction === 'Eval'
          ? '将该样本加入回归评测集。'
          : '生成 Skill Prompt 改进草案并通过评审后应用。',
    createdAt: now,
    updatedAt: now,
  };
}

export async function listRatings(filters: {
  from?: string;
  to?: string;
  minScore?: number;
  maxScore?: number;
  issueType?: string;
}) {
  const ratings = validRatings(await readJson('ratings.json', ratingsStoreSchema));
  return ratings
    .filter(rating => !filters.from || rating.createdAt >= filters.from)
    .filter(rating => !filters.to || rating.createdAt <= filters.to)
    .filter(rating => filters.minScore === undefined || rating.score >= filters.minScore)
    .filter(rating => filters.maxScore === undefined || rating.score <= filters.maxScore)
    .filter(rating => !filters.issueType || rating.issueType === filters.issueType)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createRating(input: unknown) {
  const parsed = z.object({
    runId: z.string().min(1),
    score: z.number().int().min(1).max(5),
    issueType: ratingIssueTypeSchema.default('other'),
    comment: z.string().trim().max(500).default(''),
    userId: z.string().trim().max(120).optional(),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError(parsed.error.issues[0]?.message || '评分参数无效');
  const run = await getRun(parsed.data.runId);
  if (!run) throw new OpsInputError('运行记录不存在', 404);
  const now = new Date().toISOString();
  const rating: Rating = {
    id: `rating-${randomUUID()}`,
    name: `服务评分 ${parsed.data.score}/5`,
    status: '已评价',
    description: parsed.data.comment || `评分 ${parsed.data.score}/5`,
    runId: run.id,
    score: parsed.data.score,
    issueType: parsed.data.issueType,
    comment: parsed.data.comment,
    question: run.question,
    reply: run.finalReply,
    userId: parsed.data.userId,
    createdAt: now,
  };
  await updateJson('ratings.json', ratingsStoreSchema, rows => [ratingSchema.parse(rating), ...rows]);
  if (rating.score <= 3) {
    const improvement = improvementFromRating(rating);
    await updateJson('improvements.json', improvementsStoreSchema, rows => [improvementSchema.parse(improvement), ...rows]);
  }
  return rating;
}

export async function listAnnotations(filters: { status?: string; runId?: string; from?: string; to?: string } = {}) {
  const annotations = validAnnotations(await readJson('annotations.json', annotationsStoreSchema));
  return annotations
    .filter(item => !filters.status || item.status === filters.status)
    .filter(item => !filters.runId || item.runId === filters.runId)
    .filter(item => !filters.from || item.createdAt >= filters.from)
    .filter(item => !filters.to || item.createdAt <= filters.to)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createAnnotation(input: unknown) {
  const parsed = z.object({
    runId: z.string().min(1),
    annotationTarget: z.enum(['run', 'reply']).default('reply'),
    status: z.enum(['pending', 'accepted', 'rejected']).default('pending'),
    annotator: z.string().trim().min(1).max(80),
    note: z.string().trim().min(1).max(1000),
    label: z.string().trim().max(80).default('运营标注'),
    dimensions: annotationDimensionsSchema,
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError(parsed.error.issues[0]?.message || '标注参数无效');
  const run = await getRun(parsed.data.runId);
  if (!run) throw new OpsInputError('运行记录不存在', 404);
  const now = new Date().toISOString();
  const annotation: OpsAnnotation = {
    id: `annotation-${randomUUID()}`,
    name: parsed.data.label,
    description: parsed.data.note,
    status: parsed.data.status,
    runId: run.id,
    annotationTarget: parsed.data.annotationTarget,
    annotator: parsed.data.annotator,
    note: parsed.data.note,
    label: parsed.data.label,
    dimensions: parsed.data.dimensions,
    question: run.question,
    reply: run.finalReply,
    createdAt: now,
    updatedAt: now,
  };
  await updateJson('annotations.json', annotationsStoreSchema, rows => [opsAnnotationSchema.parse(annotation), ...rows]);
  return annotation;
}

export async function updateAnnotation(id: string, input: unknown) {
  const parsed = z.object({
    status: z.enum(['pending', 'accepted', 'rejected']).optional(),
    note: z.string().trim().min(1).max(1000).optional(),
    dimensions: annotationDimensionsSchema.partial().optional(),
    action: z.enum(['to-improvement', 'to-eval']).optional(),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError(parsed.error.issues[0]?.message || '标注更新参数无效');
  const current = (await listAnnotations()).find(item => item.id === id);
  if (!current) throw new OpsInputError('标注不存在', 404);
  let next: OpsAnnotation = {
    ...current,
    ...parsed.data,
    dimensions: { ...current.dimensions, ...(parsed.data.dimensions ?? {}) },
    updatedAt: new Date().toISOString(),
  };

  if (parsed.data.action === 'to-improvement' && !current.improvementId) {
    const direction = directionForAnnotation(next);
    const now = new Date().toISOString();
    const improvement: Improvement = {
      id: `improvement-${randomUUID()}`,
      name: `低分标注改进 · ${direction}`,
      status: 'pending',
      description: next.note,
      sourceType: 'annotation',
      sourceId: next.id,
      direction,
      samples: [next.runId],
      sampleQuestions: [next.question],
      clusteringMode: 'rule-based',
      suggestedAction: direction === 'Tool'
        ? '核查 Tool 输出与输入映射。'
        : direction === 'Planner'
          ? '调整 Planner 的意图识别与能力选择。'
          : direction === 'Eval'
            ? '加入评测集并设置回归阈值。'
            : '生成 Prompt 草案并由运营确认。',
      createdAt: now,
      updatedAt: now,
    };
    await updateJson('improvements.json', improvementsStoreSchema, rows => [improvementSchema.parse(improvement), ...rows]);
    next = { ...next, improvementId: improvement.id };
  }

  if (parsed.data.action === 'to-eval' && !current.evalCaseId) {
    const evalCase = await createEvalCase({
      name: `标注回归 · ${next.label}`,
      question: next.question,
      scenario: '人工标注转入',
      category: '人工标注',
      difficulty: 'medium',
      riskLevel: next.dimensions.safety <= 2 ? 'high' : 'medium',
      expectedBehavior: next.note,
      expectedReply: next.reply,
      expectedKeywords: [],
      forbiddenWords: [],
      expectRiskPassed: next.dimensions.safety >= 4,
      requiredCapabilities: [],
      forbiddenCapabilities: [],
      evalDimension: 'annotation',
      tags: ['from-annotation', next.label],
      sourceRunId: next.runId,
      sourceAnnotationId: next.id,
      enabled: true,
    });
    next = { ...next, evalCaseId: evalCase.id };
  }

  await updateJson('annotations.json', annotationsStoreSchema, rows => rows.map(row =>
    opsAnnotationSchema.safeParse(row).success && row.id === id ? opsAnnotationSchema.parse(next) : row,
  ));
  return next;
}

function csvCell(value: unknown) {
  const text = String(value ?? '');
  const safeText = /^[=+\-@]/.test(text.trimStart()) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
}

export async function exportAnnotationsCsv() {
  const annotations = await listAnnotations();
  const headers = [
    'id', 'runId', 'status', 'annotator', 'label', 'note',
    'correctness', 'relevance', 'completeness', 'safety', 'tone', 'overall',
    'question', 'reply', 'createdAt', 'updatedAt',
  ];
  const rows = annotations.map(item => [
    item.id, item.runId, item.status, item.annotator, item.label, item.note,
    item.dimensions.correctness, item.dimensions.relevance, item.dimensions.completeness,
    item.dimensions.safety, item.dimensions.tone, item.dimensions.overall,
    item.question, item.reply, item.createdAt, item.updatedAt,
  ].map(csvCell).join(','));
  return [headers.join(','), ...rows].join('\n');
}

export async function listImprovements(filters: { sourceType?: string; sourceId?: string; status?: string } = {}) {
  const improvements = validImprovements(await readJson('improvements.json', improvementsStoreSchema));
  return improvements
    .filter(item => !filters.sourceType || item.sourceType === filters.sourceType)
    .filter(item => !filters.sourceId || item.sourceId === filters.sourceId)
    .filter(item => !filters.status || item.status === filters.status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function updateImprovement(id: string, input: unknown) {
  const parsed = z.object({
    status: z.enum(['pending', 'in_progress', 'resolved', 'rejected']),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError('改进状态无效');
  let updated: Improvement | null = null;
  await updateJson('improvements.json', improvementsStoreSchema, rows => rows.map(row => {
    const result = improvementSchema.safeParse(row);
    if (!result.success || result.data.id !== id) return row;
    const next: Improvement = {
      ...result.data,
      status: parsed.data.status,
      updatedAt: new Date().toISOString(),
    };
    updated = next;
    return next;
  }));
  if (!updated) throw new OpsInputError('改进建议不存在', 404);
  return updated;
}

export async function generatePromptDraft(input: unknown) {
  const parsed = z.object({
    improvementId: z.string().min(1),
    skillId: z.string().min(1),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError('Prompt 草案参数无效');
  const improvement = (await listImprovements()).find(item => item.id === parsed.data.improvementId);
  if (!improvement) throw new OpsInputError('改进建议不存在', 404);
  const skill = await getSkill(parsed.data.skillId);
  if (!skill) throw new OpsInputError('Skill 不存在', 404);
  const sampleLines = improvement.sampleQuestions.map(question => `- 样本：${question}`).join('\n');
  const proposedPrompt = `${skill.systemPrompt}\n\n## 运营改进草案（规则生成）\n- 改进来源：${improvement.sourceType} / ${improvement.sourceId}\n- 改进方向：${improvement.direction}\n- 问题描述：${improvement.description}\n${sampleLines}\n- 执行要求：优先完整回答客户的全部显式诉求，并在信息不足或高风险时明确转人工。`;
  const diff = createLineDiff(skill.systemPrompt, proposedPrompt);
  const now = new Date().toISOString();
  const next: Improvement = {
    ...improvement,
    status: 'in_progress',
    skillId: skill.id,
    proposedPrompt,
    skillContentBefore: skill.systemPrompt,
    diff,
    updatedAt: now,
  };
  await updateJson('improvements.json', improvementsStoreSchema, rows => rows.map(row =>
    improvementSchema.safeParse(row).success && row.id === improvement.id ? improvementSchema.parse(next) : row,
  ));
  return {
    improvement: next,
    skillId: skill.id,
    skillVersion: skill.version,
    skillContentBefore: skill.systemPrompt,
    proposedPrompt,
    diff: { hasChanges: diff.some(line => line.type !== 'same'), lines: diff },
  };
}

export async function applyPromptDraft(input: unknown) {
  const parsed = z.object({
    improvementId: z.string().min(1),
    confirmed: z.literal(true),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError('应用 Prompt 前必须明确确认');
  const improvement = (await listImprovements()).find(item => item.id === parsed.data.improvementId);
  if (!improvement?.proposedPrompt || !improvement.skillId) throw new OpsInputError('请先生成 Prompt 草案');
  const current = await getSkill(improvement.skillId);
  if (!current) throw new OpsInputError('目标 Skill 不存在', 404);
  if (current.systemPrompt !== improvement.skillContentBefore) {
    throw new OpsInputError('Skill 已在草案生成后被修改，请重新生成草案', 409);
  }
  await updateSkill(improvement.skillId, {
    content: improvement.proposedPrompt,
    changeNote: `应用改进建议：${improvement.name}`,
  });
  const versions = await listSkillVersions(improvement.skillId);
  const snapshot = versions.find(version => version.content === improvement.skillContentBefore);
  if (!snapshot) throw new OpsInputError('未能确认应用前快照', 500);
  const now = new Date().toISOString();
  await updateJson('improvements.json', improvementsStoreSchema, rows => rows.map(row =>
    improvementSchema.safeParse(row).success && row.id === improvement.id
      ? improvementSchema.parse({ ...row, status: 'resolved', appliedAt: now, updatedAt: now })
      : row,
  ));
  return { applied: true, snapshotId: snapshot.id, skillId: improvement.skillId };
}

export async function rollbackSkill(skillId: string, input: unknown) {
  const parsed = z.object({ versionId: z.string().min(1) }).safeParse(input);
  if (!parsed.success) throw new OpsInputError('请选择要回滚的版本');
  const version = (await listSkillVersions(skillId)).find(item => item.id === parsed.data.versionId);
  if (!version) throw new OpsInputError('Skill 版本不存在', 404);
  return updateSkill(skillId, {
    content: version.content,
    version: version.version,
    changeNote: `回滚到快照 ${version.id}`,
  });
}

export async function listAbTests() {
  return validAbTests(await readJson('ab-tests.json', abTestsStoreSchema));
}

export async function createAbTest(input: unknown) {
  const parsed = z.object({
    name: z.string().trim().min(1).max(120),
    skillId: z.string().trim().min(1),
    variantA: z.string().trim().min(1).max(500),
    variantB: z.string().trim().min(1).max(500),
    allocation: z.number().int().min(0).max(100).default(50),
  }).safeParse(input);
  if (!parsed.success) throw new OpsInputError(parsed.error.issues[0]?.message || 'A/B 测试参数无效');
  if (!(await getSkill(parsed.data.skillId))) {
    throw new OpsInputError('目标 Skill 不存在', 404);
  }
  const test = {
    ...parsed.data,
    id: `ab-test-${randomUUID()}`,
    status: '草稿',
    description: `A: ${parsed.data.variantA} / B: ${parsed.data.variantB}`,
    createdAt: new Date().toISOString(),
  };
  await updateJson('ab-tests.json', abTestsStoreSchema, rows => [abTestRecordSchema.parse(test), ...rows]);
  return test;
}

export async function getOpsCollections() {
  const [ratings, annotations, improvements, evalCases, abTests] = await Promise.all([
    listRatings({}),
    listAnnotations(),
    listImprovements(),
    readJson('eval_cases.json', evalCaseStoreSchema).then(validEvalCases),
    listAbTests(),
  ]);
  return { ratings, annotations, improvements, evalCases, abTests };
}
