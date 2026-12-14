import 'server-only';
import { listRuns } from '../agent/run-store';
import { getOpsCollections } from './store';

export type RiskDistribution = {
  low: number;
  medium: number;
  high: number;
  unknown: number;
};

export async function getOpsOverview() {
  const [runPage, collections] = await Promise.all([
    listRuns(1, 1000),
    getOpsCollections(),
  ]);
  const runs = runPage.data;
  const completed = runs.filter(run => run.status === 'completed').length;
  const handoffRuns = runs.filter(run => run.status === 'handoff').length;
  const durationTotal = runs.reduce((sum, run) => sum + run.durationMs, 0);
  const failedSteps = runs.flatMap(run => run.steps).filter(step => step.status === 'error');
  const riskDistribution: RiskDistribution = {
    low: runs.filter(run => run.plan?.riskAssessment.level === 'low').length,
    medium: runs.filter(run => run.plan?.riskAssessment.level === 'medium').length,
    high: runs.filter(run => run.plan?.riskAssessment.level === 'high').length,
    unknown: runs.filter(run => !run.plan?.riskAssessment.level).length,
  };
  const lowRatings = collections.ratings.filter(rating => rating.score <= 3);
  const pendingAnnotations = collections.annotations.filter(annotation => annotation.status === 'pending');
  const improvementByDirection = {
    Planner: collections.improvements.filter(item => item.direction === 'Planner').length,
    Skill: collections.improvements.filter(item => item.direction === 'Skill').length,
    Tool: collections.improvements.filter(item => item.direction === 'Tool').length,
    Eval: collections.improvements.filter(item => item.direction === 'Eval').length,
  };

  return {
    metrics: {
      totalRuns: runPage.total,
      successRate: runs.length ? Math.round((completed / runs.length) * 1000) / 10 : 0,
      averageDurationMs: runs.length ? Math.round(durationTotal / runs.length) : 0,
      failedStepCount: failedSteps.length,
      handoffRate: runs.length ? Math.round((handoffRuns / runs.length) * 1000) / 10 : 0,
    },
    riskDistribution,
    recentRuns: runs.slice(0, 8),
    failedSteps: failedSteps.slice(0, 8).map(step => ({
      stepId: step.stepId,
      capabilityId: step.capabilityId,
      type: step.type,
      error: step.error,
    })),
    feedback: {
      ratingCount: collections.ratings.length,
      lowRatingCount: lowRatings.length,
      annotationCount: collections.annotations.length,
      pendingAnnotationCount: pendingAnnotations.length,
      improvementCount: collections.improvements.length,
      improvementByDirection,
      evalCaseCount: collections.evalCases.length,
      abTestCount: collections.abTests.length,
    },
    clusteringMode: 'rule-based' as const,
  };
}
