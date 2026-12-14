'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Play, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
export function RunForm() {
  const [question,setQuestion] = useState('坚果礼盒什么时候发货？');
  const [busy,setBusy] = useState(false);
  const [answer,setAnswer] = useState('');
  const [error,setError] = useState('');
  const router = useRouter();
  async function run(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setAnswer('');
    try {
      const response = await fetch('/api/runs',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '运行失败');
      setAnswer(result.data.description); toast.success('运行完成，记录已保存'); router.refresh();
    } catch(error: unknown) { const message = error instanceof Error ? error.message : '运行失败'; setError(message); toast.error(message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={run}><label htmlFor="question">客户咨询</label><textarea id="question" className="field" rows={3} minLength={2} maxLength={500} required value={question} onChange={event=>setQuestion(event.target.value)}/><div className="mt-4 flex items-center justify-between gap-3"><span className="help">本地 FAQ 匹配 · 不调用模型</span><Button disabled={busy} type="submit">{busy ? <LoaderCircle size={15} className="animate-spin"/> : <Play size={15}/>} {busy ? '运行中' : error ? '重试' : '运行'}</Button></div>{error && <p role="alert" className="notice">{error}</p>}{answer && <div role="status" className="notice">{answer}</div>}<div className="steps"><span>01 识别意图</span><span>02 查询知识</span><span>03 答复 / 转人工</span></div></form>;
}
