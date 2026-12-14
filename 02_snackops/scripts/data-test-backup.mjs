import { open, readFile, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

function isTransientWindowsFileError(error) {
  return error instanceof Error
    && 'code' in error
    && ['EPERM', 'EACCES', 'EBUSY'].includes(String(error.code));
}

async function openWithWindowsRetry(file) {
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      return await open(file, 'w');
    } catch (error) {
      lastError = error;
      if (!isTransientWindowsFileError(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
  throw lastError;
}

export async function backupDataFiles(names) {
  const root = path.resolve(process.cwd(), 'data');
  const snapshots = await Promise.all(names.map(async name => {
    const file = path.join(root, name);
    try {
      return { file, content: await readFile(file, 'utf8') };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return { file, content: null };
      throw error;
    }
  }));

  return async () => {
    for (const snapshot of snapshots) {
      if (snapshot.content === null) {
        await unlink(snapshot.file).catch((error) => {
          if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
        });
        continue;
      }
      const temp = `${snapshot.file}.${randomUUID()}.restore.tmp`;
      try {
        const handle = await openWithWindowsRetry(temp);
        try {
          await handle.writeFile(snapshot.content, 'utf8');
          await handle.sync();
        } finally {
          await handle.close();
        }
      let renamed = false;
      let lastError;
      for (let attempt = 0; attempt < 5 && !renamed; attempt += 1) {
        try {
          await rename(temp, snapshot.file);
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
    }
  };
}
