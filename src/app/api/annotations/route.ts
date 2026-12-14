import { opsErrorResponse } from '@/lib/ops/api-error';
import { createAnnotation, listAnnotations } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return Response.json({
      data: await listAnnotations({
        status: params.get('status') || undefined,
        runId: params.get('runId') || undefined,
        from: params.get('from') || undefined,
        to: params.get('to') || undefined,
      }),
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, '标注读取失败');
  }
}

export async function POST(request: Request) {
  try {
    return Response.json(
      { data: await createAnnotation(await request.json().catch(() => null)) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return opsErrorResponse(error, '标注保存失败');
  }
}
