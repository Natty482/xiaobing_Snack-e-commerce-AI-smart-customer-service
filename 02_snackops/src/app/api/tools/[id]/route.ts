import { RegistryInputError } from '@/lib/registry-types';
import { getTool, setToolEnabled } from '@/lib/tool-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const tool = await getTool((await context.params).id);
  if (!tool) return Response.json({ error: 'Tool 不存在' }, { status: 404 });
  return Response.json({ data: tool });
}

export async function PATCH(request: Request, context: Context) {
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== 'object' || body === null || !('enabled' in body) || typeof body.enabled !== 'boolean') {
    return Response.json({ error: 'enabled 必须是布尔值' }, { status: 400 });
  }
  try {
    return Response.json({ data: await setToolEnabled((await context.params).id, body.enabled) });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) return Response.json({ error: error.message }, { status: 404 });
    return Response.json({ error: 'Tool 更新失败' }, { status: 500 });
  }
}
