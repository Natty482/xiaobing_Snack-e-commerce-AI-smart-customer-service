import { getOpsOverview } from '@/lib/ops/dashboard';
import { opsErrorResponse } from '@/lib/ops/api-error';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json({ data: await getOpsOverview() });
  } catch (error: unknown) {
    return opsErrorResponse(error, '运营指标读取失败');
  }
}
