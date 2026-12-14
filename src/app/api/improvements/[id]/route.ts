import { opsErrorResponse } from '@/lib/ops/api-error';
import { updateImprovement } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return Response.json({
      data: await updateImprovement((await context.params).id, await request.json().catch(() => null)),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, '改进建议更新失败');
  }
}
