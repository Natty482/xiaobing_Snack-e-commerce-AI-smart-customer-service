import { evalErrorResponse } from '@/lib/eval/api-error';
import { deleteEvalCase, updateEvalCase } from '@/lib/eval/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return Response.json({
      data: await updateEvalCase((await context.params).id, await request.json().catch(() => null)),
    });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalCase 更新失败');
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return Response.json({ data: await deleteEvalCase((await context.params).id) });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalCase 删除失败');
  }
}
