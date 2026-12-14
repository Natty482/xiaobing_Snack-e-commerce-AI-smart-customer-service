import { opsErrorResponse } from '@/lib/ops/api-error';
import { generatePromptDraft } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return Response.json({
      data: await generatePromptDraft(await request.json().catch(() => null)),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, 'Prompt 草案生成失败');
  }
}
