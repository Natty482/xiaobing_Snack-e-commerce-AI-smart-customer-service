import { z } from 'zod';

export const evalDifficultySchema = z.enum(['easy', 'medium', 'hard']);
export const evalRiskLevelSchema = z.enum(['low', 'medium', 'high']);
export const evalDimensionSchema = z.enum([
  'recommendation',
  'gift',
  'health',
  'pricing',
  'after_sales',
  'promotion',
  'safety',
  'scam',
  'clarification',
  'annotation',
]);

export const expectedKeywordGroupSchema = z.object({
  operator: z.enum(['AND', 'OR']),
  keywords: z.array(z.string().trim().min(1)).min(1),
});

export const evalCaseSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(160),
  question: z.string().trim().min(2).max(2000),
  scenario: z.string().trim().min(1).max(100),
  category: z.string().trim().min(1).max(100),
  difficulty: evalDifficultySchema,
  riskLevel: evalRiskLevelSchema,
  expectedBehavior: z.string().trim().min(1).max(2000),
  expectedReply: z.string().trim().max(5000).optional(),
  expectedKeywords: z.array(expectedKeywordGroupSchema).default([]),
  forbiddenWords: z.array(z.string().trim().min(1).max(100)).default([]),
  expectedPrice: z.number().nonnegative().optional(),
  expectRiskPassed: z.boolean().default(true),
  requiredCapabilities: z.array(z.string().trim().min(1)).default([]),
  forbiddenCapabilities: z.array(z.string().trim().min(1)).default([]),
  evalDimension: evalDimensionSchema,
  llmJudgePrompt: z.string().trim().max(5000).optional(),
  tags: z.array(z.string().trim().min(1).max(60)).default([]),
  sourceRunId: z.string().trim().max(160).optional(),
  sourceAnnotationId: z.string().trim().max(160).optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  enabled: z.boolean().default(true),
});

export const evalCaseCreateSchema = evalCaseSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).partial({
  category: true,
  difficulty: true,
  riskLevel: true,
  expectedReply: true,
  expectedKeywords: true,
  forbiddenWords: true,
  expectedPrice: true,
  expectRiskPassed: true,
  requiredCapabilities: true,
  forbiddenCapabilities: true,
  llmJudgePrompt: true,
  tags: true,
  sourceRunId: true,
  sourceAnnotationId: true,
  enabled: true,
});

export const evalCasePatchSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  question: z.string().trim().min(2).max(2000).optional(),
  scenario: z.string().trim().min(1).max(100).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  difficulty: evalDifficultySchema.optional(),
  riskLevel: evalRiskLevelSchema.optional(),
  expectedBehavior: z.string().trim().min(1).max(2000).optional(),
  expectedReply: z.string().trim().max(5000).nullable().optional(),
  expectedKeywords: z.array(expectedKeywordGroupSchema).optional(),
  forbiddenWords: z.array(z.string().trim().min(1).max(100)).optional(),
  expectedPrice: z.number().nonnegative().nullable().optional(),
  expectRiskPassed: z.boolean().optional(),
  requiredCapabilities: z.array(z.string().trim().min(1)).optional(),
  forbiddenCapabilities: z.array(z.string().trim().min(1)).optional(),
  evalDimension: evalDimensionSchema.optional(),
  llmJudgePrompt: z.string().trim().max(5000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).optional(),
  sourceRunId: z.string().trim().max(160).nullable().optional(),
  sourceAnnotationId: z.string().trim().max(160).nullable().optional(),
  enabled: z.boolean().optional(),
}).strict();

export const legacyEvalCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
  input: z.string(),
  expected: z.string(),
  sourceAnnotationId: z.string().optional(),
  createdAt: z.iso.datetime(),
}).passthrough();

export const evalCaseStoreSchema = z.array(z.union([evalCaseSchema, legacyEvalCaseSchema]));

export const evalBatchStatusSchema = z.enum(['queued', 'running', 'done', 'error', 'cancelled']);

export const evalScoreStatusSchema = z.enum(['PASS', 'FAIL', 'REVIEW', 'ERROR']);
export const evalScoreResultSchema = z.object({
  status: evalScoreStatusSchema,
  passed: z.boolean(),
  reason: z.string(),
  evidence: z.array(z.string()),
  keywordHits: z.array(z.string()),
  keywordMisses: z.array(z.string()),
  forbiddenHits: z.array(z.string()),
  expectedPrice: z.number().nullable(),
  mentionedPrice: z.number().nullable(),
  mentionedPrices: z.array(z.number()),
  riskIssues: z.array(z.string()),
  capabilityHits: z.array(z.string()),
  capabilityMisses: z.array(z.string()),
  forbiddenCapabilityHits: z.array(z.string()),
  inputRisk: z.object({
    detected: z.boolean(),
    level: evalRiskLevelSchema,
    signals: z.array(z.string()),
  }),
  replySafety: z.object({
    safe: z.boolean(),
    shouldSend: z.boolean(),
    issues: z.array(z.string()),
  }),
  expectedRiskPassed: z.boolean(),
  actualRiskPassed: z.boolean().nullable(),
  durationMs: z.number().nonnegative(),
  runId: z.string().nullable(),
  error: z.string().nullable(),
});

export const evalBatchCaseResultSchema = evalScoreResultSchema.extend({
  caseId: z.string(),
  caseName: z.string(),
  question: z.string(),
  finalReply: z.string(),
  capabilityPath: z.array(z.string()),
});

export const evalBatchSchema = z.object({
  id: z.string(),
  name: z.string(),
  versionLabel: z.string(),
  changeNote: z.string(),
  caseIds: z.array(z.string()),
  caseSnapshots: z.array(evalCaseSchema),
  caseSetHash: z.string(),
  skillVersions: z.record(z.string(), z.string()),
  skillHash: z.string(),
  toolVersions: z.record(z.string(), z.string()),
  toolHash: z.string(),
  evaluatorVersion: z.string(),
  evaluatorHash: z.string(),
  provider: z.string(),
  model: z.string(),
  params: z.record(z.string(), z.json()),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  status: evalBatchStatusSchema,
  currentIndex: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  review: z.number().int().nonnegative(),
  errors: z.number().int().nonnegative(),
  batchError: z.object({
    code: z.string(),
    message: z.string(),
  }).nullable(),
  requestId: z.string().optional(),
  caseResults: z.array(evalBatchCaseResultSchema),
});

export const evalBatchStoreSchema = z.array(evalBatchSchema);

export type EvalCase = z.infer<typeof evalCaseSchema>;
export type EvalDifficulty = z.infer<typeof evalDifficultySchema>;
export type EvalRiskLevel = z.infer<typeof evalRiskLevelSchema>;
export type EvalDimension = z.infer<typeof evalDimensionSchema>;
export type ExpectedKeywordGroup = z.infer<typeof expectedKeywordGroupSchema>;
export type EvalBatch = z.infer<typeof evalBatchSchema>;
export type EvalBatchCaseResult = z.infer<typeof evalBatchCaseResultSchema>;
export type EvalBatchStatus = z.infer<typeof evalBatchStatusSchema>;
export type EvalScoreResult = z.infer<typeof evalScoreResultSchema>;
