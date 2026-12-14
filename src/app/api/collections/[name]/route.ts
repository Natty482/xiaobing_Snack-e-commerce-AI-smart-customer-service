import { collectionSchema } from '@/lib/types';
import { listRecords } from '@/lib/repository';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const parsed = collectionSchema.safeParse((await params).name);
  if (!parsed.success) return Response.json({ error: '数据集合不存在' }, { status: 404 });
  try { return Response.json({ data: await listRecords(parsed.data) }); }
  catch { return Response.json({ error: '读取数据失败，请检查服务端数据文件后重试' }, { status: 500 }); }
}
