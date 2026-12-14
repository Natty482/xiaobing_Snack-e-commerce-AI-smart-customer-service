import 'server-only';
import { z } from 'zod';
import { annotationSchema, runRecordSchema, type Annotation, type RunRecord } from './types';
import { readJson, updateJson } from '../store';

const legacyRunSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
}).passthrough();
const legacyAnnotationSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
}).passthrough();
const storedRunsSchema = z.array(z.union([runRecordSchema, legacyRunSchema]));
const annotationsSchema = z.array(z.union([annotationSchema, legacyAnnotationSchema]));

function isAgentRun(value: z.infer<typeof storedRunsSchema>[number]): value is RunRecord {
  return runRecordSchema.safeParse(value).success;
}

export async function appendRun(record: RunRecord): Promise<RunRecord> {
  const parsed = runRecordSchema.parse(record);
  await updateJson('runs.json', storedRunsSchema, rows => [parsed, ...rows]);
  return parsed;
}

export async function listRuns(page = 1, limit = 20) {
  const rows = await readJson('runs.json', storedRunsSchema);
  const runs = rows.filter(isAgentRun);
  const start = (page - 1) * limit;
  return {
    data: runs.slice(start, start + limit),
    total: runs.length,
  };
}

export async function getRun(id: string): Promise<RunRecord | null> {
  const rows = await readJson('runs.json', storedRunsSchema);
  return rows.filter(isAgentRun).find(run => run.id === id) ?? null;
}

export async function updateRun(id: string, update: (record: RunRecord) => RunRecord): Promise<RunRecord | null> {
  let updated: RunRecord | null = null;
  await updateJson('runs.json', storedRunsSchema, rows => rows.map(row => {
    if (!isAgentRun(row) || row.id !== id) return row;
    updated = runRecordSchema.parse(update(row));
    return updated;
  }));
  return updated;
}

export async function addAnnotation(annotation: Annotation): Promise<Annotation> {
  const parsed = annotationSchema.parse(annotation);
  await updateJson('annotations.json', annotationsSchema, rows => [parsed, ...rows]);
  return parsed;
}

export async function listAnnotations(runId: string): Promise<Annotation[]> {
  return readJson('annotations.json', annotationsSchema).then(rows =>
    rows.filter((row): row is Annotation => annotationSchema.safeParse(row).success && row.runId === runId),
  );
}
