import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { executeAgent } from '../agent/executor';
import { getEffectiveLlmSelection } from '../llm/config';
import { createLlmProvider } from '../llm/provider';
import { getEnabledSkills } from '../skill-registry';
import { getEnabledTools } from '../tool-registry';
import { updateJson } from '../store';
import { createEvalErrorResult, scoreEvalCase } from './scorer';
import { getEvalBatch, listEvalBatches, listEvalCases } from './store';
import {
  evalBatchSchema,
  evalBatchStoreSchema,
  type EvalBatch,
  type EvalBatchCaseResult,
  type EvalCase,
} from './types';

export const EVALUATOR_VERSION = 'rule-eval-v1';
const evaluatorContract = {
  version: EVALUATOR_VERSION,
  checks: ['keywords', 'forbiddenWords', 'price', 'capabilities', 'inputRisk', 'replySafety', 'expectedRisk'],
};
const EVALUATOR_HASH = sha256(evaluatorContract);

type BatchJobsGlobal = typeof globalThis & {
  snackopsEvalBatchJobs?: Map<string, Promise<void>>;
  snackopsEvalBatchCreateLock?: Promise<void>;
};
const globalJobs = globalThis as BatchJobsGlobal;
const batchJobs = globalJobs.snackopsEvalBatchJobs ??= new Map<string, Promise<void>>();

export class EvalBatchInputError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 400,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'EvalBatchInputError';
  }
}

function sha256(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function summarize(results: EvalBatchCaseResult[]) {
  return {
    passed: results.filter(result => result.status === 'PASS').length,
    failed: results.filter(result => result.status === 'FAIL').length,
    review: results.filter(result => result.status === 'REVIEW').length,
    errors: results.filter(result => result.status === 'ERROR').length,
  };
}

async function withCreateLock<T>(operation: () => Promise<T>): Promise<T> {
  const previous = globalJobs.snackopsEvalBatchCreateLock ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>(resolve => {
    release = resolve;
  });
  globalJobs.snackopsEvalBatchCreateLock = current;
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (globalJobs.snackopsEvalBatchCreateLock === current) globalJobs.snackopsEvalBatchCreateLock = undefined;
  }
}

async function selectCases(input: Record<string, unknown>) {
  const allCases = await listEvalCases();
  const hasCaseIds = Object.prototype.hasOwnProperty.call(input, 'caseIds') && input.caseIds !== undefined;
  if (!hasCaseIds) {
    const enabledCases = allCases.filter(item => item.enabled);
    if (enabledCases.length === 0) {
      throw new EvalBatchInputError('当前没有启用的 EvalCase', 'NO_ENABLED_CASES');
    }
    return { cases: enabledCases, mode: 'all-enabled' as const };
  }
  if (!Array.isArray(input.caseIds) || input.caseIds.some(item => typeof item !== 'string')) {
    throw new EvalBatchInputError('caseIds 必须是字符串数组', 'INVALID_CASE_IDS');
  }
  if (input.caseIds.length === 0) {
    throw new EvalBatchInputError('caseIds 不能为空数组', 'EMPTY_CASE_IDS');
  }
  const normalizedIds = input.caseIds.map(item => item.trim());
  if (normalizedIds.some(id => !id)) {
    throw new EvalBatchInputError('caseIds 不能包含空字符串', 'INVALID_CASE_IDS');
  }
  const caseIds = [...new Set(normalizedIds)];
  const byId = new Map(allCases.map(item => [item.id, item] as const));
  const invalidCaseIds = caseIds.filter(id => !byId.has(id));
  if (invalidCaseIds.length > 0) {
    throw new EvalBatchInputError(
      `包含无效 caseIds：${invalidCaseIds.join('、')}`,
      'INVALID_CASE_IDS',
      400,
      { invalidCaseIds },
    );
  }
  return {
    cases: caseIds.map(id => byId.get(id)!).filter((item): item is EvalCase => Boolean(item)),
    mode: 'explicit' as const,
  };
}

