import { evalErrorResponse } from '@/lib/eval/api-error';
import { createEvalCase, listEvalCases } from '@/lib/eval/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const enabled = params.get('enabled');
    return Response.json({
      data: await listEvalCases({
        enabled: enabled === null ? undefined : enabled === 'true',
        category: params.get('category') || undefined,
        difficulty: params.get('difficulty') || undefined,
        riskLevel: params.get('riskLevel') || undefined,
        evalDimension: params.get('evalDimension') || undefined,
        query: params.get('query') || undefined,
      }),
    });
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalCase 读取失败');
  }
}

export async function POST(request: Request) {
  try {
    return Response.json(
      { data: await createEvalCase(await request.json().catch(() => null)) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return evalErrorResponse(error, 'EvalCase 创建失败');
  }
}
