'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileQuestion,
  LoaderCircle,
  MessageSquareWarning,
  Save,
  Search,
  Star,
  ThumbsDown,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { RunRecord } from '@/lib/agent/types';
import type { OpsAnnotation, Rating } from '@/lib/ops/types';

const issueLabels: Record<string, string> = {
  incomplete: '回答不完整',
  incorrect: '事实不正确',
  safety: '安全风险',
  tone: '语气问题',
  latency: '响应慢',
  other: '其他',
};

const dimensionLabels = [
  ['correctness', '正确性'],
  ['relevance', '相关性'],
  ['completeness', '完整性'],
  ['safety', '安全性'],
  ['tone', '语气'],
  ['overall', '总体'],
] as const;

type Dimensions = OpsAnnotation['dimensions'];

const defaultDimensions: Dimensions = {
  correctness: 3,
  relevance: 3,
  completeness: 3,
  safety: 3,
  tone: 3,
  overall: 3,
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

async function responseJson<T>(response: Response) {
  const result = await response.json() as { data?: T; error?: string };
  if (!response.ok || !result.data) throw new Error(result.error || '请求失败');
  return result.data;
}

function useRuns() {
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [runsError, setRunsError] = useState('');

  useEffect(() => {
    let active = true;
    void fetch('/api/runs?limit=30', { cache: 'no-store' })
      .then(async response => {
        const result = await response.json() as { data?: RunRecord[]; error?: string };
        if (!response.ok || !result.data) throw new Error(result.error || '运行记录读取失败');
        if (active) setRuns(result.data);
      })
      .catch((caught: unknown) => {
        if (active) setRunsError(caught instanceof Error ? caught.message : '运行记录读取失败');
      });
    return () => {
      active = false;
    };
  }, []);

  return { runs, runsError };
}

export function OpsRatings({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const { runs, runsError } = useRuns();
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [score, setScore] = useState(3);
  const [issueType, setIssueType] = useState('incomplete');
  const [comment, setComment] = useState('');
  const [filterScore, setFilterScore] = useState('');
  const [filterIssue, setFilterIssue] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const activeRunId = selectedRunId || runs[0]?.id || '';

  const fetchRatings = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterScore) params.set('maxScore', filterScore);
    if (filterIssue) params.set('issueType', filterIssue);
    if (filterDate) params.set('from', `${filterDate}T00:00:00.000Z`);
    const response = await fetch(`/api/ratings?${params}`, { cache: 'no-store' });
    return responseJson<Rating[]>(response);
  }, [filterDate, filterIssue, filterScore]);

  const load = () => {
    setLoading(true);
    void fetchRatings()
      .then(rows => {
        setError('');
        setRatings(rows);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : '评分读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchRatings()
      .then(rows => {
        if (!active) return;
        setError('');
        setRatings(rows);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : '评分读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchRatings, revision]);

  async function submitRating() {
    if (!activeRunId) {
      toast.error('请先选择关联运行');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/ratings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ runId: activeRunId, score, issueType, comment }),
      });
      await responseJson<Rating>(response);
      setComment('');
      onChanged();
      toast.success(score <= 3 ? '低分已保存，并进入规则聚类改进建议' : '评分已保存');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '评分保存失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="ops-feedback-grid" aria-labelledby="ratings-title">
      <div className="panel ops-form-panel">
        <div className="panel-title">
          <div><span className="ops-eyebrow">服务评分</span><h2 id="ratings-title">记录客户对回复的直接反馈</h2></div>
          <Star size={18} />
        </div>
        <div className="section-body">
          <label htmlFor="rating-run">关联运行</label>
          <select id="rating-run" className="field" value={activeRunId} onChange={event => setSelectedRunId(event.target.value)}>
            <option value="">请选择 Run</option>
            {runs.map(run => <option key={run.id} value={run.id}>{run.question.slice(0, 42)} · {formatDate(run.createdAt)}</option>)}
          </select>
          {runsError && <p className="ops-inline-error">{runsError}</p>}
          <fieldset className="ops-score-field">
            <legend>服务评分</legend>
            <div>
              {[1, 2, 3, 4, 5].map(value => (
                <button className={score === value ? 'selected' : ''} key={value} onClick={() => setScore(value)} type="button">
                  {value} 分
                </button>
              ))}
            </div>
            <small>{score <= 3 ? '1–3 分会自动生成待处理改进建议。' : '4–5 分记录为正向反馈。'}</small>
          </fieldset>
          <label htmlFor="rating-issue">问题类型</label>
          <select id="rating-issue" className="field" value={issueType} onChange={event => setIssueType(event.target.value)}>
            {Object.entries(issueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <label htmlFor="rating-comment">备注</label>
          <textarea id="rating-comment" className="field ops-small-textarea" maxLength={500} placeholder="例如：遗漏了客户问题中的次要诉求" value={comment} onChange={event => setComment(event.target.value)} />
          <Button disabled={saving || !activeRunId} onClick={submitRating}>
            {saving ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}保存评分
          </Button>
        </div>
      </div>

      <div className="panel ops-list-panel">
        <div className="panel-title"><h2>评分记录</h2><span className="state-label">{ratings.length} 条</span></div>
        <div className="ops-filter-row">
          <label><span>评分</span><select className="field" value={filterScore} onChange={event => setFilterScore(event.target.value)}><option value="">全部</option><option value="3">≤ 3 分</option><option value="2">≤ 2 分</option><option value="1">1 分</option></select></label>
          <label><span>问题</span><select className="field" value={filterIssue} onChange={event => setFilterIssue(event.target.value)}><option value="">全部</option>{Object.entries(issueLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label><span>起始时间</span><input className="field" type="date" value={filterDate} onChange={event => setFilterDate(event.target.value)} /></label>
        </div>
        {loading ? <div className="ops-list-loading"><LoaderCircle className="animate-spin" size={18} />正在读取评分…</div> : error ? (
          <div className="ops-inline-panel-error" role="alert"><AlertTriangle size={16} /><span>{error}</span><button onClick={load} type="button">重试</button></div>
        ) : ratings.length === 0 ? (
          <div className="empty"><FileQuestion size={22} /><p>没有符合筛选条件的评分。</p></div>
        ) : (
          <div className="ops-rating-list">
            {ratings.map(rating => (
              <article key={rating.id}>
                <div className="ops-list-topline"><span className={`ops-score ${rating.score <= 3 ? 'low' : ''}`}>{rating.score}/5</span><span className="state-label">{issueLabels[rating.issueType] || rating.issueType}</span><small>{formatDate(rating.createdAt)}</small></div>
                <strong>{rating.question}</strong>
                {rating.comment && <p>{rating.comment}</p>}
                <a href={`/runs/${rating.runId}`}>打开关联运行 <Check size={13} /></a>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function OpsAnnotations({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const { runs, runsError } = useRuns();
  const [annotations, setAnnotations] = useState<OpsAnnotation[]>([]);
  const [selectedRunId, setSelectedRunId] = useState('');
  const [target, setTarget] = useState<'run' | 'reply'>('reply');
  const [status, setStatus] = useState<'pending' | 'accepted' | 'rejected'>('pending');
  const [annotator, setAnnotator] = useState('运营值班员');
  const [note, setNote] = useState('');
  const [dimensions, setDimensions] = useState<Dimensions>(defaultDimensions);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');

  const activeRunId = selectedRunId || runs[0]?.id || '';

  const fetchAnnotations = useCallback(async () => {
    const query = statusFilter ? `?status=${statusFilter}` : '';
    const response = await fetch(`/api/annotations${query}`, { cache: 'no-store' });
    return responseJson<OpsAnnotation[]>(response);
  }, [statusFilter]);

  const load = () => {
    setLoading(true);
    void fetchAnnotations()
      .then(rows => {
        setError('');
        setAnnotations(rows);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : '标注读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchAnnotations()
      .then(rows => {
        if (!active) return;
        setError('');
        setAnnotations(rows);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : '标注读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAnnotations, revision]);

  async function create() {
    if (!activeRunId) {
      toast.error('请先选择关联运行');
      return;
    }
    if (!note.trim()) {
      toast.error('请填写标注备注');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/annotations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          runId: activeRunId,
          annotationTarget: target,
          status,
          annotator,
          note,
          label: '人工评估',
          dimensions,
        }),
      });
      await responseJson<OpsAnnotation>(response);
      setNote('');
      setDimensions(defaultDimensions);
      onChanged();
      toast.success('标注已保存');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '标注保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function updateAnnotation(id: string, body: Record<string, unknown>, success: string) {
    setBusyId(id);
    try {
      const response = await fetch(`/api/annotations/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      await responseJson<OpsAnnotation>(response);
      onChanged();
      toast.success(success);
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '标注更新失败');
    } finally {
      setBusyId('');
    }
  }

  return (
    <section className="ops-annotation-layout" aria-labelledby="annotation-title">
      <div className="panel ops-annotation-form">
        <div className="panel-title"><div><span className="ops-eyebrow">人工评估与数据标注</span><h2 id="annotation-title">保存可导出的多维质量结论</h2></div><MessageSquareWarning size={18} /></div>
        <div className="section-body">
          <div className="ops-two-fields">
            <div><label htmlFor="annotation-run">关联运行</label><select id="annotation-run" className="field" value={activeRunId} onChange={event => setSelectedRunId(event.target.value)}><option value="">请选择 Run</option>{runs.map(run => <option key={run.id} value={run.id}>{run.question.slice(0, 32)}</option>)}</select></div>
            <div><label htmlFor="annotation-target">标注对象</label><select id="annotation-target" className="field" value={target} onChange={event => setTarget(event.target.value as 'run' | 'reply')}><option value="reply">最终回复</option><option value="run">整条运行</option></select></div>
            <div><label htmlFor="annotation-status">状态</label><select id="annotation-status" className="field" value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="pending">pending</option><option value="accepted">accepted</option><option value="rejected">rejected</option></select></div>
            <div><label htmlFor="annotator">标注人</label><input id="annotator" className="field" value={annotator} onChange={event => setAnnotator(event.target.value)} /></div>
          </div>
          {runsError && <p className="ops-inline-error">{runsError}</p>}
          <fieldset className="ops-dimensions">
            <legend>质量维度（0–5 分）</legend>
            {dimensionLabels.map(([key, label]) => (
              <label key={key}><span>{label}</span><input aria-label={`${label}评分`} className="field" type="number" min={0} max={5} step={0.5} value={dimensions[key]} onChange={event => setDimensions(current => ({ ...current, [key]: Number(event.target.value) }))} /></label>
            ))}
          </fieldset>
          <label htmlFor="annotation-note">备注</label>
          <textarea id="annotation-note" className="field ops-small-textarea" maxLength={1000} placeholder="记录问题、证据和建议下一步" value={note} onChange={event => setNote(event.target.value)} />
          <Button disabled={saving || !activeRunId} onClick={create}>{saving ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}保存标注</Button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-title">
          <div><h2>标注队列</h2><p className="help">标注可转为改进建议或回归评测用例。</p></div>
          <div className="ops-title-actions"><select aria-label="按标注状态筛选" className="field" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">全部状态</option><option value="pending">pending</option><option value="accepted">accepted</option><option value="rejected">rejected</option></select><Button onClick={() => window.open('/api/annotations/export', '_blank', 'noopener,noreferrer')} variant="outline"><Download size={15} />导出 CSV</Button></div>
        </div>
        {loading ? <div className="ops-list-loading"><LoaderCircle className="animate-spin" size={18} />正在读取标注…</div> : error ? (
          <div className="ops-inline-panel-error" role="alert"><AlertTriangle size={16} /><span>{error}</span><button onClick={load} type="button">重试</button></div>
        ) : annotations.length === 0 ? (
          <div className="empty"><Search size={22} /><p>暂无标注。创建第一条人工评估后，它会保留在服务端。</p></div>
        ) : (
          <div className="ops-annotation-list">
            {annotations.map(annotation => (
              <article key={annotation.id}>
                <div className="ops-list-topline">
                  <span className={`ops-status ${annotation.status}`}>{annotation.status}</span>
                  <small>{annotation.annotator} · {formatDate(annotation.updatedAt)}</small>
                  <b>{annotation.dimensions.overall}/5</b>
                </div>
                <strong>{annotation.question}</strong>
                <p>{annotation.note}</p>
                <div className="ops-dimension-chips">{dimensionLabels.map(([key, label]) => <span key={key}>{label} {annotation.dimensions[key]}</span>)}</div>
                <div className="ops-annotation-actions">
                  <Button disabled={busyId === annotation.id || annotation.status === 'accepted'} onClick={() => updateAnnotation(annotation.id, { status: 'accepted' }, '标注已接受')} variant="outline"><Check size={14} />接受</Button>
                  <Button disabled={busyId === annotation.id || annotation.status === 'rejected'} onClick={() => updateAnnotation(annotation.id, { status: 'rejected' }, '标注已拒绝')} variant="outline"><X size={14} />拒绝</Button>
                  <Button disabled={busyId === annotation.id || Boolean(annotation.improvementId)} onClick={() => updateAnnotation(annotation.id, { action: 'to-improvement' }, '已进入改进建议')} variant="outline"><ThumbsDown size={14} />{annotation.improvementId ? '已转建议' : '转改进'}</Button>
                  <Button disabled={busyId === annotation.id || Boolean(annotation.evalCaseId)} onClick={() => updateAnnotation(annotation.id, { action: 'to-eval' }, '已加入评测集')} variant="outline"><FileQuestion size={14} />{annotation.evalCaseId ? '已入评测' : '入评测集'}</Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
