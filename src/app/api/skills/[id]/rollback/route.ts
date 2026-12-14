import { opsErrorResponse } from '@/lib/ops/api-error';
import { rollbackSkill } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return Response.json({
      data: await rollbackSkill(
        (await context.params).id,
        await request.json().catch(() => null),
      ),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, 'Skill 版本回滚失败');
  }
}