async function createBatch(input: Record<string, unknown>): Promise<{ batch: EvalBatch; reused: boolean }> {
  const requestId = typeof input.requestId === 'string' && input.requestId.trim()
    ? input.requestId.trim().slice(0, 160)
    : undefined;
  if (requestId) {
    const existing = (await listEvalBatches()).find(batch => batch.requestId === requestId);
    if (existing) return { batch: existing, reused: true };
  }

  const selection = await selectCases(input);
  const [providerSelection, skills, tools] = await Promise.all([
    getEffectiveLlmSelection(),
    getEnabledSkills(),
    getEnabledTools(),
  ]);
  const now = new Date().toISOString();
  const skillVersions = Object.fromEntries(skills.map(skill => [skill.id, skill.version]));
  const toolVersions = Object.fromEntries(tools.map(tool => [tool.id, tool.version]));
  const caseSnapshots = selection.cases.map(item => structuredClone(item));
  const name = typeof input.name === 'string' && input.name.trim()
    ? input.name.trim().slice(0, 160)
    : `Eval 批次 ${now.slice(0, 16).replace('T', ' ')}`;
  const versionLabel = typeof input.versionLabel === 'string' && input.versionLabel.trim()
    ? input.versionLabel.trim().slice(0, 80)
    : `run-${now.replaceAll(':', '-')}`;
  const changeNote = typeof input.changeNote === 'string' ? input.changeNote.trim().slice(0, 1000) : '';
  const batch = evalBatchSchema.parse({
    id: `eval-batch-${randomUUID()}`,
    name,
    versionLabel,
    changeNote,
    caseIds: caseSnapshots.map(item => item.id),
    caseSnapshots,
    caseSetHash: sha256(caseSnapshots),
    skillVersions,
    skillHash: sha256(skills),
    toolVersions,
    toolHash: sha256(tools),
    evaluatorVersion: EVALUATOR_VERSION,
    evaluatorHash: EVALUATOR_HASH,
    provider: providerSelection.provider,
    model: providerSelection.model,
    params: {
      caseSelectionMode: selection.mode,
      judgeEnabled: false,
      evaluationMode: 'rule-based',
      requestedCaseCount: selection.cases.length,
      skillTimeoutMs: Number(process.env.SKILL_TIMEOUT_MS || 10_000),
    },
    createdAt: now,
    updatedAt: now,
    startedAt: null,
    finishedAt: null,
    status: 'queued',
    currentIndex: 0,
    total: selection.cases.length,
    passed: 0,
    failed: 0,
    review: 0,
    errors: 0,
    batchError: null,
    requestId,
    caseResults: [],
  });
  await updateJson('eval_batches.json', evalBatchStoreSchema, rows => [batch, ...rows]);
  return { batch, reused: false };
}

export async function createAndQueueEvalBatch(input: unknown) {
  const raw = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  return withCreateLock(async () => {
    const created = await createBatch(raw);
    if (!created.reused) queueEvalBatch(created.batch.id);
    return created.batch;
  });
}

async function updateBatch(id: string, update: (batch: EvalBatch) => EvalBatch) {
  const rows = await updateJson('eval_batches.json', evalBatchStoreSchema, currentRows => currentRows.map(row => {
    if (row.id !== id) return row;
    return evalBatchSchema.parse(update(row));
  }));
  const updated = rows.find(row => row.id === id);
  if (!updated) throw new Error('EvalBatch 不存在');
  return updated;
}

