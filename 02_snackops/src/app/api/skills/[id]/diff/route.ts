import { RegistryInputError } from '@/lib/registry-types';
import { diffSkillVersion } from '@/lib/skill-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const searchParams = new URL(request.url).searchParams;
  const from = searchParams.get('from');
  const to = searchParams.get('to') || 'current';
  if (!from) return Response.json({ error: '缺少 from 版本参数' }, { status: 400 });
  try {
    return Response.json({ data: await diffSkillVersion((await context.params).id, from, to) });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: '版本比较失败' }, { status: 500 });
  }
}
