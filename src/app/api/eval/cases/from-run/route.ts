import { evalErrorResponse } from '@/lib/eval/api-error';
import { createEvalCaseFromRun } from '@/lib/eval/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const runId = body && typeof body === 'object' && 'runId' in body ? String(body.runId || '') : '';
    if (!runId) {
      return Response.json({ error: '请选择运行记录' }, { status: 400 });
    }
    return Response.json(
      { data: await createEvalCaseFromRun(runId) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return evalErrorResponse(error, '从 Run 创建 EvalCase 失败');
  }
}
