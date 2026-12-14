import { listSkillVersions, saveSkillVersion } from '@/lib/skill-registry';
import { RegistryInputError } from '@/lib/registry-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return Response.json({ data: await listSkillVersions((await context.params).id) });
}

export async function POST(request: Request, context: Context) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const changeNote = typeof body === 'object' && body !== null && 'changeNote' in body
      ? String(body.changeNote)
      : '';
    return Response.json({ data: await saveSkillVersion((await context.params).id, changeNote) }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: '版本保存失败' }, { status: 500 });
  }
}
