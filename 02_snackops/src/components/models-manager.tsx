'use client';

import { useState } from 'react';
import { CheckCircle2, FlaskConical, LoaderCircle, PlugZap, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

type ProviderView = {
  id: string;
  name: string;
  description: string;
  models: string[];
  configured: boolean;
  env: Array<{ key: string; present: boolean }>;
};

type LlmConfigView = {
  activeProvider: string;
  activeModel: string;
  persistedProvider: string;
  persistedModel: string;
  environmentOverride: boolean;
  providers: ProviderView[];
};

type ApiError = {
  error?: { code?: string; message?: string };
};

export function ModelsManager({ initialConfig }: { initialConfig: LlmConfigView }) {
  const [config, setConfig] = useState(initialConfig);
  const [selectedProvider, setSelectedProvider] = useState(initialConfig.activeProvider);
  const [selectedModel, setSelectedModel] = useState(initialConfig.activeModel);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const provider = config.providers.find(item => item.id === selectedProvider) ?? config.providers[0];
  const active = config.providers.find(item => item.id === config.activeProvider);

  function chooseProvider(next: ProviderView) {
    setSelectedProvider(next.id);
    setSelectedModel(next.models[0] || '');
    setError('');
    setSuccess('');
  }

  async function request(path: string, body: unknown) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const result = await response.json() as ApiError & { data?: LlmConfigView | { ok: boolean; provider: string; model: string; reply: string } };
    if (!response.ok) throw new Error(result.error?.message || result.error?.code || '请求失败');
    return result;
  }

  async function switchProvider() {
    setBusy('switch');
    setError('');
    setSuccess('');
    try {
      const result = await request('/api/llm-config/switch', { provider: selectedProvider, model: selectedModel });
      const next = result.data as LlmConfigView;
      setConfig(next);
      setSelectedModel(next.activeModel);
      setSuccess(`已切换到 ${next.activeProvider} / ${next.activeModel}，后续运行会使用新配置。`);
      toast.success('Provider 已切换');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Provider 切换失败';
      setError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  async function testProvider() {
    setBusy('test');
    setError('');
    setSuccess('');
    try {
      const result = await request('/api/llm-config/test', { provider: selectedProvider, model: selectedModel });
      const data = result.data as { provider: string; model: string; reply: string };
      setSuccess(`连接成功：${data.provider} / ${data.model}，返回“${data.reply}”。`);
      toast.success('Provider 连接测试成功');
    } catch (caught: unknown) {
      const message = caught instanceof Error ? caught.message : 'Provider 连接测试失败';
      setError(message);
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="models-layout">
      <section className={`runtime-banner ${active?.id === 'classroom-fixture' ? 'fixture' : ''}`}>
        <div><span className="runtime-icon">{active?.configured ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}</span><div><strong>当前运行模式：{config.activeProvider} / {config.activeModel}</strong><p>{active?.configured ? active.description : '当前 Provider 配置不完整，Agent 运行会返回结构化错误。'}</p></div></div>
        {config.activeProvider === 'classroom-fixture' && <span className="state-label enabled">演示稳定模式</span>}
        {config.environmentOverride && <span className="state-label">环境变量强制覆盖</span>}
      </section>

      <div className="model-provider-grid">
        {config.providers.map(item => (
          <button className={`panel provider-card ${selectedProvider === item.id ? 'selected' : ''}`} key={item.id} onClick={() => chooseProvider(item)} type="button">
            <div className="provider-card-head"><PlugZap size={17} /><strong>{item.name}</strong><span className={`state-label ${item.configured ? 'enabled' : ''}`}>{item.configured ? '已配置' : '配置缺失'}</span></div>
            <p>{item.description}</p>
            <div className="provider-models">{item.models.length ? item.models.map(model => <span key={model}>{model}</span>) : <span>未发现模型</span>}</div>
            <div className="env-statuses">{item.env.length ? item.env.map(env => <span className={env.present ? 'present' : ''} key={env.key}>{env.present ? '已设置' : '未设置'} · {env.key}</span>) : <span className="present">无需密钥</span>}</div>
          </button>
        ))}
      </div>

      <section className="panel">
        <div className="panel-title"><div><h2>Provider 配置</h2><p className="help">密钥只从服务端环境变量读取，页面和 API 不返回原文。</p></div><span className="text-xs">当前：{config.activeProvider}</span></div>
        <div className="section-body model-config-form">
          <div><label>Provider</label><input className="field" readOnly value={provider?.name || ''} /></div>
          <div>
            <label htmlFor="model-select">默认模型</label>
            <select id="model-select" className="field" value={selectedModel} onChange={event => setSelectedModel(event.target.value)}>
              {provider?.models.map(model => <option key={model} value={model}>{model}</option>)}
            </select>
          </div>
          <div className="model-actions">
            <Button disabled={busy !== '' || !provider?.configured || !selectedModel} onClick={switchProvider}>
              {busy === 'switch' ? <LoaderCircle className="animate-spin" size={15} /> : <PlugZap size={15} />}切换 Provider
            </Button>
            <Button disabled={busy !== '' || !provider?.configured || !selectedModel} onClick={testProvider} variant="outline">
              {busy === 'test' ? <LoaderCircle className="animate-spin" size={15} /> : <FlaskConical size={15} />}测试连接
            </Button>
          </div>
        </div>
        {error && <div className="notice model-feedback" role="alert"><ShieldAlert size={15} /><span><strong>{error}</strong><small>请检查环境变量，或切换到 classroom-fixture 演示稳定模式。</small></span></div>}
        {success && <div className="notice model-feedback success" role="status"><CheckCircle2 size={15} /><span><strong>{success}</strong></span></div>}
      </section>
    </div>
  );
}
