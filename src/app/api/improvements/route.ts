import { opsErrorResponse } from '@/lib/ops/api-error';
import { listImprovements } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return Response.json({
      data: await listImprovements({
        sourceType: params.get('sourceType') || undefined,
        sourceId: params.get('sourceId') || undefined,
        status: params.get('status') || undefined,
      }),
      clusteringMode: 'rule-based',
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, '改进建议读取失败');
  }
}
