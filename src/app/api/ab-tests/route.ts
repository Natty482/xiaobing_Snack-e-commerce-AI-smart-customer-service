import { opsErrorResponse } from '@/lib/ops/api-error';
import { createAbTest, listAbTests } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    return Response.json({ data: await listAbTests() });
  } catch (error: unknown) {
    return opsErrorResponse(error, 'A/B 测试读取失败');
  }
}

export async function POST(request: Request) {
  try {
    return Response.json(
      { data: await createAbTest(await request.json().catch(() => null)) },
      { status: 201 },
    );
  } catch (error: unknown) {
    return opsErrorResponse(error, 'A/B 测试保存失败');
  }
}
