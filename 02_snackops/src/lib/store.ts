import 'server-only';
import { mkdir, readFile, open, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

// Shared across module reloads in one Node process. Multiple workers require a database.
const globalStore = globalThis as typeof globalThis & { snackopsLocks?: Map<string, Promise<void>> };
const locks = globalStore.snackopsLocks ??= new Map<string, Promise<void>>();
export const dataDirectory = path.resolve(/* turbopackIgnore: true */ process.env.SNACKOPS_DATA_DIR || path.join(process.cwd(), 'data'));
function location(file: string): string {
  if (!/^[a-z0-9_-]+\.json$/.test(file)) throw new Error('非法数据文件名');
  return path.join(/* turbopackIgnore: true */ dataDirectory, file);
}
async function locked<T>(file: string, operation: () => Promise<T>): Promise<T> {
  const previous = locks.get(file) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>(resolve => { release = resolve; });
  locks.set(file, current);
  await previous;
  try { return await operation(); }
  finally { release(); if (locks.get(file) === current) locks.delete(file); }
}
async function readUnlocked<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(JSON.parse(await readFile(/* turbopackIgnore: true */ location(file), 'utf8')));
}
// Serialize reads too: Windows readers can temporarily prevent atomic replacement.
export async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T> {
  return locked(location(file), () => readUnlocked(file, schema));
}
async function atomicWrite<T>(target: string, value: T, schema: z.ZodType<T>): Promise<void> {
  const text = JSON.stringify(schema.parse(value), null, 2) + '\n';
  await mkdir(dataDirectory, { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temp, 'wx');
    try { await handle.writeFile(text, 'utf8'); await handle.sync(); }
    finally { await handle.close(); }
    await rename(temp, target);
  } finally { await unlink(temp).catch((error: unknown) => { if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error; }); }
}
export async function writeJson<T>(file: string, value: T, schema: z.ZodType<T>): Promise<void> {
  const target = location(file);
  await locked(target, () => atomicWrite(target, value, schema));
}
export async function updateJson<T>(file: string, schema: z.ZodType<T>, update: (current: T) => T | Promise<T>): Promise<T> {
  return locked(location(file), async () => {
    const next = schema.parse(await update(await readUnlocked(file, schema)));
    await atomicWrite(location(file), next, schema);
    return next;
  });
}


