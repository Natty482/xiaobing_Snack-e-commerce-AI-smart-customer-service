import { probeSchema } from '@/lib/types';
import { readJson, writeJson, updateJson } from '@/lib/store';
export const runtime = 'nodejs';
function allowed(request: Request) { return !!process.env.SNACKOPS_TEST_TOKEN && request.headers.get('authorization') === `Bearer ${process.env.SNACKOPS_TEST_TOKEN}`; }
export async function GET(request: Request) {
  if (!allowed(request)) return new Response(null, { status: 404 });
  return Response.json(await readJson('store-probe.json', probeSchema));
}
export async function POST(request: Request) {
  if (!allowed(request)) return new Response(null, { status: 404 });
  const body: unknown = await request.json();
  const action = typeof body === 'object' && body !== null && 'action' in body ? body.action : undefined;
  if (action === 'reset') { await writeJson('store-probe.json', { count: 0 }, probeSchema); return Response.json({ count: 0 }); }
  if (action === 'invalid') {
    try { await writeJson('store-probe.json', { count: -1 }, probeSchema); }
    catch { return Response.json({ error: '无效写入已拒绝' }, { status: 422 }); }
  }
  if (action !== 'increment') return Response.json({ error: '未知操作' }, { status: 400 });
  return Response.json(await updateJson('store-probe.json', probeSchema, async value => {
    await new Promise(resolve => setTimeout(resolve, 5));
    return { count: value.count + 1 };
  }));
}
