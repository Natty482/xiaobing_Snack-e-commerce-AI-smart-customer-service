import { randomUUID } from 'node:crypto';
import { addAnnotation, getRun } from '@/lib/agent/run-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const body: unknown = await request.json().catch(() => null);
  const note = typeof body === 'object' && body !== null && 'note' in body ? String(body.note || '').trim() : '';
  const label = typeof body === 'object' && body !== null && 'label' in body ? String(body.label || '一般').trim() : '一般';
  if (!note) return Response.json({ error: '请填写标注内容' }, { status: 400 });
  const id = (await context.params).id;
  if (!(await getRun(id))) return Response.json({ error: '运行记录不存在' }, { status: 404 });
  const annotation = await addAnnotation({
    id: `annotation-${randomUUID()}`,
    name: label,
    description: note,
    status: '已标注',
    runId: id,
    note,
    label,
    createdAt: new Date().toISOString(),
  });
  return Response.json({ data: annotation }, { status: 201 });
}
