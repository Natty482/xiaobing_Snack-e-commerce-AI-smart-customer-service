import { getSkill, patchSkill, updateSkill } from '@/lib/skill-registry';
import { RegistryInputError } from '@/lib/registry-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const skill = await getSkill((await context.params).id);
  if (!skill) return Response.json({ error: 'Skill 不存在' }, { status: 404 });
  return Response.json({ data: skill });
}

export async function PATCH(request: Request, context: Context) {
  try {
    return Response.json({ data: await patchSkill((await context.params).id, await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: 'Skill 更新失败' }, { status: 500 });
  }
}

export async function PUT(request: Request, context: Context) {
  try {
    return Response.json({ data: await updateSkill((await context.params).id, await request.json().catch(() => null)) });
  } catch (error: unknown) {
    if (error instanceof RegistryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: 'Skill 保存失败' }, { status: 500 });
  }
}
