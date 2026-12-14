import 'server-only';
import { EvalBatchInputError } from './batch-runner';
import { EvalInputError } from './store';

export function evalErrorResponse(error: unknown, fallback: string) {
  if (error instanceof EvalBatchInputError) {
    return Response.json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details ?? {}),
      },
    }, { status: error.status });
  }
  if (error instanceof EvalInputError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(`[eval] ${fallback}`, error);
  return Response.json({ error: fallback }, { status: 500 });
}
