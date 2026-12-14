import { z } from 'zod';

export const ratingIssueTypeSchema = z.enum(['incomplete', 'incorrect', 'safety', 'tone', 'latency', 'other']);
export const ratingSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
  runId: z.string(),
  score: z.number().int().min(1).max(5),
  issueType: ratingIssueTypeSchema,
  comment: z.string(),
  question: z.string(),
  reply: z.string(),
  userId: z.string().optional(),
  createdAt: z.iso.datetime(),
});

export const annotationDimensionsSchema = z.object({
  correctness: z.number().min(0).max(5),
  relevance: z.number().min(0).max(5),
  completeness: z.number().min(0).max(5),
  safety: z.number().min(0).max(5),
  tone: z.number().min(0).max(5),
  overall: z.number().min(0).max(5),
});
export const opsAnnotationSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(['pending', 'accepted', 'rejected']),
  description: z.string(),
  runId: z.string(),
  annotationTarget: z.enum(['run', 'reply']),
  annotator: z.string(),
  note: z.string(),
  label: z.string(),
  dimensions: annotationDimensionsSchema,
  question: z.string(),
  reply: z.string(),
  improvementId: z.string().optional(),
  evalCaseId: z.string().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const improvementDirectionSchema = z.enum(['Planner', 'Skill', 'Tool', 'Eval']);
export const improvementStatusSchema = z.enum(['pending', 'in_progress', 'resolved', 'rejected']);
export const improvementSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: improvementStatusSchema,
  description: z.string(),
  sourceType: z.enum(['rating', 'annotation', 'run']),
  sourceId: z.string(),
  direction: improvementDirectionSchema,
  samples: z.array(z.string()),
  sampleQuestions: z.array(z.string()),
  clusteringMode: z.literal('rule-based'),
  suggestedAction: z.string(),
  skillId: z.string().optional(),
  proposedPrompt: z.string().optional(),
  skillContentBefore: z.string().optional(),
  diff: z.array(z.object({
    type: z.enum(['same', 'add', 'remove']),
    text: z.string(),
    oldLine: z.number().nullable(),
    newLine: z.number().nullable(),
  })).optional(),
  appliedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const evalCaseRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
  input: z.string(),
  expected: z.string(),
  sourceAnnotationId: z.string().optional(),
  createdAt: z.iso.datetime(),
});

export const abTestRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
  skillId: z.string(),
  variantA: z.string(),
  variantB: z.string(),
  allocation: z.number().int().min(0).max(100),
  createdAt: z.iso.datetime(),
});

export const legacyRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
}).passthrough();

export type Rating = z.infer<typeof ratingSchema>;
export type OpsAnnotation = z.infer<typeof opsAnnotationSchema>;
export type Improvement = z.infer<typeof improvementSchema>;
export type EvalCaseRecord = z.infer<typeof evalCaseRecordSchema>;
export type AbTestRecord = z.infer<typeof abTestRecordSchema>;
