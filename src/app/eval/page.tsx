import type { Metadata } from 'next';
import { EvalManager } from '@/components/eval-manager';

export const metadata: Metadata = { title: 'Eval 评测 · SnackOps' };
export const dynamic = 'force-dynamic';

export default function EvalPage() {
  return (
    <>
      <div className="page-title eval-page-title">
        <div><h1>Eval 评测中心</h1><p>用例、真实 Agent Trace 与确定性评分共用一条执行链路。</p></div>
        <span className="status">Rule-based Scorer</span>
      </div>
      <EvalManager/>
    </>
  );
}
