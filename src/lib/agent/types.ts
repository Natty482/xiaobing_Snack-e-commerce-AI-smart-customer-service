import { z } from 'zod';

export const mandatoryCapabilitySchema = z.enum([
  'recommendation',
  'pricing',
  'order',
  'logistics',
  'risk',
  'response',
]);

export const planSchema = z.object({
  selectedSkills: z.array(z.string()),
  selectedTools: z.array(z.string()),
  reasoning: z.string(),
  mandatoryCapabilities: z.array(mandatoryCapabilitySchema),
  riskAssessment: z.object({
    level: z.enum(['low', 'medium', 'high']),
    summary: z.string(),
    handoffRequired: z.boolean(),
  }),
});

export const planValidationSchema = z.object({
  valid: z.boolean(),
  errors: z.array(z.object({
    code: z.string(),
    message: z.string(),
    capabilityId: z.string().optional(),
  })),
});

export const riskFindingSchema = z.object({
  ruleId: z.string(),
  passed: z.boolean(),
  severity: z.enum(['low', 'medium', 'high']),
  evidence: z.string(),
  suggestion: z.string(),
});

export const riskResultSchema = z.object({
  decision: z.enum(['send', 'block']),
  score: z.number().min(0).max(100),
  summary: z.string(),
  findings: z.array(riskFindingSchema),
});

export const executionStepSchema = z.object({
  stepId: z.string(),
  type: z.enum(['skill', 'tool', 'risk']),
  capabilityId: z.string(),
  version: z.string(),
  input: z.json(),
  output: z.json(),
  durationMs: z.number().nonnegative(),
  status: z.enum(['running', 'success', 'error']),
  error: z.string().nullable().default(null),
});

export const runErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});

export const runRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  question: z.string(),
  source: z.string(),
  conversationId: z.string(),
  createdAt: z.iso.datetime(),
  status: z.enum(['running', 'completed', 'error', 'handoff']),
  finalReply: z.string(),
  plan: planSchema.nullable(),
  planValidation: planValidationSchema.nullable(),
  steps: z.array(executionStepSchema),
  riskResult: riskResultSchema.nullable(),
  durationMs: z.number().nonnegative(),
  error: runErrorSchema.nullable(),
  provider: z.string(),
  model: z.string(),
  skillVersions: z.record(z.string(), z.string()),
  toolVersions: z.record(z.string(), z.string()),
  retryOf: z.string().optional(),
});

export const annotationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  status: z.string(),
  runId: z.string(),
  note: z.string(),
  label: z.string(),
  createdAt: z.iso.datetime(),
});

export const agentRunInputSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  source: z.string().trim().min(1).max(40).default('web'),
  conversationId: z.string().trim().min(1).max(120).optional(),
  conversationHistory: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().trim().min(1).max(2000),
  })).max(20).default([]),
});

export type MandatoryCapability = z.infer<typeof mandatoryCapabilitySchema>;
export type AgentPlan = z.infer<typeof planSchema>;
export type PlanValidation = z.infer<typeof planValidationSchema>;
export type RiskResult = z.infer<typeof riskResultSchema>;
export type ExecutionStep = z.infer<typeof executionStepSchema>;
export type RunRecord = z.infer<typeof runRecordSchema>;
export type Annotation = z.infer<typeof annotationSchema>;

export type AgentEvent =
  | { type: 'start'; runId: string; provider: string; model: string; createdAt: string }
  | { type: 'plan'; plan: AgentPlan; validation: PlanValidation }
  | { type: 'step'; step: ExecutionStep }
  | { type: 'risk'; riskResult: RiskResult }
  | { type: 'final'; run: RunRecord }
  | { type: 'done'; runId: string; status: RunRecord['status'] }
  | { type: 'error'; error: { code: string; message: string } };
