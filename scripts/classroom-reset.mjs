import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, readdir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';

const projectRoot = process.cwd();
const seedRoot = path.resolve(projectRoot, 'data', 'classroom-seed');
const dataDirectory = path.resolve(projectRoot, process.env.SNACKOPS_DATA_DIR || 'data');
const skillsDirectory = path.resolve(projectRoot, 'skills');
const dataFiles = [
  'eval_cases.json',
  'eval_batches.json',
  'skills.json',
  'skill-versions.json',
  'annotations.json',
  'improvements.json',
];

function resolveInside(root, relativePath) {
  const target = path.resolve(root, relativePath);
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`拒绝重置项目外路径：${target}`);
  }
  return target;
}

function isTransientWindowsFileError(error) {
  return error instanceof Error
    && 'code' in error
    && ['EPERM', 'EACCES', 'EBUSY'].includes(String(error.code));
}

async function openWithWindowsRetry(file) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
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

async function atomicCopy(source, target) {
  const content = await readFile(source);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.reset.tmp`;
  try {
    const handle = await openWithWindowsRetry(temp);
    try {
      await handle.writeFile(content);
      await handle.sync();
    } finally {
      await handle.close();
    }
    let renamed = false;
    let lastError;
    for (let attempt = 0; attempt < 6 && !renamed; attempt += 1) {
      try {
        await rename(temp, target);
        renamed = true;
      } catch (error) {
        lastError = error;
        if (!isTransientWindowsFileError(error)) throw error;
        await new Promise(resolve => setTimeout(resolve, 40 * (attempt + 1)));
      }
    }
    if (!renamed) throw lastError;
    return createHash('sha256').update(content).digest('hex');
  } finally {
    await unlink(temp).catch((error) => {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    });
  }
}

async function main() {
  const resetTargets = [];
  for (const file of dataFiles) {
    resetTargets.push({
      source: resolveInside(path.join(seedRoot, 'data'), file),
      target: resolveInside(dataDirectory, file),
      label: `data/${file}`,
    });
  }
  const skillSeedDirectory = path.join(seedRoot, 'skills');
  const skillFiles = (await readdir(skillSeedDirectory))
    .filter(file => file.toLowerCase().endsWith('.md'))
    .sort();
  for (const file of skillFiles) {
    resetTargets.push({
      source: resolveInside(skillSeedDirectory, file),
      target: resolveInside(skillsDirectory, file),
      label: `skills/${file}`,
    });
  }

  const results = [];
  for (const item of resetTargets) {
    const hash = await atomicCopy(item.source, item.target);
    results.push({ file: item.label, hash: hash.slice(0, 12) });
  }

  console.log(JSON.stringify({
    reset: true,
    files: results.length,
    dataFiles: dataFiles.length,
    skillFiles: skillFiles.length,
    preserved: ['products.json', 'orders.json', 'activities.json', 'coupons.json', 'users.json', 'logistics.json'],
    hashes: results,
  }, null, 2));
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
