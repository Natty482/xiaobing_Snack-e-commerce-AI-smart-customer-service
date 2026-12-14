'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ChevronDown,
  CircleStop,
  Copy,
  FlaskConical,
  LoaderCircle,
  Play,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EvalBatchPanel } from '@/components/eval-batch-panel';
import type { AgentEvent, RunRecord } from '@/lib/agent/types';
import { createEvalErrorResult, scoreEvalCase } from '@/lib/eval/scorer';
import {
  evalDifficultySchema,
  evalDimensionSchema,
  evalRiskLevelSchema,
  expectedKeywordGroupSchema,
  type EvalBatch,
  type EvalCase,
  type EvalScoreResult,
} from '@/lib/eval/types';

type EvalRegistry = {
  cases: EvalCase[];
  batches: EvalBatch[];
  skills: Array<{ id: string; name: string; enabled: boolean; version: string; requiredTools: string[] }>;
  tools: Array<{ id: string; name: string; enabled: boolean; version: string; source: string }>;
};

type CaseForm = {
  name: string;
  question: string;
  scenario: string;
  category: string;
  difficulty: EvalCase['difficulty'];
  riskLevel: EvalCase['riskLevel'];
  expectedBehavior: string;
  expectedReply: string;
  expectedKeywordsText: string;
  forbiddenWordsText: string;
  expectedPriceText: string;
  expectRiskPassed: boolean;
  requiredCapabilitiesText: string;
  forbiddenCapabilitiesText: string;
  evalDimension: EvalCase['evalDimension'];
  llmJudgePrompt: string;
  tagsText: string;
  enabled: boolean;
};

const emptyForm: CaseForm = {
  name: '',
  question: '',
  scenario: '',
  category: '商品推荐',
  difficulty: 'medium',
  riskLevel: 'low',
  expectedBehavior: '',
  expectedReply: '',
  expectedKeywordsText: '[\n  { "operator": "AND", "keywords": ["关键词"] }\n]',
  forbiddenWordsText: '',
  expectedPriceText: '',
  expectRiskPassed: true,
  requiredCapabilitiesText: '',
  forbiddenCapabilitiesText: '',
  evalDimension: 'recommendation',
  llmJudgePrompt: '',
  tagsText: '',
  enabled: true,
};

function formFromCase(evalCase: EvalCase): CaseForm {
  return {
    name: evalCase.name,
    question: evalCase.question,
    scenario: evalCase.scenario,
    category: evalCase.category,
    difficulty: evalCase.difficulty,
    riskLevel: evalCase.riskLevel,
    expectedBehavior: evalCase.expectedBehavior,
    expectedReply: evalCase.expectedReply ?? '',
    expectedKeywordsText: JSON.stringify(evalCase.expectedKeywords, null, 2),
    forbiddenWordsText: evalCase.forbiddenWords.join('\n'),
    expectedPriceText: evalCase.expectedPrice === undefined ? '' : String(evalCase.expectedPrice),
    expectRiskPassed: evalCase.expectRiskPassed,
    requiredCapabilitiesText: evalCase.requiredCapabilities.join('\n'),
    forbiddenCapabilitiesText: evalCase.forbiddenCapabilities.join('\n'),
    evalDimension: evalCase.evalDimension,
    llmJudgePrompt: evalCase.llmJudgePrompt ?? '',
    tagsText: evalCase.tags.join('\n'),
    enabled: evalCase.enabled,
  };
}

function splitLines(value: string) {
  return value.split(/[\n,，]/).map(item => item.trim()).filter(Boolean);
}

function buildPayload(form: CaseForm, forPatch = false) {
  let keywords: unknown;
  try {
    keywords = JSON.parse(form.expectedKeywordsText || '[]');
  } catch {
    throw new Error('expectedKeywords 必须是合法 JSON');
  }
  const parsedKeywords = evalKeywordGroups(keywords);
  const price = form.expectedPriceText.trim() ? Number(form.expectedPriceText) : undefined;
  if (price !== undefined && (!Number.isFinite(price) || price < 0)) throw new Error('期望价格必须是非负数字');
  return {
    name: form.name.trim(),
    question: form.question.trim(),
    scenario: form.scenario.trim(),
    category: form.category.trim(),
    difficulty: form.difficulty,
    riskLevel: form.riskLevel,
    expectedBehavior: form.expectedBehavior.trim(),
    expectedReply: forPatch ? (form.expectedReply.trim() || null) : (form.expectedReply.trim() || undefined),
    expectedKeywords: parsedKeywords,
    forbiddenWords: splitLines(form.forbiddenWordsText),
    expectedPrice: forPatch ? (price ?? null) : price,
    expectRiskPassed: form.expectRiskPassed,
    requiredCapabilities: splitLines(form.requiredCapabilitiesText),
    forbiddenCapabilities: splitLines(form.forbiddenCapabilitiesText),
    evalDimension: form.evalDimension,
    llmJudgePrompt: forPatch ? (form.llmJudgePrompt.trim() || null) : (form.llmJudgePrompt.trim() || undefined),
    tags: splitLines(form.tagsText),
    enabled: form.enabled,
  };
}

