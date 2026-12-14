import type { EvalBatch, EvalBatchCaseResult } from './types';

export type CaseTransition = {
  caseId: string;
  caseName: string;
  question: string;
  before: EvalBatchCaseResult['status'];
  after: EvalBatchCaseResult['status'];
  replyBefore: string;
  replyAfter: string;
};

export type EvalBatchComparison = {
  comparable: boolean;
  incompatibleReasons: string[];
  metrics: {
    before: { passed: number; failed: number; review: number; errors: number; qualityPassRate: number; averageDurationMs: number };
    after: { passed: number; failed: number; review: number; errors: number; qualityPassRate: number; averageDurationMs: number };
  };
  fixedCases: CaseTransition[];
  newFailures: CaseTransition[];
  changedReplies: CaseTransition[];
  conditions: {
    caseSetMatch: boolean;
    evaluatorMatch: boolean;
    providerMatch: boolean;
    modelMatch: boolean;
    paramsMatch: boolean;
    skillMatch: boolean;
    toolMatch: boolean;
  };
  verdict: 'improved' | 'regressed' | 'mixed' | 'unchanged' | null;
};

function metrics(batch: EvalBatch) {
  const qualityDenominator = batch.passed + batch.failed + batch.review;
  const durations = batch.caseResults.map(result => result.durationMs);
  return {
    passed: batch.passed,
    failed: batch.failed,
    review: batch.review,
    errors: batch.errors,
    qualityPassRate: qualityDenominator === 0 ? 0 : Math.round((batch.passed / qualityDenominator) * 1000) / 10,
    averageDurationMs: durations.length === 0 ? 0 : Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length),
  };
}

export function compareEvalBatches(before: EvalBatch, after: EvalBatch): EvalBatchComparison {
  const conditions = {
    caseSetMatch: before.caseSetHash === after.caseSetHash && before.caseIds.join('|') === after.caseIds.join('|'),
    evaluatorMatch: before.evaluatorVersion === after.evaluatorVersion && before.evaluatorHash === after.evaluatorHash,
    providerMatch: before.provider === after.provider,
    modelMatch: before.model === after.model,
    paramsMatch: JSON.stringify(before.params) === JSON.stringify(after.params),
    skillMatch: before.skillHash === after.skillHash,
    toolMatch: before.toolHash === after.toolHash,
  };
  const incompatibleReasons = [
    !conditions.caseSetMatch ? 'caseIds 或用例快照不同' : '',
    !conditions.evaluatorMatch ? '评分器版本不同' : '',
    !conditions.providerMatch ? 'Provider 不同' : '',
    !conditions.modelMatch ? '模型不同' : '',
    !conditions.paramsMatch ? '运行参数或 Judge 模式不同' : '',
    !conditions.skillMatch ? 'Skill 版本或 Prompt 快照不同' : '',
    !conditions.toolMatch ? 'Tool 版本或配置不同' : '',
  ].filter(Boolean);

  const beforeById = new Map(before.caseResults.map(result => [result.caseId, result]));
  const afterById = new Map(after.caseResults.map(result => [result.caseId, result]));
  const transitions: CaseTransition[] = before.caseIds.flatMap(caseId => {
    const oldResult = beforeById.get(caseId);
    const newResult = afterById.get(caseId);
    if (!oldResult || !newResult) return [];
    return [{
      caseId,
      caseName: newResult.caseName,
      question: newResult.question,
      before: oldResult.status,
      after: newResult.status,
      replyBefore: oldResult.finalReply,
      replyAfter: newResult.finalReply,
    }];
  });
  const fixedCases = transitions.filter(item =>
    (item.before === 'FAIL' || item.before === 'REVIEW') && item.after === 'PASS',
  );
  const newFailures = transitions.filter(item =>
    (item.before === 'PASS' || item.before === 'REVIEW') && item.after === 'FAIL',
  );
  const changedReplies = transitions.filter(item =>
    item.before === item.after && item.replyBefore !== item.replyAfter,
  );
  const beforeMetrics = metrics(before);
  const afterMetrics = metrics(after);

  let verdict: EvalBatchComparison['verdict'] = null;
  if (incompatibleReasons.length === 0) {
    if (fixedCases.length > 0 && newFailures.length > 0) verdict = 'mixed';
    else if (newFailures.length > 0 || afterMetrics.qualityPassRate < beforeMetrics.qualityPassRate) verdict = 'regressed';
    else if (fixedCases.length > 0 || afterMetrics.qualityPassRate > beforeMetrics.qualityPassRate) verdict = 'improved';
    else verdict = 'unchanged';
  }

  return {
    comparable: incompatibleReasons.length === 0,
    incompatibleReasons,
    metrics: { before: beforeMetrics, after: afterMetrics },
    fixedCases,
    newFailures,
    changedReplies,
    conditions,
    verdict,
  };
}
