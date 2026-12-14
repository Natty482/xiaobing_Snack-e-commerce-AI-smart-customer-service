import { getEvalBatchForPolling } from '@/lib/eval/batch-runner';
import { evalErrorResponse } from '@/lib/eval/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const batch = await getEvalBatchForPolling((await context.params).id);
    if (!batch) {
      return Response.json({
        error: {
          code: 'BATCH_NOT_FOUND',
          message: 'EvalBatch 不存在',
        },
      }, { status: 404 });
    }
    return Response.json({ batch });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalBatch 读取失败');
  }
}
