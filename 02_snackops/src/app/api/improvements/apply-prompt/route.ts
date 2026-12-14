import { opsErrorResponse } from '@/lib/ops/api-error';
import { applyPromptDraft } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return Response.json({
      data: await applyPromptDraft(await request.json().catch(() => null)),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, 'Prompt 改进应用失败');
  }
}
