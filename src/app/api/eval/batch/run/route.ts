import { createAndQueueEvalBatch } from '@/lib/eval/batch-runner';
import { evalErrorResponse } from '@/lib/eval/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const raw = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    const requestId = request.headers.get('x-idempotency-key') || raw.requestId;
    const batch = await createAndQueueEvalBatch({
      ...raw,
      requestId,
    });
    return Response.json({ batchId: batch.id, batch }, { status: 202 });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalBatch 创建失败');
  }
}
