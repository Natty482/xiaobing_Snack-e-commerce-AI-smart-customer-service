import { getSkillVersion } from '@/lib/skill-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ id: string; versionId: string }> }) {
  const params = await context.params;
  const version = await getSkillVersion(params.id, params.versionId);
  if (!version) return Response.json({ error: '版本不存在' }, { status: 404 });
  return Response.json({ data: version });
}
