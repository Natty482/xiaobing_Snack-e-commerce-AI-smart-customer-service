import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CheckCircle2, CircleStop, ShieldCheck } from 'lucide-react';
import { RunActions } from '@/components/run-actions';
import { getRun, listAnnotations } from '@/lib/agent/run-store';

export const metadata: Metadata = { title: '运行详情 · SnackOps' };
export const dynamic = 'force-dynamic';

export default async function RunDetailPage({ params }: { params: Promise<{ runId: string }> }) {
  const id = (await params).runId;
  const [run, annotations] = await Promise.all([getRun(id), listAnnotations(id)]);
  if (!run) notFound();
  return (
    <div className="run-detail">
      <Link className="back-link" href="/"><ArrowLeft size={14} />返回 Agent 工作台</Link>
      <div className="page-title">
        <div><h1>运行详情</h1><p>{run.id}</p></div>
        <span className={`state-label ${run.status === 'completed' ? 'enabled' : ''}`}>{run.status}</span>
      </div>
      <div className="run-summary-grid">
        <div><small>客户问题</small><strong>{run.question}</strong></div>
        <div><small>Provider</small><strong>{run.provider} / {run.model}</strong></div>
        <div><small>耗时</small><strong>{run.durationMs}ms</strong></div>
        <div><small>步骤</small><strong>{run.steps.length}</strong></div>
      </div>
      <div className="run-detail-grid">
        <div>
          <section className="panel"><div className="panel-title"><h2>最终回复</h2><span className="help">{run.finalReply.length} 字</span></div><div className="section-body final-copy">{run.finalReply || '无最终回复'}</div></section>
          <section className="panel">
            {run.source === "snack-chat" ? <div className="panel-title"><h2>小饼工作流 · {run.name}</h2></div> : <> <div className="panel-title"><h2>Planner Plan</h2><span className={`state-label ${run.planValidation?.valid ? 'enabled' : ''}`}>{run.planValidation?.valid ? '通过' : '异常'}</span></div>
            <div className="section-body plan-grid">
              <div><small>Skill</small><p>{run.plan?.selectedSkills.join(' · ') || '无'}</p></div>
              <div><small>Tool</small><p>{run.plan?.selectedTools.join(' · ') || '无'}</p></div>
              <div><small>强制能力</small><p>{run.plan?.mandatoryCapabilities.join(' · ') || '无'}</p></div>
              <div><small>风险判断</small><p>{run.plan?.riskAssessment.summary || '无'}</p></div>
              <p className="plan-reasoning">{run.plan?.reasoning}</p>
            </div> </>}
          </section>
          <section className="panel">
            <div className="panel-title"><h2>完整 Trace</h2><span className="help">{run.steps.length} 个步骤</span></div>
            <div className="trace-detail">{run.steps.map((step, index) => <details key={step.stepId}>
              <summary><span>{String(index + 1).padStart(2, '0')}</span><strong>{step.capabilityId}</strong><small>{step.type} · {step.status} · {step.durationMs}ms</small></summary>
              <div><label>输入</label><pre className="code-block compact">{JSON.stringify(step.input, null, 2)}</pre></div>
              <div><label>输出</label><pre className="code-block compact">{JSON.stringify(step.output, null, 2)}</pre></div>
              {step.error && <div className="notice">{step.error}</div>}
            </details>)}</div>
          </section>
        </div>
        <aside>
          <section className="panel">
            <div className="panel-title"><h2><ShieldCheck size={16} />风险报告</h2><span className={`state-label ${run.riskResult?.decision === 'send' ? 'enabled' : ''}`}>{run.riskResult?.decision || '无'}</span></div>
            <div className="risk-summary"><strong>{run.riskResult?.score ?? 0}</strong><span>{run.riskResult?.summary || '无风险结果'}</span></div>
            <div className="risk-findings">{run.riskResult?.findings.map(finding => <div key={finding.ruleId}>{finding.passed ? <CheckCircle2 size={14} /> : <CircleStop size={14} />}<span><strong>{finding.ruleId}</strong>{finding.evidence}</span></div>)}</div>
          </section>
          <section className="panel"><div className="panel-title"><h2>标注</h2><span className="help">{annotations.length} 条</span></div>{annotations.length ? annotations.map(annotation => <div className="annotation-row" key={annotation.id}><strong>{annotation.label}</strong><p>{annotation.note}</p><small>{new Date(annotation.createdAt).toLocaleString('zh-CN')}</small></div>) : <div className="empty">暂无标注</div>}</section>
        </aside>
      </div>
      <RunActions runId={run.id} />
    </div>
  );
}
