'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  FlaskConical,
  GitBranch,
  History,
  LoaderCircle,
  RotateCcw,
  Save,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { AbTestRecord } from '@/lib/ops/types';
import type { Skill, SkillVersion } from '@/lib/registry-types';

async function responseJson<T>(response: Response) {
  const result = await response.json() as { data?: T; error?: string };
  if (!response.ok || !result.data) throw new Error(result.error || '请求失败');
  return result.data;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

export function OpsReleases({
  revision,
  onChanged,
}: {
  revision: number;
  onChanged: () => void;
}) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [tests, setTests] = useState<AbTestRecord[]>([]);
  const [versions, setVersions] = useState<SkillVersion[]>([]);
  const [rollbackSkillId, setRollbackSkillId] = useState('');
  const [testSkillId, setTestSkillId] = useState('');
  const [testName, setTestName] = useState('客服措辞 A/B');
  const [variantA, setVariantA] = useState('直接说明处理步骤');
  const [variantB, setVariantB] = useState('先共情再说明处理步骤');
  const [allocation, setAllocation] = useState(50);
  const [loading, setLoading] = useState(true);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const fetchReleaseData = useCallback(async () => {
    const [skillResponse, testResponse] = await Promise.all([
      fetch('/api/skills', { cache: 'no-store' }),
      fetch('/api/ab-tests', { cache: 'no-store' }),
    ]);
    const [skillData, testData] = await Promise.all([
      responseJson<Skill[]>(skillResponse),
      responseJson<AbTestRecord[]>(testResponse),
    ]);
    return { skillData, testData };
  }, []);

  const fetchVersions = useCallback(async (skillId: string) => {
    if (!skillId) {
      return [];
    }
    const response = await fetch(`/api/skills/${skillId}/versions`, { cache: 'no-store' });
    return responseJson<SkillVersion[]>(response);
  }, []);

  const load = () => {
    setLoading(true);
    void fetchReleaseData()
      .then(({ skillData, testData }) => {
        setError('');
        setSkills(skillData);
        setTests(testData);
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : '发布能力读取失败'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    let active = true;
    void fetchReleaseData()
      .then(({ skillData, testData }) => {
        if (!active) return;
        setError('');
        setSkills(skillData);
        setTests(testData);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : '发布能力读取失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchReleaseData, revision]);

  const activeRollbackSkillId = rollbackSkillId || skills[0]?.id || '';
  const activeTestSkillId = testSkillId || skills[0]?.id || '';

  useEffect(() => {
    let active = true;
    void fetchVersions(activeRollbackSkillId)
      .then(rows => {
        if (active) setVersions(rows);
      })
      .catch((caught: unknown) => {
        if (active) toast.error(caught instanceof Error ? caught.message : '版本读取失败');
      })
      .finally(() => {
        if (active) setVersionsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeRollbackSkillId, fetchVersions, revision]);

  async function rollback(version: SkillVersion) {
    const confirmed = window.confirm(`确认把 ${version.skillId} 回滚到 v${version.version}？当前正文会先由服务端保存快照。`);
    if (!confirmed) return;
    setBusy(version.id);
    try {
      const response = await fetch(`/api/skills/${version.skillId}/rollback`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ versionId: version.id }),
      });
      await responseJson<Skill>(response);
      onChanged();
      toast.success(`已回滚到 ${version.id}，回滚前正文已生成新快照`);
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : '版本回滚失败');
    } finally {
      setBusy('');
    }
  }

  async function createTest() {
    if (!activeTestSkillId) {
      toast.error('请选择 Skill');
      return;
    }
    setBusy('create-test');
    try {
      const response = await fetch('/api/ab-tests', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: testName,
          skillId: activeTestSkillId,
          variantA,
          variantB,
          allocation,
        }),
      });
      await responseJson<AbTestRecord>(response);
      onChanged();
      toast.success('A/B 测试草稿已保存');
    } catch (caught: unknown) {
      toast.error(caught instanceof Error ? caught.message : 'A/B 测试保存失败');
    } finally {
      setBusy('');
    }
  }

  return (
    <section className="ops-release-grid" aria-labelledby="release-title">
      <div className="panel" id="rollback">
        <div className="panel-title"><div><span className="ops-eyebrow">版本回滚</span><h2 id="release-title">从审计快照恢复生产 Skill</h2></div><History size={18} /></div>
        {loading ? <div className="ops-list-loading"><LoaderCircle className="animate-spin" size={18} />正在读取版本…</div> : error ? (
          <div className="ops-inline-panel-error" role="alert"><AlertTriangle size={16} /><span>{error}</span><button onClick={load} type="button">重试</button></div>
        ) : (
          <div className="section-body">
            <label htmlFor="rollback-skill">目标 Skill</label>
            <div className="ops-title-actions">
              <select id="rollback-skill" className="field" value={activeRollbackSkillId} onChange={event => { setVersions([]); setVersionsLoading(true); setRollbackSkillId(event.target.value); }}>
              {skills.map(skill => <option key={skill.id} value={skill.id}>{skill.name} · 当前 v{skill.version}</option>)}
              </select>
            </div>
            {versionsLoading ? <div className="ops-list-loading compact"><LoaderCircle className="animate-spin" size={17} />读取快照…</div> : versions.length === 0 ? (
              <div className="ops-empty-inline">该 Skill 暂无版本快照。</div>
            ) : (
              <div className="ops-version-list">
                {versions.slice(0, 8).map(version => (
                  <div key={version.id}>
                    <span><strong>v{version.version} · {version.changeNote}</strong><small>{formatDate(version.createdAt)} · {version.hash.slice(0, 12)}</small></span>
                    <Button disabled={busy === version.id} onClick={() => rollback(version)} variant="outline">
                      {busy === version.id ? <LoaderCircle className="animate-spin" size={14} /> : <RotateCcw size={14} />}回滚
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="panel" id="ab-tests">
        <div className="panel-title"><div><span className="ops-eyebrow">Prompt A/B</span><h2>保存测试假设和实验 variants</h2></div><GitBranch size={18} /></div>
        <div className="section-body ops-ab-form">
          <div><label htmlFor="ab-name">测试名称</label><input id="ab-name" className="field" value={testName} onChange={event => setTestName(event.target.value)} /></div>
          <div><label htmlFor="ab-skill">目标 Skill</label><select id="ab-skill" className="field" value={activeTestSkillId} onChange={event => setTestSkillId(event.target.value)}>{skills.map(skill => <option key={skill.id} value={skill.id}>{skill.name}</option>)}</select></div>
          <div><label htmlFor="variant-a">Variant A</label><input id="variant-a" className="field" value={variantA} onChange={event => setVariantA(event.target.value)} /></div>
          <div><label htmlFor="variant-b">Variant B</label><input id="variant-b" className="field" value={variantB} onChange={event => setVariantB(event.target.value)} /></div>
          <div><label htmlFor="allocation">B 流量比例（%）</label><input id="allocation" className="field" type="number" min={0} max={100} value={allocation} onChange={event => setAllocation(Number(event.target.value))} /></div>
          <Button disabled={busy === 'create-test' || !activeTestSkillId} onClick={createTest}>{busy === 'create-test' ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}保存 A/B 草稿</Button>
          <div className="ops-ab-list">
            {tests.length === 0 ? <div className="ops-empty-inline"><FlaskConical size={16} />暂无 A/B 测试。</div> : tests.map(test => (
              <article key={test.id}>
                <div><strong>{test.name}</strong><span className="ops-status pending">{test.status}</span></div>
                <p>{test.description}</p>
                <small>{test.skillId} · B 流量 {test.allocation}% · {formatDate(test.createdAt)}</small>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
