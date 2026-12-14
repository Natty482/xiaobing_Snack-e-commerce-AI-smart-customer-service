import { getRun, listAnnotations } from '@/lib/agent/run-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const id = (await context.params).id;
  const [run, annotations] = await Promise.all([getRun(id), listAnnotations(id)]);
  if (!run) return Response.json({ error: '运行记录不存在' }, { status: 404 });
  return Response.json({ data: run, annotations });
}
