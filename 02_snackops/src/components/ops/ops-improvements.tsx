'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  GitCompare,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { Improvement } from '@/lib/ops/types';
import type { Skill } from '@/lib/registry-types';
import type { DiffLine } from '@/lib/text-diff';

type PromptDraft = {
  improvement: Improvement;
  skillId: string;
  skillVersion: string;
  skillContentBefore: string;
  proposedPrompt: string;
  diff: {
    hasChanges: boolean;
    lines: DiffLine[];
  };
};

const directions = ['Planner', 'Skill', 'Tool', 'Eval'] as const;
const directionDescriptions: Record<(typeof directions)[number], string> = {
  Planner: '能力选择和执行顺序',
  Skill: '提示词、规则和回复策略',
  Tool: '数据读取、输入映射和错误处理',
  Eval: '回归用例和验收阈值',
};

async function responseJson<T>(response: Response) {
  const result = await response.json() as { data?: T; error?: string };
  if (!response.ok || !result.data) throw new Error(result.error || '请求失败');
  return result.data;
}

export function OpsImprovements({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const [improvements, setImprovements] = useState<Improvement[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [draftByImprovement, setDraftByImprovement] = useState<Record<string, string>>({});
  const [activeDraft, setActiveDraft] = useState<PromptDraft | null>(null);

  const fetchImprovementData = useCallback(async () => {
    const query = filter ? `?status=${filter}` : '';
    const [improvementResponse, skillResponse] = await Promise.all([
      fetch(`/api/improvements${query}`, { cache: 'no-store' }),
      fetch('/api/skills', { cache: 'no-store' }),
    ]);
    const [improvementData, skillData] = await Promise.all([
      responseJson<Improvement[]>(improvementResponse),
      responseJson<Skill[]>(skillResponse),
    ]);
    return { improvementData, skillData };
  }, [filter]);

  const applyLoadedData = (improvementData: Improvement[], skillData: Skill[]) => {
    setError('');
    setImprovements(improvementData);
    setSkills(skillData);
    setDraftByImprovement(current => Object.fromEntries(
      improvementData.map(item => [item.id, current[item.id] || item.skillId || 'response-generator']),
    ));
  };

  const load = () => {
    setLoading(true);
    void fetchImprovementData()
      .then(result => applyLoadedData(result.improvementData, result.skillData))
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : '改进建议读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchImprovementData()
      .then(result => {
        if (!active) return;
        setError('');
        setImprovements(result.improvementData);
        setSkills(result.skillData);
        setDraftByImprovement(current => Object.fromEntries(
          result.improvementData.map(item => [item.id, current[item.id] || item.skillId || 'response-generator']),
        ));
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : '改进建议读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchImprovementData, revision]);

  async function generate(improvement: Improvement) {
    const skillId = draftByImprovement[improvement.id];
    if (!skillId) {
      toast.error('请选择要改进的 Skill');
      return;
    }
    setBusyId(improvement.id);
    try {
      const response = await fetch('/api/improvements/generate-prompt', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ improvementId: improvement.id, skillId }),
      });
      const draft = await responseJson<PromptDraft>(response);
      setActiveDraft(draft);
      onChanged();
      toast.success('Prompt 草案已生成，生产 Prompt 尚未修改');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'Prompt 草案生成失败');
    } finally {
      setBusyId('');
    }
  }

  async function apply() {
    if (!activeDraft) return;
    const confirmed = window.confirm('确认应用这份 Prompt 草案？系统会先保存当前 Skill 版本快照，再覆盖生产 Prompt。');
    if (!confirmed) return;
    setBusyId(activeDraft.improvement.id);
    try {
      const response = await fetch('/api/improvements/apply-prompt', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ improvementId: activeDraft.improvement.id, confirmed: true }),
      });
      const result = await responseJson<{ applied: true; snapshotId: string; skillId: string }>(response);
      onChanged();
      setActiveDraft(null);
      toast.success(`Prompt 已应用，修改前快照 ${result.snapshotId.slice(0, 18)} 已保存`);
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'Prompt 应用失败');
    } finally {
      setBusyId('');
    }
  }

  async function updateStatus(improvement: Improvement, status: Improvement['status']) {
    setBusyId(improvement.id);
    try {
      const response = await fetch(`/api/improvements/${improvement.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      await responseJson<Improvement>(response);
      onChanged();
      toast.success('改进状态已更新');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '改进状态更新失败');
    } finally {
      setBusyId('');
    }
  }

  const refresh = () => {
    setLoading(true);
    void load();
  };

  const directionCounts = Object.fromEntries(directions.map(direction => [
    direction,
    improvements.filter(item => item.direction === direction).length,
  ])) as Record<(typeof directions)[number], number>;

  return (
    <section id="improvements" className="ops-improvements" aria-labelledby="improvements-title">
      <div className="ops-section-heading">
        <div>
          <span className="ops-eyebrow">改进建议中心</span>
          <h2 id="improvements-title">把 Bad Case 与低分样本转成可评审的改进</h2>
          <p className="help">Planner、Skill、Tool、Eval 四类方向使用确定性规则聚类，不冒充 LLM 分析。</p>
        </div>
        <div className="ops-heading-actions">
          <span className="ops-rule-badge"><ShieldCheck size={13} />规则聚类</span>
          <select aria-label="按改进状态筛选" className="field" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">全部状态</option><option value="pending">待处理</option><option value="in_progress">处理中</option><option value="resolved">已解决</option><option value="rejected">已拒绝</option>
          </select>
          <Button disabled={loading} onClick={refresh} variant="outline"><RefreshCw className={loading ? 'animate-spin' : ''} size={15} />刷新</Button>
        </div>
      </div>

      <div className="ops-direction-summary">
        {directions.map(direction => (
          <article key={direction}>
            <strong>{directionCounts[direction]}</strong>
            <span>{direction}</span>
            <small>{directionDescriptions[direction]}</small>
          </article>
        ))}
      </div>

      <div className="ops-improvement-layout">
        <div className="panel">
          <div className="panel-title"><div><h2>改进记录</h2><p className="help">草案生成、确认应用和状态处理都写入服务端。</p></div><span className="state-label">{improvements.length} 条</span></div>
          {loading ? <div className="ops-list-loading"><LoaderCircle className="animate-spin" size={18} />正在读取改进建议…</div> : error ? (
            <div className="ops-inline-panel-error" role="alert"><AlertTriangle size={16} /><span>{error}</span><button onClick={load} type="button">重试</button></div>
          ) : improvements.length === 0 ? (
            <div className="empty"><ClipboardList size={22} /><p>暂无改进建议。低评分、低分标注或 Bad Case 会自动生成规则聚类建议。</p></div>
          ) : (
            <div className="ops-improvement-list">
              {improvements.map(improvement => (
                <article key={improvement.id}>
                  <div className="ops-list-topline">
                    <span className={`ops-direction direction-${improvement.direction.toLowerCase()}`}>{improvement.direction}</span>
                    <span className={`ops-status ${improvement.status}`}>{improvement.status}</span>
                    <span className="ops-rule-badge">规则生成</span>
                    <small>{improvement.sourceType} / {improvement.sourceId}</small>
                  </div>
                  <h3>{improvement.name}</h3>
                  <p>{improvement.description}</p>
                  <div className="ops-sample-runs">
                    <span>样本 Run</span>
                    {improvement.samples.map(runId => <a href={`/runs/${runId}`} key={runId}>{runId.slice(0, 12)} <ArrowUpRight size={12} /></a>)}
                  </div>
                  <div className="ops-improvement-action-row">
                    <select aria-label={`为 ${improvement.name} 选择 Skill`} className="field" value={draftByImprovement[improvement.id] || ''} onChange={event => setDraftByImprovement(current => ({ ...current, [improvement.id]: event.target.value }))}>
                      {skills.map(skill => <option key={skill.id} value={skill.id}>{skill.name} · v{skill.version}</option>)}
                    </select>
                    <Button disabled={busyId === improvement.id} onClick={() => generate(improvement)} variant="outline">
                      {busyId === improvement.id ? <LoaderCircle className="animate-spin" size={15} /> : <Sparkles size={15} />}生成 Prompt 草案
                    </Button>
                    {improvement.status !== 'resolved' && (
                      <Button disabled={busyId === improvement.id} onClick={() => updateStatus(improvement, 'resolved')} variant="outline">
                        <CheckCircle2 size={15} />标记已解决
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>

        <aside className="panel ops-draft-panel">
          <div className="panel-title"><div><h2>Prompt 改进草案</h2><p className="help">生成阶段不会改动生产 Prompt；确认应用前会先写版本快照。</p></div><GitCompare size={18} /></div>
          {!activeDraft ? (
            <div className="ops-draft-empty">
              <GitCompare size={25} />
              <strong>选择一条改进建议生成草案</strong>
              <p>这里会显示逐行 diff，并提供明确的“确认应用”动作。</p>
            </div>
          ) : (
            <>
              <div className="ops-draft-meta">
                <span>目标 Skill</span><strong>{activeDraft.skillId} · v{activeDraft.skillVersion}</strong>
                <span>变化行数</span><strong>{activeDraft.diff.lines.filter(line => line.type !== 'same').length}</strong>
              </div>
              <div className="ops-draft-diff">
                {activeDraft.diff.lines.map((line, index) => (
                  <div className={`diff-line ${line.type}`} key={`${line.oldLine}-${line.newLine}-${index}`}>
                    <span>{line.oldLine ?? '·'}</span>
                    <span>{line.newLine ?? '·'}</span>
                    <code>{line.type === 'add' ? '+ ' : line.type === 'remove' ? '- ' : '  '}{line.text}</code>
                  </div>
                ))}
              </div>
              <div className="ops-draft-actions">
                <Button disabled={busyId === activeDraft.improvement.id} onClick={apply}>
                  {busyId === activeDraft.improvement.id ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />}确认应用并保存快照
                </Button>
                <Button onClick={() => setActiveDraft(null)} variant="outline">取消</Button>
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
