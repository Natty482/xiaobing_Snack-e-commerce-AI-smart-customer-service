import { RegistryInputError } from '@/lib/registry-types';
import { executeTool, getTool } from '@/lib/tool-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  const definition = await getTool(id);
  if (!definition) return Response.json({ error: { code: 'TOOL_NOT_FOUND', message: 'Tool 不存在' } }, { status: 404 });
  if (!definition.testable) return Response.json({ error: { code: 'TOOL_NOT_TESTABLE', message: '该 Tool 不允许调试' } }, { status: 403 });
  const startedAt = performance.now();
  try {
    const body: unknown = await request.json().catch(() => null);
    if (body === null) throw new RegistryInputError('请求体必须是有效 JSON 对象');
    const result = await executeTool(id, body);
    return Response.json({
      ...result,
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) {
      return Response.json({
        error: { code: 'TOOL_INPUT_INVALID', message: error.message },
        durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
      }, { status: 400 });
    }
    return Response.json({
      error: { code: 'TOOL_EXECUTION_FAILED', message: 'Tool 执行失败' },
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    }, { status: 500 });
  }
}
