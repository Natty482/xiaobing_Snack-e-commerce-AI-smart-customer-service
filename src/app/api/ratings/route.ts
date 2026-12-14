import { opsErrorResponse } from '@/lib/ops/api-error';
import { createRating, listRatings } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function optionalNumber(value: string | null) {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return Response.json({
      data: await listRatings({
        from: params.get('from') || undefined,
        to: params.get('to') || undefined,
        minScore: optionalNumber(params.get('minScore')),
        maxScore: optionalNumber(params.get('maxScore')),
        issueType: params.get('issueType') || undefined,
      }),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, '评分读取失败');
  }
}

export async function POST(request: Request) {
  try {
    return Response.json(
      { data: await createRating(await request.json().catch(() => null)) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return opsErrorResponse(error, '评分保存失败');
  }
}
