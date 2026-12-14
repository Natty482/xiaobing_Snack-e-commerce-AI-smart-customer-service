'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Handshake, LoaderCircle, MessageSquareText, RotateCcw, SearchCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

export function RunActions({ runId }: { runId: string }) {
  const [reason, setReason] = useState('客户风险或信息不足，需要人工复核');
  const [note, setNote] = useState('需复核风险判断和最终回复');
  const [busy, setBusy] = useState('');
  const [explanation, setExplanation] = useState('');
  const router = useRouter();

  async function request(path: string, body: unknown) {
    const response = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json() as { data?: Record<string, unknown>; error?: string | { message?: string } };
    if (!response.ok) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || '操作失败');
    }
    return result;
  }

  async function retry() {
    setBusy('retry');
    try {
      const result = await request('/api/run/retry', { runId });
      const id = result.data?.id;
      if (typeof id !== 'string') throw new Error('重试未返回运行记录');
      toast.success('已创建重试运行');
      router.push(`/runs/${id}`);
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : '重试失败'); }
    finally { setBusy(''); }
  }

  async function handoff() {
    setBusy('handoff');
    try {
      await request(`/api/runs/${runId}/handoff`, { reason });
      toast.success('已标记人工接管');
      router.refresh();
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : '接管失败'); }
    finally { setBusy(''); }
  }

  async function annotate() {
    setBusy('annotate');
    try {
      await request(`/api/runs/${runId}/annotate`, { note, label: '人工复核' });
      toast.success('标注已保存');
      router.refresh();
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : '标注失败'); }
    finally { setBusy(''); }
  }

  async function explain() {
    setBusy('explain');
    try {
      const result = await request('/api/explain', { runId });
      setExplanation(String(result.data?.explanation || ''));
    } catch (error: unknown) { toast.error(error instanceof Error ? error.message : '解释失败'); }
    finally { setBusy(''); }
  }

  return <section className="panel run-actions">
    <div className="panel-title"><h2>运行操作</h2><span className="help">所有操作都会写入服务端状态</span></div>
    <div className="run-action-grid">
      <div><label>接管原因</label><input className="field" value={reason} onChange={event => setReason(event.target.value)} /><Button disabled={busy === 'handoff'} onClick={handoff} variant="outline"><Handshake size={15} />人工接管</Button></div>
      <div><label>标注</label><input className="field" value={note} onChange={event => setNote(event.target.value)} /><Button disabled={busy === 'annotate'} onClick={annotate} variant="outline"><MessageSquareText size={15} />保存标注</Button></div>
      <div><label>重新执行</label><p className="help">使用当前启用的 Skill 和 Tool 创建一条新运行。</p><Button disabled={busy === 'retry'} onClick={retry}><RotateCcw size={15} />重试一次</Button></div>
      <div><label>审计解释</label><p className="help">解释计划、步骤和风险结论。</p><Button disabled={busy === 'explain'} onClick={explain} variant="outline">{busy === 'explain' ? <LoaderCircle className="animate-spin" size={15} /> : <SearchCheck size={15} />}解释运行</Button></div>
    </div>
    {explanation && <div className="notice"><strong>解释：</strong>{explanation}</div>}
  </section>;
}
