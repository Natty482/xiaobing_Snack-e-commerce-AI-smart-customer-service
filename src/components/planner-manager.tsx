'use client';

import { useState } from 'react';
import { CheckCircle2, FlaskConical, LoaderCircle, Save, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { AgentPlan, MandatoryCapability, PlanValidation } from '@/lib/agent/types';

type PlannerConfig = {
  id: string;
  name: string;
  version: string;
  prompt: string;
  allowedSkills: string[];
  allowedTools: string[];
  mandatoryCapabilities: MandatoryCapability[];
};

type PlannerVersion = PlannerConfig & {
  snapshotId: string;
  plannerId: string;
  createdAt: string;
  changeNote: string;
  hash: string;
};

type CapabilityOption = { id: string; name: string };

const capabilities: MandatoryCapability[] = ['recommendation', 'pricing', 'order', 'logistics', 'risk', 'response'];

export function PlannerManager({
  initialConfig,
  initialVersions,
  availableSkills,
  availableTools,
}: {
  initialConfig: PlannerConfig;
  initialVersions: PlannerVersion[];
  availableSkills: CapabilityOption[];
  availableTools: CapabilityOption[];
}) {
  const [config, setConfig] = useState(initialConfig);
  const [versions, setVersions] = useState(initialVersions);
  const [prompt, setPrompt] = useState(initialConfig.prompt);
  const [version, setVersion] = useState(initialConfig.version);
  const [allowedSkills, setAllowedSkills] = useState(initialConfig.allowedSkills);
  const [allowedTools, setAllowedTools] = useState(initialConfig.allowedTools);
  const [mandatory, setMandatory] = useState<MandatoryCapability[]>(initialConfig.mandatoryCapabilities);
  const [changeNote, setChangeNote] = useState('调整 Planner 能力范围');
  const [question, setQuestion] = useState('推荐一个适合办公室分享的坚果零食');
  const [plan, setPlan] = useState<AgentPlan | null>(null);
  const [validation, setValidation] = useState<PlanValidation | null>(null);
  const [previewProvider, setPreviewProvider] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function toggle<T extends string>(rows: T[], id: T, setter: (rows: T[]) => void) {
    setter(rows.includes(id) ? rows.filter(item => item !== id) : [...rows, id]);
  }

  async function save() {
    setBusy('save');
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/planner', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt, version, allowedSkills, allowedTools, mandatoryCapabilities: mandatory, changeNote }),
      });
      const result = await response.json() as {
        data?: PlannerConfig & { versions: PlannerVersion[] };
        error?: { message?: string };
      };
      if (!response.ok || !result.data) throw new Error(result.error?.message || 'Planner 配置保存失败');
      const { versions: nextVersions, ...nextConfig } = result.data;
      setConfig(nextConfig);
      setVersions(nextVersions);
      setSuccess('Planner 配置已保存，修改前版本快照已保留。');
      toast.success('Planner 配置已保存');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Planner 配置保存失败';
      setError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  async function preview() {
    setBusy('preview');
    setError('');
    setSuccess('');
    setPlan(null);
    setValidation(null);
    try {
      const response = await fetch('/api/planner/preview', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question, mandatoryCapabilities: mandatory }),
      });
      const result = await response.json() as {
        data?: { provider: { provider: string; model: string }; plan: AgentPlan; validation: PlanValidation };
        error?: { message?: string };
      };
      if (!response.ok || !result.data) throw new Error(result.error?.message || 'Planner 预览失败');
      setPlan(result.data.plan);
      setValidation(result.data.validation);
      setPreviewProvider(`${result.data.provider.provider} / ${result.data.provider.model}`);
      toast.success(result.data.validation.valid ? 'Planner 计划校验通过' : 'Planner 计划存在校验错误');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Planner 预览失败';
      setError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="planner-layout">
      <section className="panel planner-config-panel">
        <div className="panel-title"><div><h2>{config.name}</h2><p className="help">持久化版本 v{config.version}</p></div><span className="state-label enabled">{availableSkills.length} Skill · {availableTools.length} Tool</span></div>
        <div className="section-body">
          <div className="planner-meta-row"><label>版本<input className="field" value={version} onChange={event => setVersion(event.target.value)} /></label><label>Change Note<input className="field" value={changeNote} onChange={event => setChangeNote(event.target.value)} /></label></div>
          <label htmlFor="planner-prompt">Planner Prompt</label>
          <textarea id="planner-prompt" className="field prompt-editor" value={prompt} onChange={event => setPrompt(event.target.value)} />
          <div className="planner-columns">
            <div>
              <label>允许的 Skill</label>
              <div className="capability-checks">{availableSkills.map(item => <label key={item.id}><input type="checkbox" checked={allowedSkills.includes(item.id)} onChange={() => toggle(allowedSkills, item.id, setAllowedSkills)} /><span><strong>{item.name}</strong><small>{item.id}</small></span></label>)}</div>
            </div>
            <div>
              <label>允许的 Tool</label>
              <div className="capability-checks">{availableTools.map(item => <label key={item.id}><input type="checkbox" checked={allowedTools.includes(item.id)} onChange={() => toggle(allowedTools, item.id, setAllowedTools)} /><span><strong>{item.name}</strong><small>{item.id}</small></span></label>)}</div>
            </div>
          </div>
          <label>Mandatory Capabilities</label>
          <div className="mandatory-checks">{capabilities.map(item => <label key={item}><input type="checkbox" checked={mandatory.includes(item)} onChange={() => toggle(mandatory, item, setMandatory)} />{item}</label>)}</div>
          <div className="editor-actions"><Button disabled={busy === 'save'} onClick={save}>{busy === 'save' ? <LoaderCircle className="animate-spin" size={15} /> : <Save size={15} />}保存配置</Button></div>
        </div>
      </section>

      <section className="panel planner-preview">
        <div className="panel-title"><h2>Plan 预览</h2><span className="help">{previewProvider || '保存后按当前服务端配置预览'}</span></div>
        <div className="section-body">
          <label htmlFor="planner-question">测试问题</label>
          <textarea id="planner-question" className="field" rows={3} value={question} onChange={event => setQuestion(event.target.value)} />
          <Button className="mt-3" disabled={busy === 'preview'} onClick={preview}>{busy === 'preview' ? <LoaderCircle className="animate-spin" size={15} /> : <FlaskConical size={15} />}预览计划</Button>
          {error && <div className="notice" role="alert"><ShieldAlert size={14} />{error}</div>}
          {success && <div className="notice success" role="status"><CheckCircle2 size={14} />{success}</div>}
          {plan && <div className="plan-grid planner-result">
            <div><small>selectedSkills</small><p>{plan.selectedSkills.join(' · ') || '无'}</p></div>
            <div><small>selectedTools</small><p>{plan.selectedTools.join(' · ') || '无'}</p></div>
            <div><small>mandatoryCapabilities</small><p>{plan.mandatoryCapabilities.join(' · ')}</p></div>
            <div><small>校验</small><p className={validation?.valid ? 'text-green-700' : 'text-red-700'}>{validation?.valid ? '通过' : '非法'}</p></div>
            <p className="plan-reasoning">{plan.reasoning}</p>
            {validation?.errors.map(item => <p className="notice" key={`${item.code}-${item.capabilityId}`}>{item.message}</p>)}
          </div>}
        </div>
      </section>

      <section className="panel planner-versions">
        <div className="panel-title"><h2>Planner 版本</h2><span className="help">{versions.length} 个快照</span></div>
        {versions.length ? versions.map(item => <details key={item.snapshotId}><summary><strong>v{item.version} · {item.changeNote}</strong><small>{item.createdAt.replace('T', ' ').slice(0, 16)} UTC · {item.hash.slice(0, 12)}</small></summary><pre className="code-block compact">{item.prompt}</pre></details>) : <div className="empty">保存配置后显示版本快照。</div>}
      </section>
    </div>
  );
}