async function processBatch(id: string) {
  try {
    const running = await updateBatch(id, batch => ({
      ...batch,
      status: 'running',
      startedAt: batch.startedAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      batchError: null,
    }));
    const provider = createLlmProvider({ provider: running.provider, model: running.model });
    const [skills, tools] = await Promise.all([getEnabledSkills(), getEnabledTools()]);
    if (sha256(skills) !== running.skillHash) {
      throw new Error('Skill Prompt 或版本在批次创建后发生变化，无法继续可复现运行');
    }
    if (sha256(tools) !== running.toolHash) {
      throw new Error('Tool 配置在批次创建后发生变化，无法继续可复现运行');
    }

    for (let index = 0; index < running.caseSnapshots.length; index += 1) {
      const evalCase = running.caseSnapshots[index];
      let result: EvalBatchCaseResult;
      try {
        const run = await executeAgent({
          provider,
          skills,
          tools,
          question: evalCase.question,
          source: 'eval-batch',
          conversationId: `eval-batch-${running.id}-${evalCase.id}`,
        });
        const score = scoreEvalCase({ evalCase, run });
        result = {
          ...score,
          caseId: evalCase.id,
          caseName: evalCase.name,
          question: evalCase.question,
          finalReply: run.finalReply,
          capabilityPath: [
            ...(run.plan?.selectedSkills ?? []),
            ...(run.plan?.selectedTools ?? []),
          ],
        };
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Agent 批次执行失败';
        result = {
          ...createEvalErrorResult({ evalCase, message }),
          caseId: evalCase.id,
          caseName: evalCase.name,
          question: evalCase.question,
          finalReply: '',
          capabilityPath: [],
        };
      }
      await updateBatch(id, batch => {
        const caseResults = [...batch.caseResults, result];
        return {
          ...batch,
          caseResults,
          ...summarize(caseResults),
          currentIndex: index + 1,
          updatedAt: new Date().toISOString(),
        };
      });
    }

    await updateBatch(id, batch => ({
      ...batch,
      status: 'done',
      finishedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'EvalBatch 无法继续运行';
    await updateBatch(id, batch => {
      const completedIds = new Set(batch.caseResults.map(result => result.caseId));
      const remainingResults: EvalBatchCaseResult[] = batch.caseSnapshots
        .filter(evalCase => !completedIds.has(evalCase.id))
        .map(evalCase => ({
          ...createEvalErrorResult({ evalCase, message }),
          caseId: evalCase.id,
          caseName: evalCase.name,
          question: evalCase.question,
          finalReply: '',
          capabilityPath: [],
        }));
      const caseResults = [...batch.caseResults, ...remainingResults];
      return {
        ...batch,
        caseResults,
        ...summarize(caseResults),
        currentIndex: caseResults.length,
        status: 'error',
        finishedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        batchError: { code: 'BATCH_EXECUTION_FAILED', message },
      };
    }).catch(() => undefined);
  }
}

export function queueEvalBatch(id: string) {
  if (batchJobs.has(id)) return;
  const job = processBatch(id).finally(() => {
    batchJobs.delete(id);
  });
  batchJobs.set(id, job);
}

export function isEvalBatchActive(id: string) {
  return batchJobs.has(id);
}

export async function getEvalBatchForPolling(id: string) {
  const batch = await getEvalBatch(id);
  if (!batch) return null;
  if ((batch.status === 'running' || batch.status === 'queued') && !isEvalBatchActive(id)) {
    const ageMs = Date.now() - new Date(batch.updatedAt).getTime();
    if (ageMs > 2 * 60 * 1000) {
      const message = '批次运行进程已中断，请重新创建批次';
      return updateBatch(id, current => {
        const completedIds = new Set(current.caseResults.map(result => result.caseId));
        const remainingResults: EvalBatchCaseResult[] = current.caseSnapshots
          .filter(evalCase => !completedIds.has(evalCase.id))
          .map(evalCase => ({
            ...createEvalErrorResult({ evalCase, message }),
            caseId: evalCase.id,
            caseName: evalCase.name,
            question: evalCase.question,
            finalReply: '',
            capabilityPath: [],
          }));
        const caseResults = [...current.caseResults, ...remainingResults];
        return {
          ...current,
          caseResults,
          ...summarize(caseResults),
          currentIndex: caseResults.length,
          status: 'error',
          finishedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          batchError: {
            code: 'BATCH_PROCESS_INTERRUPTED',
            message,
          },
        };
      });
    }
  }
  return batch;
}
