import { randomUUID } from 'node:crypto';
import { updateRun } from '@/lib/agent/run-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const body: unknown = await request.json().catch(() => null);
  const reason = typeof body === 'object' && body !== null && 'reason' in body ? String(body.reason || '').trim() : '';
  if (!reason) return Response.json({ error: '请填写接管原因' }, { status: 400 });
  const id = (await context.params).id;
  const run = await updateRun(id, current => ({
    ...current,
    status: 'handoff',
    error: { code: 'MANUAL_HANDOFF', message: reason },
    steps: [
      ...current.steps,
      {
        stepId: `step-${randomUUID()}`,
        type: 'skill',
        capabilityId: 'manual-handoff',
        version: '1.0.0',
        input: { reason },
        output: { status: 'handoff' },
        durationMs: 0,
        status: 'success',
        error: null,
      },
    ],
  }));
  if (!run) return Response.json({ error: '运行记录不存在' }, { status: 404 });
  return Response.json({ data: run });
}
