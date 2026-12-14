'use client';

import { useState } from 'react';
import { Braces, LoaderCircle, Play, Power, TerminalSquare } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { ToolDefinition } from '@/lib/registry-types';

const examples: Record<string, unknown> = {
  query_products: { query: '坚果', limit: 5 },
  query_activities: { productId: 'products-1', date: '2026-12-11', activeOnly: true },
  query_coupons: { productId: 'products-1', orderAmount: 120 },
  calculate_price: { items: [{ productId: 'products-1', quantity: 3 }], activityId: 'activities-1' },
  query_orders: { orderNo: 'SN20261211001' },
  query_logistics: { orderNo: 'SN20261211001' },
};

export function ToolManager({ initialTools }: { initialTools: ToolDefinition[] }) {
  const [tools, setTools] = useState(initialTools);
  const [selectedId, setSelectedId] = useState(initialTools[0]?.id ?? '');
  const [input, setInput] = useState(JSON.stringify(examples[initialTools[0]?.id] ?? {}, null, 2));
  const [output, setOutput] = useState('');
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [busy, setBusy] = useState('');

  const selected = tools.find(tool => tool.id === selectedId) ?? tools[0];

  function selectTool(tool: ToolDefinition) {
    setSelectedId(tool.id);
    setInput(JSON.stringify(examples[tool.id] ?? {}, null, 2));
    setOutput('');
    setDurationMs(null);
  }

  async function toggleTool(tool: ToolDefinition) {
    setBusy(`toggle-${tool.id}`);
    try {
      const response = await fetch(`/api/tools/${tool.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled: !tool.enabled }),
      });
      const result = await response.json() as { data?: ToolDefinition; error?: string | { message?: string } };
      if (!response.ok || !result.data) {
        const message = typeof result.error === 'string' ? result.error : result.error?.message;
        throw new Error(message || 'Tool 状态保存失败');
      }
      setTools(rows => rows.map(row => row.id === tool.id ? result.data! : row));
      toast.success(result.data.enabled ? 'Tool 已启用' : 'Tool 已停用');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Tool 状态保存失败');
    } finally {
      setBusy('');
    }
  }

  async function runTool() {
    if (!selected) return;
    setBusy('run');
    setOutput('');
    setDurationMs(null);
    try {
      const parsed: unknown = JSON.parse(input);
      const response = await fetch(`/api/tools/${selected.id}/test`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const result = await response.json() as {
        data?: unknown;
        meta?: unknown;
        durationMs?: number;
        error?: string | { code?: string; message?: string };
      };
      setOutput(JSON.stringify(result, null, 2));
      setDurationMs(result.durationMs ?? null);
      if (!response.ok) {
        const message = typeof result.error === 'string' ? result.error : result.error?.message;
        toast.error(message || 'Tool 测试失败');
        return;
      }
      if (typeof result.durationMs !== 'number') throw new Error('服务端未返回真实耗时');
      toast.success('Tool 测试完成');
    } catch (error: unknown) {
      const message = error instanceof SyntaxError ? '测试输入不是有效 JSON' : error instanceof Error ? error.message : 'Tool 测试失败';
      setOutput(JSON.stringify({ error: message }, null, 2));
      toast.error(message);
    } finally {
      setBusy('');
    }
  }

  if (!selected) return <div className="empty">暂无 Tool。</div>;

  return (
    <div className="registry-layout">
      <aside className="panel registry-list" aria-label="Tool 列表">
        <div className="registry-list-head"><TerminalSquare size={17} /><span>{tools.length} 个 Tool</span></div>
        {tools.map(tool => (
          <button
            className={`registry-item ${selected.id === tool.id ? 'selected' : ''}`}
            key={tool.id}
            onClick={() => selectTool(tool)}
            type="button"
          >
            <span><strong>{tool.name}</strong><small>{tool.id}</small></span>
            <span className={`state-label ${tool.enabled ? 'enabled' : ''}`}>{tool.enabled ? '已启用' : '已停用'}</span>
          </button>
        ))}
      </aside>

      <section className="registry-main">
        <div className="panel tool-detail">
          <div className="panel-title">
            <div><h2>{selected.name}</h2><p className="help">{selected.description}</p></div>
            <Button variant="outline" disabled={busy === `toggle-${selected.id}`} onClick={() => toggleTool(selected)}>
              {busy === `toggle-${selected.id}` ? <LoaderCircle className="animate-spin" size={15} /> : <Power size={15} />}
              {selected.enabled ? '停用' : '启用'}
            </Button>
          </div>
          <div className="section-body">
            <p className="skill-tools">数据源：{selected.source}　可测试：{selected.testable ? '是' : '否'}</p>
            <div className="schema-grid">
              <div>
                <h3><Braces size={15} /> 输入 Schema</h3>
                <pre className="code-block compact">{JSON.stringify(selected.inputSchema, null, 2)}</pre>
              </div>
              <div>
                <h3><Braces size={15} /> 输出 Schema</h3>
                <pre className="code-block compact">{JSON.stringify(selected.outputSchema, null, 2)}</pre>
              </div>
              <div>
                <h3><Braces size={15} /> 输出示例</h3>
                <pre className="code-block compact">{JSON.stringify(selected.outputExample, null, 2)}</pre>
              </div>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-title"><h2>单项测试</h2><span className="help">读取服务端真实 JSON</span></div>
          <div className="section-body tool-console">
            <div>
              <label htmlFor="tool-input">输入 JSON</label>
              <textarea id="tool-input" className="field code-field" value={input} onChange={event => setInput(event.target.value)} />
              <Button className="mt-3" disabled={busy === 'run' || !selected.enabled} onClick={runTool}>
                {busy === 'run' ? <LoaderCircle className="animate-spin" size={15} /> : <Play size={15} />}
                运行测试
              </Button>
              {!selected.enabled && <p className="notice">Tool 已停用，请先启用后再测试。</p>}
            </div>
            <div>
              <label>执行结果 {durationMs !== null ? <span className="help">· 服务端耗时 {durationMs}ms</span> : null}</label>
              {output ? <pre className="code-block compact">{output}</pre> : <div className="console-empty">运行后在此显示 data 与执行元信息。</div>}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
