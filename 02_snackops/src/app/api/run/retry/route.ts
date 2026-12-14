import { randomUUID } from 'node:crypto';
import { executeAgent } from '@/lib/agent/executor';
import { getRun } from '@/lib/agent/run-store';
import { createLlmProvider, ProviderConfigError } from '@/lib/llm/provider';
import { getEffectiveLlmSelection } from '@/lib/llm/config';
import { getEnabledSkills } from '@/lib/skill-registry';
import { getEnabledTools } from '@/lib/tool-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const runId = typeof body === 'object' && body !== null && 'runId' in body ? String(body.runId) : '';
  const original = runId ? await getRun(runId) : null;
  if (!original) return Response.json({ error: '运行记录不存在' }, { status: 404 });

  let provider;
  try {
    provider = createLlmProvider(await getEffectiveLlmSelection());
  } catch (error: unknown) {
    if (error instanceof ProviderConfigError) return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    throw error;
  }
  const [skills, tools] = await Promise.all([getEnabledSkills(), getEnabledTools()]);
  const run = await executeAgent({
    provider,
    skills,
    tools,
    question: original.question,
    source: 'retry',
    conversationId: original.conversationId || `conversation-${randomUUID()}`,
    retryOf: original.id,
  });
  return Response.json({ data: run }, { status: 201 });
}
