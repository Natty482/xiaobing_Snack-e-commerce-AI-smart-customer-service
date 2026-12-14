import 'server-only';
import { RegistryInputError } from '../registry-types';
import { OpsInputError } from './store';

export function opsErrorResponse(error: unknown, fallback: string) {
  if (error instanceof OpsInputError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (error instanceof RegistryInputError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  console.error(`[ops] ${fallback}`, error);
  return Response.json({ error: fallback }, { status: 500 });
}
