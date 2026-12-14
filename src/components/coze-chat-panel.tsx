'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  Box,
  Brain,
  CheckCircle2,
  ChevronRight,
  History,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
} from 'lucide-react';
import { toast } from 'sonner';
import type { AgentEvent, AgentPlan, ExecutionStep, PlanValidation, RiskResult, RunRecord } from '@/lib/agent/types';

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  run: RunRecord | null;
};

const prompts = [
  '帮我查一下订单 SN20261211001 到哪了？',
  '推荐几款 40 元以内适合追剧的零食',
  '记住我喜欢咸香，不吃辣',
];
const shortcuts = [
  { label: '查订单', prompt: prompts[0], icon: Box },
  { label: '挑零食', prompt: prompts[1], icon: ShoppingBag },
  { label: '记偏好', prompt: prompts[2], icon: Brain },
];

function eventLines(buffer: string, chunk: string) {
  const combined = buffer + chunk;
  const lines = combined.split('\n');
  return { buffer: lines.pop() ?? '', lines: lines.filter(Boolean) };
}

function formatTime(value: string) {
  if (!value) return '';
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

function statusLabel(status: RunRecord['status']) {
  if (status === 'completed') return '已回答';
  if (status === 'handoff') return '已转人工';
  if (status === 'error') return '执行失败';
  return '运行中';
}

export function SnackChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [validation, setValidation] = useState<PlanValidation | null>(null);
  const [steps, setSteps] = useState<ExecutionStep[]>([]);
  const [risk, setRisk] = useState<RiskResult | null>(null);
  const chatScroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const conversationId = useRef<string | null>(null);

  useEffect(() => {
    chatScroll.current?.scrollTo({ top: chatScroll.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy, steps.length]);

  function handleEvent(event: AgentEvent) {
    if (event.type === 'plan') {
      setPlan(event.plan);
      setValidation(event.validation);
    } else if (event.type === 'step') setSteps(current => [...current, event.step]);
    else if (event.type === 'risk') setRisk(event.riskResult);
    else if (event.type === 'error') setError(event.error.message);
  }

  function resetConversation() {
    conversationId.current = null;
    setMessages([]);
    setDraft('');
    setPlan(null);
    setValidation(null);
    setSteps([]);
    setRisk(null);
    setError('');
    input.current?.focus();
  }

  function choosePrompt(value: string) {
    setDraft(value);
    input.current?.focus();
  }

  async function send(raw: string) {
    const question = raw.trim();
    if (!question || busy) return;
    const history = messages.slice(-10).map(message => ({ role: message.role, content: message.content }));
    setMessages(current => [...current, {
      id: crypto.randomUUID(),
      role: 'user',
      content: question,
      createdAt: new Date().toISOString(),
      run: null,
    }]);
    setDraft('');
    setBusy(true);
    setError('');
    setPlan(null);
    setValidation(null);
    setSteps([]);
    setRisk(null);
    conversationId.current ??= `snack-v3-${crypto.randomUUID()}`;

    let finalRun: RunRecord | null = null;
    let streamError = '';
    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question,
          source: 'snack-v3-client',
          conversationId: conversationId.current,
          conversationHistory: history,
        }),
      });
      if (!response.ok) {
        const payload = await response.json() as { error?: { message?: string } | string };
        throw new Error(typeof payload.error === 'string' ? payload.error : payload.error?.message || 'Agent 运行失败');
      }
      if (!response.body) throw new Error('浏览器不支持 Agent 事件流');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const parsed = eventLines(buffer, decoder.decode(value, { stream: true }));
        buffer = parsed.buffer;
        for (const line of parsed.lines) {
          const event = JSON.parse(line) as AgentEvent;
          handleEvent(event);
          if (event.type === 'final') finalRun = event.run;
          if (event.type === 'error') streamError = event.error.message;
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        const event = JSON.parse(buffer) as AgentEvent;
        handleEvent(event);
        if (event.type === 'final') finalRun = event.run;
        if (event.type === 'error') streamError = event.error.message;
      }
      if (!finalRun) throw new Error(streamError || 'Agent 未返回最终结果');
      const completedRun: RunRecord = finalRun;
      setMessages(current => [...current, {
        id: `assistant-${completedRun.id}`,
        role: 'assistant',
        content: completedRun.finalReply,
        createdAt: completedRun.createdAt,
        run: completedRun,
      }]);
      toast.success('小饼已完成本次回复');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Agent 运行失败';
      setError(message);
      setMessages(current => [...current, {
        id: `error-${crypto.randomUUID()}`,
        role: 'assistant',
        content: `本次没有完成：${message}。请重试，或转人工继续处理。`,
        createdAt: new Date().toISOString(),
        run: null,
      }]);
      toast.error(message);
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  }

  return (
    <div className="snack-v3-page">
      <main className="snack-v3-main">
        <section className="snack-v3-card snack-v3-chat">
          <header className="snack-v3-header">
            <Image alt="小饼" width={44} height={44} src="/cookie.svg" />
            <div>
              <h2>小饼同学</h2>
              <small><i />SnackOps Agent · 实时执行</small>
            </div>
            <span className="snack-v3-mode">Planner · Skill · Tool · Risk</span>
            <button className="snack-v3-reset" disabled={busy} onClick={resetConversation} type="button">
              <RotateCcw size={16} />
              新对话
            </button>
          </header>

          <div className="snack-v3-scroll" ref={chatScroll} aria-live="polite">
            {!messages.length ? (
              <div className="snack-v3-welcome">
                <div className="snack-v3-hero">
                  <h1>嗨，我是<span>小饼</span>！</h1>
                  <p>你的零食小助手，今天想聊点什么？</p>
                </div>
                <h3>你可以这样问我</h3>
                {prompts.map((prompt, index) => {
                  const Icon = shortcuts[index].icon;
                  return (
                    <button className="snack-v3-example" key={prompt} onClick={() => void send(prompt)} type="button">
                      <b className={`snack-v3-prompt-icon t${index}`}><Icon size={20} /></b>
                      {prompt}
                      <ChevronRight size={16} />
                    </button>
                  );
                })}
              </div>
            ) : (
              messages.map(message => (
                <article className={`snack-v3-row ${message.role === 'user' ? 'mine' : ''}`} key={message.id}>
                  {message.role === 'assistant' && <Image alt="小饼" width={36} height={36} src="/cookie.svg" />}
                  <div className="snack-v3-message-body">
                    <div className="snack-v3-bubble">{message.content}</div>
                    <div className="snack-v3-meta">
                      {formatTime(message.createdAt)}
                      {message.run && <span className={`snack-v3-status ${message.run.status}`}>{statusLabel(message.run.status)}</span>}
                    </div>
                    {message.run && (
                      <details className="snack-v3-trace">
                        <summary>
                          <History size={15} />
                          <span>执行详情</span>
                          <small>{message.run.steps.length} 步 · {message.run.riskResult?.summary || '无风险报告'}</small>
                        </summary>
                        <div className="snack-v3-trace-body">
                          <div>
                            <strong>Planner</strong>
                            <p>Skill：{message.run.plan?.selectedSkills.join(' · ') || '无'}</p>
                            <p>Tool：{message.run.plan?.selectedTools.join(' · ') || '无'}</p>
                          </div>
                          {message.run.steps.map((step, index) => (
                            <div className={`snack-v3-step ${step.status}`} key={step.stepId}>
                              <span>{String(index + 1).padStart(2, '0')}</span>
                              <strong>{step.capabilityId}</strong>
                              <small>{step.status} · {step.durationMs}ms</small>
                            </div>
                          ))}
                          {message.run.riskResult && (
                            <p className={`snack-v3-risk ${message.run.riskResult.decision}`}>
                              {message.run.riskResult.decision === 'send' ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
                              {message.run.riskResult.summary}
                            </p>
                          )}
                          <Link href={`/runs/${message.run.id}`}>打开完整 Run 详情</Link>
                        </div>
                      </details>
                    )}
                  </div>
                </article>
              ))
            )}

            {busy && (
              <article className="snack-v3-row">
                <Image alt="小饼" width={36} height={36} src="/cookie.svg" />
                <div className="snack-v3-message-body">
                  <div className="snack-v3-bubble snack-v3-thinking">
                    <LoaderCircle className="animate-spin" size={16} />
                    {plan ? steps.length ? '正在生成并检查回复…' : '正在执行 Skill 与 Tool…' : '正在理解问题并规划能力…'}
                  </div>
                  {(plan || steps.length > 0 || risk) && (
                    <div className="snack-v3-live-trace">
                      {plan && <span>Plan {validation?.valid ? '校验通过' : '校验中'}</span>}
                      {steps.slice(-3).map(step => <span key={step.stepId}>{step.capabilityId} · {step.status}</span>)}
                      {risk && <span>{risk.decision === 'send' ? '风险检查通过' : '风险检查阻断'}</span>}
                    </div>
                  )}
                </div>
              </article>
            )}
          </div>

          <footer className="snack-v3-footer">
            <div className="snack-v3-chips">
              {shortcuts.map(({ label, prompt, icon: Icon }) => (
                <button key={label} disabled={busy} onClick={() => choosePrompt(prompt)} type="button">
                  <Icon size={15} />
                  {label}
                </button>
              ))}
            </div>
            <form
              onSubmit={event => {
                event.preventDefault();
                void send(draft);
              }}
            >
              <textarea
                aria-label="输入客服消息"
                disabled={busy}
                id="agent-question"
                maxLength={2000}
                onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="输入你的问题，按 Enter 发送…"
                ref={input}
                rows={1}
                value={draft}
              />
              <button aria-label="发送消息" disabled={busy || !draft.trim()} type="submit">
                {busy ? <LoaderCircle className="animate-spin" size={20} /> : <ArrowUp size={21} />}
              </button>
            </form>
            <p className="snack-v3-disclaimer"><ShieldCheck size={12} />回复来自 SnackOps 主链路，演示数据仅用于课堂展示。</p>
          </footer>
        </section>
      </main>
      {error && <div className="notice snack-v3-error" role="alert"><AlertTriangle size={14} />{error}</div>}
    </div>
  );
}
