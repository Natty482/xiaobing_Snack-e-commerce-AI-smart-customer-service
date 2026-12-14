import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, test } from 'node:test';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const seedData = path.join(root, 'data', 'classroom-seed', 'data');
const seedSkills = path.join(root, 'data', 'classroom-seed', 'skills');
const dataDirectory = path.join(root, 'data');
const skillsDirectory = path.join(root, 'skills');
const resetDataFiles = [
  'eval_cases.json',
  'eval_batches.json',
  'skills.json',
  'skill-versions.json',
  'annotations.json',
  'improvements.json',
];
const resetSkillFiles = (await readdir(seedSkills))
  .filter(file => file.toLowerCase().endsWith('.md'))
  .sort();
const backupTargets = [
  ...resetDataFiles.map(file => ({ source: 'data', file })),
  ...resetSkillFiles.map(file => ({ source: 'skills', file })),
];
const backups = new Map();
for (const item of backupTargets) {
  const target = path.join(root, item.source, item.file);
  backups.set(target, await readFile(target));
}
after(async () => {
  for (const [target, content] of backups) await writeFile(target, content);
});

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function fileHash(file) {
  return hash(await readFile(file));
}

function runReset() {
  return spawnSync(process.execPath, ['scripts/classroom-reset.mjs'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
  });
}

test('classroom reset 可重复恢复课堂数据且不修改业务基础数据', async () => {
  const businessFiles = ['products.json', 'orders.json', 'activities.json', 'coupons.json'];
  const businessBefore = Object.fromEntries(await Promise.all(businessFiles.map(async file => [
    file,
    await fileHash(path.join(dataDirectory, file)),
  ])));

  const cases = JSON.parse(await readFile(path.join(dataDirectory, 'eval_cases.json'), 'utf8'));
  cases.push({ id: 'should-be-removed', name: 'temporary' });
  await writeFile(path.join(dataDirectory, 'eval_cases.json'), `${JSON.stringify(cases, null, 2)}\n`);
  await writeFile(path.join(dataDirectory, 'eval_batches.json'), '[{"temporary":true}]\n');
  await writeFile(path.join(dataDirectory, 'annotations.json'), '[]\n');
  await writeFile(path.join(dataDirectory, 'improvements.json'), '[]\n');
  const skillMetadata = JSON.parse(await readFile(path.join(dataDirectory, 'skills.json'), 'utf8'));
  skillMetadata[0].name = '被修改的临时名称';
  await writeFile(path.join(dataDirectory, 'skills.json'), `${JSON.stringify(skillMetadata, null, 2)}\n`);
  await writeFile(path.join(dataDirectory, 'skill-versions.json'), '[]\n');
  await writeFile(path.join(skillsDirectory, 'risk-check.md'), '# temporary risk check\n');

  const first = runReset();
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const firstHashes = Object.fromEntries(await Promise.all([
    ...resetDataFiles.map(async file => [`data/${file}`, await fileHash(path.join(dataDirectory, file))]),
    ...resetSkillFiles.map(async file => [`skills/${file}`, await fileHash(path.join(skillsDirectory, file))]),
  ]));

  const second = runReset();
  assert.equal(second.status, 0, second.stderr || second.stdout);
  const secondHashes = Object.fromEntries(await Promise.all([
    ...resetDataFiles.map(async file => [`data/${file}`, await fileHash(path.join(dataDirectory, file))]),
    ...resetSkillFiles.map(async file => [`skills/${file}`, await fileHash(path.join(skillsDirectory, file))]),
  ]));

  assert.deepEqual(secondHashes, firstHashes);
  for (const file of resetDataFiles) {
    assert.equal(secondHashes[`data/${file}`], await fileHash(path.join(seedData, file)));
  }
  for (const file of resetSkillFiles) {
    assert.equal(secondHashes[`skills/${file}`], await fileHash(path.join(seedSkills, file)));
  }
  for (const file of businessFiles) {
    assert.equal(await fileHash(path.join(dataDirectory, file)), businessBefore[file]);
  }
});

test('生产代码不暴露无保护的重置 API', async () => {
  const routeFiles = await readdir(path.join(root, 'src', 'app', 'api'), { recursive: true });
  assert.ok(routeFiles.every(file => !String(file).toLowerCase().includes('reset')));
});
