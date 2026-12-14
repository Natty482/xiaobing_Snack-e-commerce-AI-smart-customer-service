import { LlmConfigError, testLlmSelection } from '@/lib/llm/config';
import { ProviderConfigError } from '@/lib/llm/provider';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    return Response.json({ data: await testLlmSelection(await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof LlmConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
    }
    if (error instanceof ProviderConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    }
    return Response.json({ error: { code: 'PROVIDER_TEST_FAILED', message: 'Provider 测试失败' } }, { status: 500 });
  }
}
