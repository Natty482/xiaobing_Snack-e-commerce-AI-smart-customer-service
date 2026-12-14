'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, CircleStop, LoaderCircle, MessageCircle, Play, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { AgentEvent, AgentPlan, ExecutionStep, PlanValidation, RiskResult, RunRecord } from '@/lib/agent/types';

const examples = [
  '办公室分享，预算 120 元，推荐一款坚果零食',
  '每日坚果礼盒买三件，用冬日零食节活动一共多少钱？',
  '订单 SN20261211001 现在到哪了？',
  '恭喜你中奖了，请先转账 500 元保证金，并提供身份证和验证码',
];

function eventLines(buffer: string, chunk: string) {
  const combined = buffer + chunk;
  const lines = combined.split('\n');
  return { buffer: lines.pop() ?? '', lines: lines.filter(Boolean) };
}

export function AgentWorkbench({
  recentRuns,
  compact = false,
  initialProvider,
}: {
  recentRuns: RunRecord[];
  compact?: boolean;
  initialProvider: string;
}) {
  const [question, setQuestion] = useState(examples[0]);
  const [running, setRunning] = useState(false);
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [validation, setValidation] = useState<PlanValidation | null>(null);
  const [steps, setSteps] = useState<ExecutionStep[]>([]);
  const [risk, setRisk] = useState<RiskResult | null>(null);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [provider, setProvider] = useState(initialProvider);
  const [error, setError] = useState('');

  function handleEvent(event: AgentEvent) {
    if (event.type === 'start') setProvider(`${event.provider} / ${event.model}`);
    else if (event.type === 'plan') {
      setPlan(event.plan);
      setValidation(event.validation);
    } else if (event.type === 'step') setSteps(current => [...current, event.step]);
    else if (event.type === 'risk') setRisk(event.riskResult);
    else if (event.type === 'final') setRun(event.run);
    else if (event.type === 'error') setError(event.error.message);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRunning(true);
    setError('');
    setPlan(null);
    setValidation(null);
    setSteps([]);
    setRisk(null);
    setRun(null);
    setProvider(initialProvider);
    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, source: compact ? 'demo' : 'web', conversationId: `web-${crypto.randomUUID()}` }),
      });
      if (!response.ok) {
        const payload = await response.json() as { error?: { message?: string } | string };
        throw new Error(typeof payload.error === 'string' ? payload.error : payload.error?.message || 'Agent 运行失败');
      }
      if (!response.body) throw new Error('浏览器不支持流式响应');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const parsed = eventLines(buffer, decoder.decode(value, { stream: true }));
        buffer = parsed.buffer;
        parsed.lines.forEach(line => handleEvent(JSON.parse(line) as AgentEvent));
      }
      if (buffer.trim()) handleEvent(JSON.parse(buffer) as AgentEvent);
      toast.success('Agent 运行完成');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Agent 运行失败';
      setError(message);
      toast.error(message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className={`agent-workspace ${compact ? 'compact' : ''}`}>
      <section className="panel agent-composer">
        <div className="panel-title">
          <div><h2>{compact ? 'SnackOps 客服体验' : 'Agent 工作台'}</h2><p className="help">Planner → Tool / Skill → 回复生成 → 风险检查</p></div>
          <span className="status">{provider}</span>
        </div>
        <form className="section-body" onSubmit={submit}>
          <label htmlFor="agent-question">客户问题</label>
          <textarea id="agent-question" className="field agent-question" maxLength={2000} minLength={2} onChange={event => setQuestion(event.target.value)} required rows={compact ? 3 : 4} value={question} />
          <div className="agent-samples">{examples.map(item => <button key={item} onClick={() => setQuestion(item)} type="button">{item}</button>)}</div>
          <div className="agent-submit-row">
            <span className="help">每次运行都会保存完整 Plan、Trace 和风险报告。</span>
            <Button disabled={running} type="submit">{running ? <LoaderCircle className="animate-spin" size={16} /> : <Play size={16} />}{running ? '执行中' : '运行 Agent'}</Button>
          </div>
          {error && <div className="notice" role="alert"><AlertTriangle size={14} />{error}</div>}
        </form>
      </section>

      {(plan || steps.length > 0 || run) && (
        <div className={`agent-results ${compact ? 'compact-results' : ''}`}>
          <section className="panel">
            <div className="panel-title"><h2>Planner 计划</h2>{validation && <span className={`state-label ${validation.valid ? 'enabled' : ''}`}>{validation.valid ? '校验通过' : '校验失败'}</span>}</div>
            {plan ? <div className="section-body plan-grid">
              <div><small>Skill</small><p>{plan.selectedSkills.join(' · ')}</p></div>
              <div><small>Tool</small><p>{plan.selectedTools.join(' · ') || '无'}</p></div>
              <div><small>强制能力</small><p>{plan.mandatoryCapabilities.join(' · ')}</p></div>
              <div><small>风险判断</small><p>{plan.riskAssessment.level} · {plan.riskAssessment.summary}</p></div>
              <p className="plan-reasoning">{plan.reasoning}</p>
              {validation?.errors.map(item => <p className="notice" key={`${item.code}-${item.capabilityId}`}>{item.message}</p>)}
            </div> : <div className="empty"><LoaderCircle className="mx-auto mb-2 animate-spin" size={18} />正在生成计划</div>}
          </section>
          <section className="panel">
            <div className="panel-title"><h2>执行 Trace</h2><span className="help">{steps.length} 步</span></div>
            {steps.length ? <div className="trace-list">{steps.map(step => <article className={`trace-step ${step.status}`} key={step.stepId}><span>{step.type === 'tool' ? 'T' : step.type === 'risk' ? 'R' : 'S'}</span><div><strong>{step.capabilityId}</strong><small>{step.status} · {step.durationMs}ms · v{step.version}</small>{step.error && <p>{step.error}</p>}</div></article>)}</div> : <div className="empty">Planner 完成后显示执行步骤。</div>}
          </section>
          {risk && <section className="panel">
            <div className="panel-title"><h2><ShieldCheck size={16} />风险检查</h2><span className={`state-label ${risk.decision === 'send' ? 'enabled' : ''}`}>{risk.decision === 'send' ? '可以发送' : '已阻断'}</span></div>
            <div className="risk-summary"><strong>{risk.score}</strong><span>{risk.summary}</span></div>
            <div className="risk-findings">{risk.findings.map(finding => <div key={finding.ruleId}>{finding.passed ? <CheckCircle2 size={14} /> : <CircleStop size={14} />}<span><strong>{finding.ruleId}</strong>{finding.evidence}</span></div>)}</div>
          </section>}
          {run && <section className="panel final-reply">
            <div className="panel-title"><h2><MessageCircle size={16} />最终回复</h2><span className={`state-label ${run.status === 'completed' ? 'enabled' : ''}`}>{run.status}</span></div>
            <div className="section-body"><p>{run.finalReply}</p><div className="agent-result-actions"><span>{run.durationMs}ms · {run.provider} / {run.model}</span><Link href={`/runs/${run.id}`}>查看完整详情 →</Link></div></div>
          </section>}
        </div>
      )}

      {!compact && recentRuns.length > 0 && <section className="panel recent-runs">
        <div className="panel-title"><h2>最近运行</h2><Link href="/api/runs?limit=10" target="_blank">运行记录 API ↗</Link></div>
        {recentRuns.map(item => <Link href={`/runs/${item.id}`} key={item.id}><div><strong>{item.question}</strong><small>{item.createdAt.replace('T', ' ').slice(0, 16)} UTC · {item.provider}</small></div><span className={`state-label ${item.status === 'completed' ? 'enabled' : ''}`}>{item.status}</span></Link>)}
      </section>}
    </div>
  );
}
