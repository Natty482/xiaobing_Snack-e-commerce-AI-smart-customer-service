import { getRun } from '@/lib/agent/run-store';
import { createLlmProvider, ProviderConfigError } from '@/lib/llm/provider';
import { getEffectiveLlmSelection } from '@/lib/llm/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const runId = typeof body === 'object' && body !== null && 'runId' in body ? String(body.runId) : '';
  const run = runId ? await getRun(runId) : null;
  if (!run) return Response.json({ error: '运行记录不存在' }, { status: 404 });
  let provider;
  try {
    provider = createLlmProvider(await getEffectiveLlmSelection());
  } catch (error: unknown) {
    if (error instanceof ProviderConfigError) return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    throw error;
  }
  const explanation = await provider.generate(
    [
      { role: 'system', content: '你是 SnackOps 审计助手，请解释 Planner、步骤和风险结论。' },
      { role: 'user', content: JSON.stringify({ run }) },
    ],
    { temperature: 0, maxTokens: 1000, context: { task: 'explain', run } },
  );
  return Response.json({ data: { runId, explanation } });
}
