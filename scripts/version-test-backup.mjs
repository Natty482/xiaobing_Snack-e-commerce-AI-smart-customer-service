import { open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const file = path.resolve(process.cwd(), 'data/skill-versions.json');

function isTransientWindowsFileError(error) {
  return error instanceof Error
    && 'code' in error
    && ['EPERM', 'EACCES', 'EBUSY'].includes(String(error.code));
}

async function openWithWindowsRetry(target) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await open(target, 'w');
    } catch (error) {
      lastError = error;
      if (!isTransientWindowsFileError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function backupVersionStore() {
  const original = await readFile(file, 'utf8');
  return async () => {
    const temp = `${file}.${randomUUID()}.test-backup.tmp`;
    try {
      const handle = await openWithWindowsRetry(temp);
      try {
        await handle.writeFile(original, 'utf8');
        await handle.sync();
      } finally {
        await handle.close();
      }
      let renamed = false;
      let lastError;
      for (let attempt = 0; attempt < 8 && !renamed; attempt += 1) {
        try {
          await rename(temp, file);
          renamed = true;
        } catch (error) {
          lastError = error;
          if (!isTransientWindowsFileError(error)) throw error;
          await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
        }
      }
      if (!renamed) throw lastError;
    } finally {
      await unlink(temp).catch((error) => {
        if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
      });
    }
  };
}
