import { getPublicLlmConfig, LlmConfigError, setLlmSelection } from '@/lib/llm/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json({ data: await getPublicLlmConfig() });
}

export async function PUT(request: Request) {
  try {
    return Response.json({ data: await setLlmSelection(await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof LlmConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
    return Response.json({ error: { code: 'LLM_CONFIG_UPDATE_FAILED', message: 'LLM 配置保存失败' } }, { status: 500 });
  }
}
