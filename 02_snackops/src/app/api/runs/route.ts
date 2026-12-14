import { listRuns } from '@/lib/agent/run-store';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams;
  const pagination = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }).safeParse({
    page: searchParams.get('page') || undefined,
    limit: searchParams.get('limit') || undefined,
  });
  if (!pagination.success) {
    return Response.json({
      error: {
        code: 'INVALID_PAGINATION',
        message: 'page 必须是正整数，limit 必须是 1–50 的整数',
      },
    }, { status: 400 });
  }
  const { page, limit } = pagination.data;
  const result = await listRuns(page, limit);
  return Response.json({
    data: result.data,
    pagination: {
      page,
      limit,
      total: result.total,
      totalPages: Math.max(1, Math.ceil(result.total / limit)),
    },
  });
}
