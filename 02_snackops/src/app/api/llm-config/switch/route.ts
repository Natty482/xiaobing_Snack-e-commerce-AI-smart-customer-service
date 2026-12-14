import { LlmConfigError, setLlmSelection } from '@/lib/llm/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return Response.json({ data: await setLlmSelection(await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof LlmConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
    return Response.json({ error: { code: 'PROVIDER_SWITCH_FAILED', message: 'Provider 切换失败' } }, { status: 500 });
  }
}
