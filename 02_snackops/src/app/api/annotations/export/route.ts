import { opsErrorResponse } from '@/lib/ops/api-error';
import { exportAnnotationsCsv } from '@/lib/ops/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const csv = await exportAnnotationsCsv();
    const date = new Date().toISOString().slice(0, 10);
    return new Response(`\uFEFF${csv}`, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="snackops-annotations-${date}.csv"`,
        'cache-control': 'no-store',
      },
    });
  } catch (error: unknown) {
    return opsErrorResponse(error, '标注导出失败');
  }
}
