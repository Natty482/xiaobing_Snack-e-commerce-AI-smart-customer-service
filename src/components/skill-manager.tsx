'use client';

import { useState } from 'react';
import { BookOpen, GitCompare, History, LoaderCircle, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { DiffLine } from '@/lib/text-diff';
import type { Skill, SkillVersion } from '@/lib/registry-types';

type VersionPayload = {
  data: SkillVersion[];
};

type DiffPayload = {
  data: {
    hasChanges: boolean;
    lines: DiffLine[];
  };
};

export function SkillManager({
  initialSkills,
  initialVersions,
}: {
  initialSkills: Skill[];
  initialVersions: Record<string, SkillVersion[]>;
}) {
  const [skills, setSkills] = useState(initialSkills);
  const [selectedId, setSelectedId] = useState(initialSkills[0]?.id ?? '');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [draft, setDraft] = useState(initialSkills[0]?.systemPrompt ?? '');
  const [draftVersion, setDraftVersion] = useState(initialSkills[0]?.version ?? '1.0.0');
  const [changeNote, setChangeNote] = useState('完善业务规则');
  const [versionsBySkill, setVersionsBySkill] = useState<Record<string, SkillVersion[]>>(initialVersions);
  const [diff, setDiff] = useState<DiffLine[]>([]);
  const [snapshot, setSnapshot] = useState<SkillVersion | null>(null);
  const [busy, setBusy] = useState('');

  const selected = skills.find(skill => skill.id === selectedId) ?? skills[0];
  const versions = versionsBySkill[selected?.id] ?? [];
  const filteredSkills = skills.filter(skill =>
    statusFilter === 'all' || (statusFilter === 'enabled' ? skill.enabled : !skill.enabled),
  );
  const selectionVisible = filteredSkills.some(skill => skill.id === selected?.id);

  async function loadVersions(skillId: string) {
    const response = await fetch(`/api/skills/${skillId}/versions`, { cache: 'no-store' });
    const result = await response.json() as VersionPayload & { error?: string };
    if (!response.ok) throw new Error(result.error || '版本读取失败');
    setVersionsBySkill(current => ({ ...current, [skillId]: result.data }));
  }

  function selectSkill(skill: Skill) {
    setSelectedId(skill.id);
    setDraft(skill.systemPrompt);
    setDraftVersion(skill.version);
    setDiff([]);
    setSnapshot(null);
  }

  async function toggleSkill(skill: Skill) {
    setBusy(`toggle-${skill.id}`);
    try {
      const response = await fetch(`/api/skills/${skill.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: !skill.enabled }),
      });
      const result = await response.json() as { data?: Skill; error?: string };
      if (!response.ok || !result.data) throw new Error(result.error || '状态保存失败');
      setSkills(rows => rows.map(row => row.id === skill.id ? result.data! : row));
      toast.success(result.data.enabled ? 'Skill 已启用' : 'Skill 已停用');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : '状态保存失败');
    } finally {
      setBusy('');
    }
  }

  async function saveSkill() {
    if (!selected) return;
    setBusy('save');
    try {
      const response = await fetch(`/api/skills/${selected.id}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ content: draft, version: draftVersion, changeNote }),
      });
      const result = await response.json() as { data?: Skill; error?: string };
      if (!response.ok || !result.data) throw new Error(result.error || '保存失败');
      setSkills(rows => rows.map(row => row.id === selected.id ? result.data! : row));
      await loadVersions(selected.id);
      toast.success('Skill 已保存，修改前快照已保留');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : '保存失败');
    } finally {
      setBusy('');
    }
  }

  async function saveVersion() {
    if (!selected) return;
    setBusy('version');
    try {
      const response = await fetch(`/api/skills/${selected.id}/versions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ changeNote }),
      });
      const result = await response.json() as { data?: SkillVersion; error?: string };
      if (!response.ok || !result.data) throw new Error(result.error || '版本保存失败');
      await loadVersions(selected.id);
      toast.success(`已保存版本快照 ${result.data.hash.slice(0, 8)}`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : '版本保存失败');
    } finally {
      setBusy('');
    }
  }

  async function showSnapshot(versionId: string) {
    if (!selected) return;
    setBusy(`snapshot-${versionId}`);
    try {
      const response = await fetch(`/api/skills/${selected.id}/versions/${versionId}`, { cache: 'no-store' });
      const result = await response.json() as { data?: SkillVersion; error?: string };
      if (!response.ok || !result.data) throw new Error(result.error || '快照读取失败');
      setSnapshot(result.data);
      setDiff([]);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : '快照读取失败');
    } finally {
      setBusy('');
    }
  }

  async function showDiff(versionId: string) {
    if (!selected) return;
    setBusy(`diff-${versionId}`);
    try {
      const response = await fetch(`/api/skills/${selected.id}/diff?from=${encodeURIComponent(versionId)}&to=current`, { cache: 'no-store' });
      const result = await response.json() as DiffPayload & { error?: string };
      if (!response.ok) throw new Error(result.error || 'Diff 生成失败');
      setDiff(result.data.lines);
      setSnapshot(null);
      if (!result.data.hasChanges) toast.info('当前内容与该快照一致');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Diff 生成失败');
    } finally {
      setBusy('');
    }
  }

  if (!selected) return <div className="empty">暂无 Skill。</div>;

  return (
    <div className="registry-layout">
      <aside className="panel registry-list" aria-label="Skill 列表">
        <div className="registry-list-head">
          <BookOpen size={17} />
          <span>{skills.length} 个 Skill</span>
        </div>
        <div className="registry-filter" role="group" aria-label="按启用状态筛选">
          {([
            ['all', '全部'],
            ['enabled', '已启用'],
            ['disabled', '已停用'],
          ] as const).map(([value, label]) => (
            <button className={statusFilter === value ? 'active' : ''} key={value} onClick={() => setStatusFilter(value)} type="button">{label}</button>
          ))}
        </div>
        {filteredSkills.map(skill => (
          <button
            className={`registry-item ${selected.id === skill.id ? 'selected' : ''}`}
            key={skill.id}
            onClick={() => selectSkill(skill)}
            type="button"
          >
            <span>
              <strong>{skill.name}</strong>
              <small>{skill.id} · v{skill.version}</small>
            </span>
            <span className={`state-label ${skill.enabled ? 'enabled' : ''}`}>{skill.enabled ? '已启用' : '已停用'}</span>
          </button>
        ))}
        {filteredSkills.length === 0 && <div className="empty compact-empty">没有符合筛选条件的 Skill。<button onClick={() => setStatusFilter('all')} type="button">查看全部</button></div>}
      </aside>

      <section className={`registry-main ${selectionVisible ? '' : 'filtered-empty'}`}>
        {!selectionVisible && <div className="panel filtered-editor-empty"><div className="empty">当前筛选没有可编辑的 Skill。<button onClick={() => setStatusFilter('all')} type="button">查看全部 Skill</button></div></div>}
        <div className="panel skill-editor">
          <div className="panel-title">
            <div>
              <h2>{selected.name}</h2>
              <p className="help">{selected.description}</p>
            </div>
            <Button variant="outline" disabled={busy === `toggle-${selected.id}`} onClick={() => toggleSkill(selected)}>
              {busy === `toggle-${selected.id}` ? <LoaderCircle className="animate-spin" size={15} /> : <ShieldCheck size={15} />}
              {selected.enabled ? '停用' : '启用'}
            </Button>
          </div>
          <div className="section-body">
            <div className="skill-meta">
              <label>模型<input className="field" readOnly value={selected.model} /></label>
              <label>版本<input className="field" value={draftVersion} onChange={event => setDraftVersion(event.target.value)} /></label>
              <span><strong>{selected.temperature}</strong><small>temperature</small></span>
              <span><strong>{selected.maxTokens}</strong><small>max tokens</small></span>
            </div>
            <p className="skill-tools">依赖工具：{selected.requiredTools.length ? selected.requiredTools.join(' · ') : '无'}　文件：{selected.filePath}</p>
            <label htmlFor="skill-content">System prompt</label>
            <textarea id="skill-content" className="field prompt-editor" value={draft} onChange={event => setDraft(event.target.value)} />
            <div className="editor-actions">
              <input aria-label="版本说明" className="field max-w-80" value={changeNote} onChange={event => setChangeNote(event.target.value)} />
              <Button disabled={busy === 'version'} variant="outline" onClick={saveVersion}>
                {busy === 'version' ? <LoaderCircle className="animate-spin" size={15} /> : <History size={15} />}
                保存版本
              </Button>
              <Button disabled={busy === 'save'} onClick={saveSkill}>
                {busy === 'save' ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}
                保存修改
              </Button>
            </div>
          </div>
        </div>

        <div className="panel version-panel">
          <div className="panel-title"><h2>版本历史</h2><span className="help">{versions.length} 个快照</span></div>
          {versions.length === 0 ? <div className="empty">保存版本或修改 Skill 后，这里会出现审计快照。</div> : (
            <div className="version-list">
              {versions.map(version => (
                <div className="version-row" key={version.id}>
                  <div>
                    <strong>v{version.version} · {version.changeNote}</strong>
                    <small>{version.createdAt.replace('T', ' ').slice(0, 16)} UTC · {version.hash.slice(0, 12)}</small>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => showSnapshot(version.id)}>查看</Button>
                    <Button variant="outline" onClick={() => showDiff(version.id)}><GitCompare size={14} /> Diff</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {(snapshot || diff.length > 0) && (
          <div className="panel audit-panel">
            <div className="panel-title"><h2>{snapshot ? `快照 v${snapshot.version}` : '与当前版本的变化'}</h2></div>
            {snapshot ? <pre className="code-block">{snapshot.content}</pre> : (
              <div className="diff-list">
                {diff.map((line, index) => (
                  <div className={`diff-line ${line.type}`} key={`${line.oldLine}-${line.newLine}-${index}`}>
                    <span>{line.oldLine ?? '·'}</span>
                    <span>{line.newLine ?? '·'}</span>
                    <code>{line.type === 'add' ? '+ ' : line.type === 'remove' ? '- ' : '  '}{line.text}</code>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