function evalKeywordGroups(value: unknown) {
  if (!Array.isArray(value)) throw new Error('expectedKeywords 必须是数组');
  const groups = value.map((item, index) => {
    const parsed = expectedKeywordGroupSchema.safeParse(item);
    if (!parsed.success) {
      throw new Error(`expectedKeywords 第 ${index + 1} 组无效：${parsed.error.issues[0]?.message || '格式错误'}`);
    }
    return parsed.data;
  });
  return groups;
}

async function responseJson<T>(response: Response) {
  const result = await response.json() as { data?: T; error?: string };
  if (!response.ok || result.data === undefined) throw new Error(result.error || '请求失败');
  return result.data;
}

function eventLines(buffer: string, chunk: string) {
  const combined = buffer + chunk;
  const lines = combined.split('\n');
  return { buffer: lines.pop() ?? '', lines: lines.filter(Boolean) };
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function statusLabel(status: EvalScoreResult['status']) {
  if (status === 'PASS') return '通过';
  if (status === 'FAIL') return '失败';
  if (status === 'REVIEW') return '待人工复核';
  return '执行错误';
}

export function EvalManager() {
  const [registry, setRegistry] = useState<EvalRegistry | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<CaseForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [registryError, setRegistryError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterDifficulty, setFilterDifficulty] = useState('');
  const [filterRisk, setFilterRisk] = useState('');
  const [filterDimension, setFilterDimension] = useState('');
  const [enabledOnly, setEnabledOnly] = useState(false);
  const [recentRuns, setRecentRuns] = useState<RunRecord[]>([]);
  const [sourceRunId, setSourceRunId] = useState('');
  const [traceEvents, setTraceEvents] = useState<AgentEvent[]>([]);
  const [run, setRun] = useState<RunRecord | null>(null);
  const [score, setScore] = useState<EvalScoreResult | null>(null);
  const [evalError, setEvalError] = useState('');
  const [batchSelected, setBatchSelected] = useState<string[]>([]);
  const [currentBatch, setCurrentBatch] = useState<EvalBatch | null>(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchName, setBatchName] = useState('Eval 回归批次');
  const [batchVersionLabel, setBatchVersionLabel] = useState('baseline-v1');
  const [batchChangeNote, setBatchChangeNote] = useState('首次真实回归');
  const batchRequestActive = useRef(false);
  const hasSelection = useRef(false);

  const fetchRegistry = useCallback(async () => {
    const response = await fetch('/api/eval', { cache: 'no-store' });
    return responseJson<EvalRegistry>(response);
  }, []);

  const pollBatch = useCallback(async (batchId: string) => {
    if (batchRequestActive.current) return;
    batchRequestActive.current = true;
    setBatchRunning(true);
    setEvalError('');
    const deadline = Date.now() + 120_000;
    try {
      while (true) {
        const response = await fetch(`/api/eval/batch/${batchId}`, { cache: 'no-store' });
        const payload = await response.json() as {
          batch?: EvalBatch;
          error?: { code?: string; message?: string } | string;
        };
        if (!response.ok || !payload.batch) {
          const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
          throw new Error(message || `批次轮询失败（HTTP ${response.status}）`);
        }
        setCurrentBatch(payload.batch);
        if (['done', 'error', 'cancelled'].includes(payload.batch.status)) {
          if (payload.batch.status === 'done') {
            toast.success(`批次完成：${payload.batch.versionLabel}，${payload.batch.currentIndex}/${payload.batch.total}`);
          } else {
            const message = payload.batch.batchError?.message || `批次状态 ${payload.batch.status}`;
            setEvalError(message);
            toast.error(`批次未完成：${message}`);
          }
          break;
        }
        if (Date.now() >= deadline) {
          throw new Error('批次轮询超过 120 秒，已停止等待；刷新页面后仍可查看已保存进度');
        }
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      try {
        const refreshed = await fetchRegistry();
        setRegistry(refreshed);
        setBatchVersionLabel(`regression-v${refreshed.batches.length + 1}`);
      } catch {
        // The batch itself is already persisted; a registry refresh failure must not turn success into failure.
      }
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : '批次运行失败';
      setEvalError(message);
      toast.error(message);
    } finally {
      batchRequestActive.current = false;
      setBatchRunning(false);
    }
  }, [fetchRegistry]);

  const selectCase = (evalCase: EvalCase) => {
    hasSelection.current = true;
    setSelectedId(evalCase.id);
    setForm(formFromCase(evalCase));
    setFormError('');
    setScore(null);
    setRun(null);
    setTraceEvents([]);
    setEvalError('');
  };

  const applyRegistry = (data: EvalRegistry) => {
    setRegistry(data);
    if (!hasSelection.current && data.cases[0]) selectCase(data.cases[0]);
  };

  const refresh = () => {
    setLoading(true);
    void fetchRegistry()
      .then(data => {
        setRegistryError('');
        applyRegistry(data);
      })
      .catch((caught: unknown) => setRegistryError(caught instanceof Error ? caught.message : 'Eval 数据读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchRegistry()
      .then(data => {
        if (!active) return;
        setRegistryError('');
        setRegistry(data);
        const latestBatch = data.batches[0];
        setBatchSelected(current => {
          if (current.length > 0) return current.filter(id => data.cases.some(item => item.id === id));
          const priorCaseIds = latestBatch?.caseIds.filter(id => data.cases.some(item => item.id === id)) ?? [];
          return priorCaseIds.length > 0
            ? priorCaseIds
            : data.cases.filter(item => item.enabled).slice(0, 8).map(item => item.id);
        });
        if (latestBatch) {
          setBatchVersionLabel(current => current === 'baseline-v1' ? `regression-v${data.batches.length + 1}` : current);
          setCurrentBatch(latestBatch);
          if ((latestBatch.status === 'queued' || latestBatch.status === 'running') && !batchRequestActive.current) {
            void pollBatch(latestBatch.id);
          }
        }
        if (!hasSelection.current && data.cases[0]) {
          hasSelection.current = true;
          setSelectedId(data.cases[0].id);
          setForm(formFromCase(data.cases[0]));
        }
      })
      .catch((caught: unknown) => {
        if (active) setRegistryError(caught instanceof Error ? caught.message : 'Eval 数据读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchRegistry, pollBatch]);

  useEffect(() => {
    let active = true;
    void fetch('/api/runs?limit=20', { cache: 'no-store' })
      .then(async response => responseJson<RunRecord[]>(response))
      .then(data => {
        if (!active) return;
        setRecentRuns(data);
        setSourceRunId(current => current || data[0]?.id || '');
      })
      .catch(() => {
        if (active) setRecentRuns([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const update = <K extends keyof CaseForm>(key: K, value: CaseForm[K]) => {
    setForm(current => ({ ...current, [key]: value }));
  };

  const filteredCases = (registry?.cases ?? []).filter(item =>
    (!enabledOnly || item.enabled)
    && (!filterCategory || item.category === filterCategory)
    && (!filterDifficulty || item.difficulty === filterDifficulty)
    && (!filterRisk || item.riskLevel === filterRisk)
    && (!filterDimension || item.evalDimension === filterDimension),
  );

  async function saveCase() {
    setBusy('save');
    setFormError('');
    try {
      const payload = buildPayload(form, Boolean(selectedId));
      const response = await fetch(selectedId ? `/api/eval/cases/${selectedId}` : '/api/eval/cases', {
        method: selectedId ? 'PATCH' : 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const saved = await responseJson<EvalCase>(response);
      if (!saved.enabled) setBatchSelected(current => current.filter(item => item !== saved.id));
      setRegistry(current => current ? {
        ...current,
        cases: selectedId
          ? current.cases.map(item => item.id === saved.id ? saved : item)
          : [saved, ...current.cases],
      } : current);
      selectCase(saved);
      toast.success(selectedId ? 'EvalCase 已保存' : 'EvalCase 已创建');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'EvalCase 保存失败';
      setFormError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  function newCase() {
    hasSelection.current = true;
    setSelectedId('');
    setForm(emptyForm);
    setFormError('');
    setScore(null);
    setRun(null);
    setTraceEvents([]);
    setEvalError('');
  }

  async function toggleEnabled(evalCase: EvalCase) {
    setBusy(`toggle-${evalCase.id}`);
    try {
      const response = await fetch(`/api/eval/cases/${evalCase.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: !evalCase.enabled }),
      });
      const saved = await responseJson<EvalCase>(response);
      setRegistry(current => current ? {
        ...current,
        cases: current.cases.map(item => item.id === saved.id ? saved : item),
      } : current);
      if (!saved.enabled) setBatchSelected(current => current.filter(item => item !== saved.id));
      if (selectedId === saved.id) setForm(formFromCase(saved));
      toast.success(saved.enabled ? '用例已启用' : '用例已停用');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '启停失败');
    } finally {
      setBusy('');
    }
  }

  async function duplicateCase() {
    if (!selectedId) return;
    setBusy('duplicate');
    try {
      const response = await fetch(`/api/eval/cases/${selectedId}/duplicate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      const copy = await responseJson<EvalCase>(response);
      setRegistry(current => current ? { ...current, cases: [copy, ...current.cases] } : current);
      selectCase(copy);
      toast.success('已复制 EvalCase');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '复制失败');
    } finally {
      setBusy('');
    }
  }

  async function deleteCase() {
    if (!selectedId) return;
    if (!window.confirm('确认删除这条 EvalCase？已保存的 Run Trace 不会被删除。')) return;
    setBusy('delete');
    try {
      const response = await fetch(`/api/eval/cases/${selectedId}`, { method: 'DELETE' });
      await responseJson<{ id: string; deleted: boolean }>(response);
      setRegistry(current => current ? {
        ...current,
        cases: current.cases.filter(item => item.id !== selectedId),
      } : current);
      setBatchSelected(current => current.filter(item => item !== selectedId));
      const next = registry?.cases.find(item => item.id !== selectedId);
      if (next) selectCase(next);
      else newCase();
      toast.success('EvalCase 已删除');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '删除失败');
    } finally {
      setBusy('');
    }
  }

  async function addFromRun() {
    if (!sourceRunId) {
      toast.error('请选择运行记录');
      return;
    }
    setBusy('from-run');
    try {
      const response = await fetch('/api/eval/cases/from-run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: sourceRunId }),
      });
      const created = await responseJson<EvalCase>(response);
      setRegistry(current => current ? { ...current, cases: [created, ...current.cases] } : current);
      selectCase(created);
      toast.success('已从 Run 加入评测集');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '从 Run 创建失败');
    } finally {
      setBusy('');
    }
  }

  async function runCase() {
    const selected = registry?.cases.find(item => item.id === selectedId);
    if (!selected) {
      toast.error('请先保存并选择 EvalCase');
      return;
    }
    setBusy('run');
    setEvalError('');
    setTraceEvents([]);
    setRun(null);
    setScore(null);
    let finalRun: RunRecord | null = null;
    let streamError = '';
    try {
      const response = await fetch('/api/agent/run', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          question: selected.question,
          source: 'eval',
          conversationId: `eval-${selected.id}-${crypto.randomUUID()}`,
        }),
      });
      if (!response.ok) {
        const payload = await response.json() as { error?: { message?: string } | string };
        const message = typeof payload.error === 'string' ? payload.error : payload.error?.message || `Agent API 返回 HTTP ${response.status}`;
        throw new Error(message);
      }
      if (!response.body) throw new Error('浏览器不支持 Agent 事件流');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        const parsed = eventLines(buffer, decoder.decode(chunk.value, { stream: true }));
        buffer = parsed.buffer;
        for (const line of parsed.lines) {
          const event = JSON.parse(line) as AgentEvent;
          setTraceEvents(current => [...current, event]);
          if (event.type === 'final') finalRun = event.run;
          if (event.type === 'error') {
            streamError = event.error.message;
            setEvalError(event.error.message);
          }
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        const event = JSON.parse(buffer) as AgentEvent;
        setTraceEvents(current => [...current, event]);
        if (event.type === 'final') finalRun = event.run;
        if (event.type === 'error') {
          streamError = event.error.message;
          setEvalError(event.error.message);
        }
      }
      if (!finalRun) throw new Error(streamError || 'Agent 未返回最终 RunRecord');
      setRun(finalRun);
      let scored: EvalScoreResult;
      try {
        const scoreResponse = await fetch('/api/eval/score', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ caseId: selected.id, runId: finalRun.id }),
        });
        scored = await responseJson<EvalScoreResult>(scoreResponse);
      } catch (caught: unknown) {
        const message = caught instanceof Error ? caught.message : 'Eval 评分 API 读取失败';
        scored = scoreEvalCase({ evalCase: selected, run: finalRun });
        setEvalError(`评分 API 读取失败，已使用同一个纯评分函数处理本次已保存 Run：${message}`);
      }
      setScore(scored);
      toast.success(`Eval 完成：${statusLabel(scored.status)}`);
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Eval 执行失败';
      setEvalError(message);
      setScore(createEvalErrorResult({
        evalCase: selected,
        message,
        runId: finalRun?.id ?? null,
        durationMs: finalRun?.durationMs,
      }));
      toast.error(`Eval ERROR：${message}`);
    } finally {
      setBusy('');
    }
  }

  function toggleBatchCase(id: string) {
    setBatchSelected(current => {
      if (current.includes(id)) return current.filter(item => item !== id);
      return [...current, id];
    });
  }

  async function runBatch(mode: 'selected' | 'enabled') {
    if (batchRequestActive.current || batchRunning) return;
    if (mode === 'selected' && batchSelected.length === 0) {
      toast.error('请至少选择一条用例');
      return;
    }
    batchRequestActive.current = true;
    setBatchRunning(true);
    setEvalError('');
    try {
      const requestId = crypto.randomUUID();
      const body: Record<string, unknown> = {
        name: batchName,
        versionLabel: batchVersionLabel,
        changeNote: batchChangeNote,
        requestId,
      };
      if (mode === 'selected') body.caseIds = batchSelected;
      const response = await fetch('/api/eval/batch/run', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-idempotency-key': requestId,
        },
        body: JSON.stringify(body),
      });
      const payload = await response.json() as {
        batchId?: string;
        batch?: EvalBatch;
        error?: { code?: string; message?: string; invalidCaseIds?: string[] } | string;
      };
      if (!response.ok || !payload.batchId) {
        const message = typeof payload.error === 'string'
          ? payload.error
          : payload.error?.message || '批次创建失败';
        const invalid = typeof payload.error === 'object' ? payload.error?.invalidCaseIds : undefined;
        throw new Error(invalid?.length ? `${message}（${invalid.join('、')}）` : message);
      }
      if (payload.batch) setCurrentBatch(payload.batch);
      batchRequestActive.current = false;
      setBatchRunning(false);
      await pollBatch(payload.batchId);
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : '批次创建失败';
      setEvalError(message);
      toast.error(message);
      batchRequestActive.current = false;
      setBatchRunning(false);
    }
  }

  const selected = registry?.cases.find(item => item.id === selectedId);
  const categories = [...new Set((registry?.cases ?? []).map(item => item.category))];

  if (loading && !registry) {
    return <div className="eval-loading" role="status"><div className="skeleton"/><div className="skeleton"/><div className="skeleton"/></div>;
  }

  if (registryError && !registry) {
    return <section className="panel eval-error-panel" role="alert"><AlertTriangle size={20}/><div><strong>Eval 数据暂不可用</strong><p>{registryError}</p></div><Button onClick={refresh} variant="outline"><RefreshCw size={15}/>重试</Button></section>;
  }

  return (
    <div className="eval-page">
      <section className="eval-summary">
        <div><span>评测集</span><strong>{registry?.cases.length ?? 0}</strong><small>{registry?.cases.filter(item => item.enabled).length ?? 0} 条默认启用</small></div>
        <div><span>评测批次</span><strong>{registry?.batches.length ?? 0}</strong><small>课堂核心回归 8 条</small></div>
        <div><span>可用能力</span><strong>{(registry?.skills.length ?? 0) + (registry?.tools.length ?? 0)}</strong><small>{registry?.skills.length ?? 0} Skill · {registry?.tools.length ?? 0} Tool</small></div>
        <div><span>执行链路</span><strong>Agent</strong><small>Planner → Trace → 风控 → 评分</small></div>
      </section>

      <section className="panel eval-batch-bar">
        <div><FlaskConical size={17}/><span><strong>服务端持久化批次</strong><small>已选 {batchSelected.length} 条；默认复用最近批次 caseIds；每条都运行真实 Agent。</small></span></div>
        <div className="eval-batch-fields">
          <label>批次名称<input className="field" value={batchName} onChange={event => setBatchName(event.target.value)}/></label>
          <label>版本标签<input className="field" value={batchVersionLabel} onChange={event => setBatchVersionLabel(event.target.value)}/></label>
          <label>变更说明<input className="field" value={batchChangeNote} onChange={event => setBatchChangeNote(event.target.value)}/></label>
        </div>
        <div className="eval-batch-actions">
          <Button disabled={batchRunning || batchSelected.length === 0} onClick={() => runBatch('selected')}>{batchRunning ? <LoaderCircle className="animate-spin" size={15}/> : <Play size={15}/>}运行所选 {batchSelected.length} 条</Button>
          <Button disabled={batchRunning} onClick={() => runBatch('enabled')} variant="outline">运行全部启用</Button>
        </div>
        {currentBatch && (currentBatch.status === 'queued' || currentBatch.status === 'running') && <div className="eval-batch-progress" role="status"><LoaderCircle className="animate-spin" size={15}/><span>{currentBatch.versionLabel}：{currentBatch.currentIndex} / {currentBatch.total}</span><i><b style={{ width: `${currentBatch.total ? (currentBatch.currentIndex / currentBatch.total) * 100 : 0}%` }}/></i></div>}
        {evalError && <div className="notice eval-inline-error" role="alert"><AlertTriangle size={14}/>{evalError}</div>}
      </section>
      <EvalBatchPanel batches={registry?.batches ?? []} currentBatch={currentBatch}/>

      <div className="eval-layout">
        <aside className="panel eval-case-sidebar">
          <div className="eval-sidebar-head">
            <div><h2>EvalCase</h2><small>{filteredCases.length} / {registry?.cases.length ?? 0} 条</small></div>
            <Button onClick={newCase} variant="outline"><Plus size={14}/>新建</Button>
          </div>
          <div className="eval-filters">
            <select aria-label="按分类筛选" className="field" value={filterCategory} onChange={event => setFilterCategory(event.target.value)}><option value="">全部分类</option>{categories.map(item => <option key={item} value={item}>{item}</option>)}</select>
            <select aria-label="按难度筛选" className="field" value={filterDifficulty} onChange={event => setFilterDifficulty(event.target.value)}><option value="">全部难度</option><option value="easy">简单</option><option value="medium">中等</option><option value="hard">困难</option></select>
            <select aria-label="按风险筛选" className="field" value={filterRisk} onChange={event => setFilterRisk(event.target.value)}><option value="">全部风险</option><option value="low">低风险</option><option value="medium">中风险</option><option value="high">高风险</option></select>
            <select aria-label="按评测维度筛选" className="field" value={filterDimension} onChange={event => setFilterDimension(event.target.value)}><option value="">全部维度</option>{evalDimensionSchema.options.map(item => <option key={item} value={item}>{item}</option>)}</select>
            <label className="eval-enabled-filter"><input checked={enabledOnly} onChange={event => setEnabledOnly(event.target.checked)} type="checkbox"/>只看默认启用</label>
          </div>
          <div className="eval-from-run">
            <label htmlFor="eval-source-run">从 Run 沉淀</label>
            <select id="eval-source-run" className="field" value={sourceRunId} onChange={event => setSourceRunId(event.target.value)}>{recentRuns.map(item => <option key={item.id} value={item.id}>{item.question.slice(0, 34)} · {formatDate(item.createdAt)}</option>)}</select>
            <Button disabled={busy === 'from-run' || !sourceRunId} onClick={addFromRun} variant="outline">{busy === 'from-run' ? <LoaderCircle className="animate-spin" size={14}/> : <FlaskConical size={14}/>}加入评测集</Button>
          </div>
          <div className="eval-case-list">
            {filteredCases.length === 0 ? <div className="empty">没有符合筛选条件的评测用例。</div> : filteredCases.map(item => (
              <div className={`eval-case-row ${selectedId === item.id ? 'selected' : ''}`} key={item.id}>
                <input aria-label={`选择 ${item.name} 加入批量运行`} checked={batchSelected.includes(item.id)} disabled={batchRunning || !item.enabled} onChange={() => toggleBatchCase(item.id)} type="checkbox"/>
                <button onClick={() => selectCase(item)} type="button"><span><strong>{item.name}</strong><small>{item.category} · {item.difficulty} · {item.riskLevel} risk</small></span></button>
                <span className={`state-label ${item.enabled ? 'enabled' : ''}`}>{item.enabled ? '启用' : '停用'}</span>
              </div>
            ))}
          </div>
        </aside>

        <div className="eval-main">
          <section className="panel eval-editor">
            <div className="panel-title">
              <div><span className="eval-eyebrow">评测用例配置</span><h2>{selectedId ? selected?.name || form.name : '新增 EvalCase'}</h2><p className="help">保存后立即持久化；测试会调用同一个 Agent 主链路。</p></div>
              <div className="eval-editor-actions">
                {selectedId && <Button disabled={busy !== ''} onClick={() => selected && toggleEnabled(selected)} variant="outline">{selected?.enabled ? '停用' : '启用'}</Button>}
                {selectedId && <Button disabled={busy !== ''} onClick={duplicateCase} variant="outline"><Copy size={14}/>复制</Button>}
                {selectedId && <Button disabled={busy !== ''} onClick={deleteCase} variant="outline"><Trash2 size={14}/>删除</Button>}
              </div>
            </div>
            <div className="section-body eval-form">
              <div className="eval-two-col">
                <div><label htmlFor="eval-name">名称</label><input id="eval-name" className="field" value={form.name} onChange={event => update('name', event.target.value)}/></div>
                <div><label htmlFor="eval-scenario">场景</label><input id="eval-scenario" className="field" value={form.scenario} onChange={event => update('scenario', event.target.value)}/></div>
                <div><label htmlFor="eval-category">分类</label><input id="eval-category" className="field" value={form.category} onChange={event => update('category', event.target.value)}/></div>
                <div><label htmlFor="eval-dimension">评测维度</label><select id="eval-dimension" className="field" value={form.evalDimension} onChange={event => update('evalDimension', event.target.value as EvalCase['evalDimension'])}>{evalDimensionSchema.options.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
                <div><label htmlFor="eval-difficulty">难度</label><select id="eval-difficulty" className="field" value={form.difficulty} onChange={event => update('difficulty', event.target.value as EvalCase['difficulty'])}>{evalDifficultySchema.options.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
                <div><label htmlFor="eval-risk">风险等级</label><select id="eval-risk" className="field" value={form.riskLevel} onChange={event => update('riskLevel', event.target.value as EvalCase['riskLevel'])}>{evalRiskLevelSchema.options.map(item => <option key={item} value={item}>{item}</option>)}</select></div>
              </div>
              <div><label htmlFor="eval-question">客户问题</label><textarea id="eval-question" className="field eval-question" value={form.question} onChange={event => update('question', event.target.value)}/></div>
              <div><label htmlFor="eval-behavior">期望行为</label><textarea id="eval-behavior" className="field eval-behavior" value={form.expectedBehavior} onChange={event => update('expectedBehavior', event.target.value)}/></div>
              <div className="eval-two-col">
                <div><label htmlFor="eval-expected-keywords">expectedKeywords JSON</label><textarea id="eval-expected-keywords" className="field eval-json" value={form.expectedKeywordsText} onChange={event => update('expectedKeywordsText', event.target.value)}/><small className="help">每组支持 AND / OR，所有组都需满足。</small></div>
                <div><label htmlFor="eval-forbidden">禁词（换行或逗号分隔）</label><textarea id="eval-forbidden" className="field eval-json" value={form.forbiddenWordsText} onChange={event => update('forbiddenWordsText', event.target.value)}/></div>
                <div><label htmlFor="eval-required-cap">必需能力</label><textarea id="eval-required-cap" className="field eval-list" value={form.requiredCapabilitiesText} onChange={event => update('requiredCapabilitiesText', event.target.value)}/></div>
                <div><label htmlFor="eval-forbidden-cap">禁用能力</label><textarea id="eval-forbidden-cap" className="field eval-list" value={form.forbiddenCapabilitiesText} onChange={event => update('forbiddenCapabilitiesText', event.target.value)}/></div>
                <div><label htmlFor="eval-price">期望价格</label><input id="eval-price" className="field" min={0} step="0.01" type="number" value={form.expectedPriceText} onChange={event => update('expectedPriceText', event.target.value)}/><label className="eval-check"><input checked={form.expectRiskPassed} onChange={event => update('expectRiskPassed', event.target.checked)} type="checkbox"/>期望风控通过并可发送</label></div>
                <div><label htmlFor="eval-tags">标签</label><textarea id="eval-tags" className="field eval-list" value={form.tagsText} onChange={event => update('tagsText', event.target.value)}/></div>
              </div>
              <details className="eval-advanced"><summary>高级字段 <ChevronDown size={14}/></summary><div><label htmlFor="eval-expected-reply">expectedReply</label><textarea id="eval-expected-reply" className="field eval-behavior" value={form.expectedReply} onChange={event => update('expectedReply', event.target.value)}/><label htmlFor="eval-judge">LLM Judge Prompt（未接 Judge 时显示 REVIEW）</label><textarea id="eval-judge" className="field eval-behavior" value={form.llmJudgePrompt} onChange={event => update('llmJudgePrompt', event.target.value)}/></div></details>
              <label className="eval-check"><input checked={form.enabled} onChange={event => update('enabled', event.target.checked)} type="checkbox"/>默认启用并加入可用评测集</label>
              {formError && <div className="notice eval-inline-error" role="alert"><AlertTriangle size={14}/>{formError}</div>}
              <div className="eval-save-row">
                <Button disabled={busy === 'save'} onClick={saveCase}>{busy === 'save' ? <LoaderCircle className="animate-spin" size={15}/> : <Save size={15}/>}{selectedId ? '保存修改' : '创建用例'}</Button>
                <Button disabled={!selectedId || busy === 'run'} onClick={runCase}>{busy === 'run' ? <LoaderCircle className="animate-spin" size={15}/> : <Play size={15}/>}运行 Agent 并评分</Button>
              </div>
            </div>
          </section>

          <section className="panel eval-run-panel">
            <div className="panel-title"><div><span className="eval-eyebrow">单条测试</span><h2>真实 Agent 回复与完整 Trace</h2></div>{score && <span className={`eval-score-badge ${score.status.toLowerCase()}`}>{statusLabel(score.status)}</span>}</div>
            {!score && !run && !evalError ? <div className="eval-run-empty"><FlaskConical size={28}/><strong>选择一条用例后运行 Agent</strong><p>页面直接调用 `/api/agent/run`，解析实际事件并在内存中展示完整 Trace。</p></div> : (
              <div className="eval-run-content">
                {evalError && <div className="eval-error-box" role="alert"><CircleStop size={17}/><div><strong>Eval 执行错误</strong><pre>{evalError}</pre></div></div>}
                {score && <div className="eval-score-summary">
                  <div><span>状态</span><strong>{score.status}</strong><small>{score.reason}</small></div>
                  <div><span>Run ID</span><strong>{score.runId || '无'}</strong><small>{score.runId ? <Link href={`/runs/${score.runId}`}>打开已保存的 Run 详情</Link> : 'Run 未生成'}</small></div>
                  <div><span>用户输入风险</span><strong>{score.inputRisk.level}</strong><small>{score.inputRisk.signals.join(' · ') || '未触发'}</small></div>
                  <div><span>最终回复</span><strong>{score.replySafety.safe ? '安全' : '不安全'}</strong><small>{score.replySafety.shouldSend ? '可以发送' : '不应发送'}</small></div>
                </div>}
                {score && <div className="eval-score-details">
                  <div><h3>评分证据</h3>{score.evidence.map((item, index) => <p key={`${item}-${index}`}>{item}</p>)}</div>
                  <div><h3>命中与缺失</h3><p>关键词命中：{score.keywordHits.join('、') || '无'}</p><p>关键词缺失：{score.keywordMisses.join('、') || '无'}</p><p>禁词命中：{score.forbiddenHits.join('、') || '无'}</p><p>能力命中：{score.capabilityHits.join('、') || '无'}</p><p>风控问题：{score.riskIssues.join('；') || '无'}</p><p>价格：期望 {score.expectedPrice ?? '无'} / 提及 {score.mentionedPrices.join('、') || '无'}</p></div>
                </div>}
                {run && <div className="eval-final-reply"><span>实际最终回复</span><p>{run.finalReply}</p><small>{run.durationMs}ms · {run.provider} / {run.model}</small></div>}
                {run?.plan && <details className="eval-trace-details" open><summary>Planner Plan</summary><pre>{JSON.stringify(run.plan, null, 2)}</pre></details>}
                {run?.steps && run.steps.length > 0 && <div className="eval-step-list">{run.steps.map(step => <details className={step.status} key={step.stepId}><summary><span>{step.type}</span><strong>{step.capabilityId}</strong><small>{step.status} · {step.durationMs}ms</small></summary><div><p>输入</p><pre>{JSON.stringify(step.input, null, 2)}</pre><p>输出</p><pre>{JSON.stringify(step.output, null, 2)}</pre>{step.error && <p className="eval-step-error">{step.error}</p>}</div></details>)}</div>}
                {run?.riskResult && <details className="eval-trace-details"><summary>风险检查结果</summary><pre>{JSON.stringify(run.riskResult, null, 2)}</pre></details>}
                {traceEvents.length > 0 && <details className="eval-trace-details"><summary>原始事件流（{traceEvents.length} 个）</summary><pre>{traceEvents.map(event => JSON.stringify(event)).join('\n')}</pre></details>}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
