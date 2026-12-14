import { getRun } from '@/lib/agent/run-store';
import { evalErrorResponse } from '@/lib/eval/api-error';
import { scoreEvalCase } from '@/lib/eval/scorer';
import { getEvalCase } from '@/lib/eval/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const caseId = body && typeof body === 'object' && 'caseId' in body ? String(body.caseId || '') : '';
    const runId = body && typeof body === 'object' && 'runId' in body ? String(body.runId || '') : '';
    if (!caseId || !runId) return Response.json({ error: 'caseId 和 runId 必填' }, { status: 400 });
    const [evalCase, run] = await Promise.all([getEvalCase(caseId), getRun(runId)]);
    if (!evalCase) return Response.json({ error: 'EvalCase 不存在' }, { status: 404 });
    if (!run) return Response.json({ error: '运行记录不存在' }, { status: 404 });
    return Response.json({ data: scoreEvalCase({ evalCase, run }), run });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'Eval 评分失败');
  }
}
