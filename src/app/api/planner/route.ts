import { getPlannerManagementState, PlannerConfigError, updatePlannerConfig } from '@/lib/agent/planner-config';
import { ProviderConfigError } from '@/lib/llm/provider';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const state = await getPlannerManagementState();
  return Response.json({ data: { ...state.config, versions: state.versions, availableSkills: state.availableSkills, availableTools: state.availableTools } });
}

export async function PUT(request: Request) {
  try {
    const state = await updatePlannerConfig(await request.json().catch(() => null));
    return Response.json({ data: { ...state.config, versions: state.versions, availableSkills: state.availableSkills, availableTools: state.availableTools } });
  } catch (error: unknown) {
    if (error instanceof PlannerConfigError) {
      return Response.json({ error: { code: 'PLANNER_CONFIG_INVALID', message: error.message } }, { status: error.status });
    }
    if (error instanceof ProviderConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    }
    return Response.json({ error: { code: 'PLANNER_CONFIG_SAVE_FAILED', message: 'Planner 配置保存失败' } }, { status: 500 });
  }
}
