import { getEnabledTools, getTools } from '@/lib/tool-registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const enabledOnly = new URL(request.url).searchParams.get('enabled') === 'true';
  return Response.json({ data: enabledOnly ? await getEnabledTools() : await getTools() });
}
