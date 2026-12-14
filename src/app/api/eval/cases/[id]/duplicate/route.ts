import { evalErrorResponse } from '@/lib/eval/api-error';
import { duplicateEvalCase } from '@/lib/eval/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return Response.json(
      { data: await duplicateEvalCase((await context.params).id) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalCase 复制失败');
  }
}
