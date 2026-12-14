import { getAllSkills, getEnabledSkills } from '@/lib/skill-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const enabledOnly = new URL(request.url).searchParams.get('enabled') === 'true';
  const data = enabledOnly ? await getEnabledSkills() : await getAllSkills();
  return Response.json({ data });
}
