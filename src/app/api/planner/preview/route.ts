import { PlannerConfigError, previewPlanner } from '@/lib/agent/planner-config';
import { ProviderConfigError } from '@/lib/llm/provider';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return Response.json({ data: await previewPlanner(await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof PlannerConfigError) {
      return Response.json({ error: { code: 'PLANNER_PREVIEW_INVALID', message: error.message } }, { status: error.status });
    }
    if (error instanceof ProviderConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    }
    return Response.json({ error: { code: 'PLANNER_PREVIEW_FAILED', message: 'Planner 预览失败' } }, { status: 500 });
  }
}
