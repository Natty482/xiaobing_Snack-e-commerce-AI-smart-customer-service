import { randomUUID } from 'node:crypto';
import { executeAgent } from '@/lib/agent/executor';
import { agentRunInputSchema } from '@/lib/agent/types';
import { createLlmProvider, ProviderConfigError } from '@/lib/llm/provider';
import { getEffectiveLlmSelection } from '@/lib/llm/config';
import { getEnabledSkills } from '@/lib/skill-registry';
import { getEnabledTools } from '@/lib/tool-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorizedFaults(request: Request) {
  const token = process.env.SNACKOPS_TEST_TOKEN;
  if (!token || request.headers.get('authorization') !== `Bearer ${token}`) return {};
  return {
    tool: request.headers.get('x-snackops-fault-tool') || undefined,
    planner: request.headers.get('x-snackops-fault-planner') || undefined,
  };
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = agentRunInputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message || '输入无效' } }, { status: 400 });
  }

  let provider;
  try {
    provider = createLlmProvider(await getEffectiveLlmSelection());
  } catch (error: unknown) {
    if (error instanceof ProviderConfigError) {
      return Response.json({ error: { code: error.code, message: error.message } }, { status: 503 });
    }
    return Response.json({ error: { code: 'PROVIDER_INIT_FAILED', message: 'LLM Provider 初始化失败' } }, { status: 500 });
  }

  const [skills, tools] = await Promise.all([getEnabledSkills(), getEnabledTools()]);
  const faults = authorizedFaults(request);
  const executionProvider = faults.planner
    ? {
        ...provider,
        generate: (messages: Parameters<typeof provider.generate>[0], options?: Parameters<typeof provider.generate>[1]) => {
          if (options?.context?.task !== 'plan') return provider.generate(messages, options);
          if (faults.planner === 'malformed') return Promise.resolve('{ invalid planner json');
          if (faults.planner === 'duplicate') {
            const mandatory = options.context.mandatoryCapabilities ?? [];
            return Promise.resolve(JSON.stringify({
              selectedSkills: ['response-generator', 'response-generator', 'risk-check'],
              selectedTools: ['query_products', 'query_products'],
              reasoning: 'duplicate fault injection',
              mandatoryCapabilities: mandatory,
              riskAssessment: { level: 'low', summary: 'duplicate fault', handoffRequired: false },
            }));
          }
          return provider.generate(messages, options);
        },
      }
    : provider;
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      void executeAgent({
        provider: executionProvider,
        skills,
        tools,
        question: parsed.data.question,
        source: parsed.data.source,
        conversationId: parsed.data.conversationId || `conversation-${randomUUID()}`,
        conversationHistory: parsed.data.conversationHistory,
        faultTool: faults.tool,
        onEvent: send,
      }).catch(error => {
        send({
          type: 'error',
          error: {
            code: 'AGENT_EXECUTION_FAILED',
            message: error instanceof Error ? error.message : 'Agent 执行失败',
          },
        });
      }).finally(() => controller.close());
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
