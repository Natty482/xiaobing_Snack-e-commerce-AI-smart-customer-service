'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  Gauge,
  Handshake,
  ListChecks,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { RunRecord } from '@/lib/agent/types';

type OpsOverview = {
  metrics: {
    totalRuns: number;
    successRate: number;
    averageDurationMs: number;
    failedStepCount: number;
    handoffRate: number;
  };
  riskDistribution: {
    low: number;
    medium: number;
    high: number;
    unknown: number;
  };
  recentRuns: RunRecord[];
  failedSteps: Array<{
    stepId: string;
    capabilityId: string;
    type: string;
    error: string | null;
  }>;
  feedback: {
    ratingCount: number;
    lowRatingCount: number;
    annotationCount: number;
    pendingAnnotationCount: number;
    improvementCount: number;
    improvementByDirection: Record<'Planner' | 'Skill' | 'Tool' | 'Eval', number>;
    evalCaseCount: number;
    abTestCount: number;
  };
  clusteringMode: 'rule-based';
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function OpsMonitor({ revision }: { revision: number }) {
  const [data, setData] = useState<OpsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchOverview = useCallback(async () => {
    const response = await fetch('/api/ops', { cache: 'no-store' });
    const result = await response.json() as { data?: OpsOverview; error?: string };
    if (!response.ok || !result.data) throw new Error(result.error || '运营指标读取失败');
    return result.data;
  }, []);

  const refresh = () => {
    setLoading(true);
    void fetchOverview()
      .then(next => {
        setError('');
        setData(next);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : '运营指标读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchOverview()
      .then(next => {
        if (!active) return;
        setError('');
        setData(next);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : '运营指标读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchOverview, revision]);

  if (loading && !data) {
    return (
      <section className="ops-monitor-loading" aria-label="正在加载运行监控">
        <div className="ops-metric-grid">
          {Array.from({ length: 6 }, (_, index) => <div className="skeleton ops-metric-skeleton" key={index} />)}
        </div>
        <div className="skeleton ops-monitor-skeleton" />
      </section>
    );
  }

  if (error && !data) {
    return (
      <section className="panel ops-section-error" role="alert">
        <AlertTriangle size={20} />
        <div><strong>运行监控暂不可用</strong><p>{error}</p></div>
        <Button variant="outline" onClick={refresh}><RefreshCw size={15} />重试</Button>
      </section>
    );
  }

  if (!data) return null;

  const metricCards = [
    ['运行总数', data.metrics.totalRuns, '条真实 RunRecord', Gauge],
    ['成功率', `${data.metrics.successRate}%`, 'completed / 全部运行', CheckCircle2],
    ['平均耗时', `${data.metrics.averageDurationMs}ms`, '运行耗时均值', Clock3],
    ['失败步骤', data.metrics.failedStepCount, 'Trace 中 status=error', AlertTriangle],
    ['人工接管率', `${data.metrics.handoffRate}%`, 'handoff / 全部运行', Handshake],
    ['待审标注', data.feedback.pendingAnnotationCount, '状态为 pending', ListChecks],
  ] as const;
  const riskTotal = Object.values(data.riskDistribution).reduce((sum, value) => sum + value, 0);

  return (
    <section aria-labelledby="ops-monitor-title">
      <div className="ops-section-heading">
        <div>
          <span className="ops-eyebrow">运行监控</span>
          <h2 id="ops-monitor-title">从真实 Trace 找到需要处理的服务问题</h2>
        </div>
        <div className="ops-heading-actions">
          {error && <span className="ops-inline-error">刷新失败，当前显示上次成功数据</span>}
          <Button disabled={loading} onClick={refresh} variant="outline">
            <RefreshCw className={loading ? 'animate-spin' : ''} size={15} />刷新指标
          </Button>
        </div>
      </div>

      <div className="ops-metric-grid">
        {metricCards.map(([label, value, hint, Icon]) => (
          <article className="ops-metric" key={label}>
            <div><span>{label}</span><Icon size={17} /></div>
            <strong>{value}</strong>
            <small>{hint}</small>
          </article>
        ))}
      </div>

      <div className="ops-monitor-grid">
        <div className="panel ops-table-panel">
          <div className="panel-title">
            <div><h2>最近运行</h2><p className="help">直接打开 Run 详情查看计划、步骤与风险结论。</p></div>
            <span className="state-label">最近 {data.recentRuns.length} 条</span>
          </div>
          {data.recentRuns.length === 0 ? (
            <div className="empty">还没有运行记录。请先在 Agent 工作台发起问题。</div>
          ) : (
            <div className="ops-run-list">
              {data.recentRuns.map(run => (
                <Link href={`/runs/${run.id}`} key={run.id}>
                  <span className={`ops-run-state ${run.status}`}>
                    {run.status === 'completed' ? '已完成' : run.status === 'handoff' ? '人工接管' : run.status === 'error' ? '错误' : '运行中'}
                  </span>
                  <span className="ops-run-main"><strong>{run.question}</strong><small>{formatDate(run.createdAt)} · {run.provider} / {run.model}</small></span>
                  <span className="ops-run-meta"><b>{run.durationMs}ms</b><small>风险 {run.plan?.riskAssessment.level || '未判定'}</small></span>
                  <ArrowRight size={16} />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="ops-side-stack">
          <section className="panel ops-compact-panel">
            <div className="panel-title"><h2>风险等级分布</h2><ShieldAlert size={17} /></div>
            <div className="ops-distribution">
              {([
                ['high', '高风险', '#b74935'],
                ['medium', '中风险', '#c47a2f'],
                ['low', '低风险', '#43815a'],
                ['unknown', '未判定', '#8c949d'],
              ] as const).map(([key, label, color]) => {
                const count = data.riskDistribution[key];
                const percent = riskTotal ? Math.round((count / riskTotal) * 100) : 0;
                return (
                  <div key={key}>
                    <div><span>{label}</span><strong>{count}</strong><small>{percent}%</small></div>
                    <i><b style={{ width: `${percent}%`, background: color }} /></i>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="panel ops-compact-panel">
            <div className="panel-title"><h2>改进方向</h2><span className="ops-rule-badge">规则聚类</span></div>
            <div className="ops-direction-grid">
              {Object.entries(data.feedback.improvementByDirection).map(([direction, count]) => (
                <div key={direction}><strong>{count}</strong><span>{direction}</span></div>
              ))}
            </div>
            <div className="ops-feedback-summary">
              <span>{data.feedback.ratingCount} 条评分 · {data.feedback.lowRatingCount} 条低分</span>
              <span>{data.feedback.annotationCount} 条标注 · {data.feedback.evalCaseCount} 条评测用例</span>
              <a href="#improvements">查看改进建议</a>
            </div>
          </section>
        </div>
      </div>

      {data.failedSteps.length > 0 && (
        <section className="panel ops-failed-panel">
          <div className="panel-title"><h2>失败步骤</h2><span className="state-label">需要排查</span></div>
          <div className="ops-failed-list">
            {data.failedSteps.map(step => (
              <div key={step.stepId}><AlertTriangle size={15} /><span><strong>{step.capabilityId}</strong><small>{step.type} · {step.error || '未提供错误信息'}</small></span></div>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
