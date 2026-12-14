import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, open } from 'node:fs/promises';
import path from 'node:path';
import {
  RegistryInputError,
  skillMetadataListSchema,
  skillPatchSchema,
  skillSchema,
  skillUpdateSchema,
  skillVersionListSchema,
  type Skill,
  type SkillMetadata,
  type SkillVersion,
} from './registry-types';
import { readJson, updateJson } from './store';
import { createLineDiff } from './text-diff';

const skillsDirectory = path.resolve(process.cwd(), 'skills');
const autoSnapshotNote = '自动快照：修改前保留当前版本';
const globalSkillRegistry = globalThis as typeof globalThis & {
  snackopsSkillLocks?: Map<string, Promise<void>>;
};
const skillLocks = globalSkillRegistry.snackopsSkillLocks ??= new Map<string, Promise<void>>();

async function withSkillLock<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const previous = skillLocks.get(id) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>(resolve => {
    release = resolve;
  });
  skillLocks.set(id, current);
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (skillLocks.get(id) === current) skillLocks.delete(id);
  }
}

function resolveSkillPath(filePath: string): string {
  if (path.isAbsolute(filePath) || filePath.includes('\0')) throw new RegistryInputError('Skill 文件路径必须是项目内相对路径');
  const resolved = path.resolve(/* turbopackIgnore: true */ process.cwd(), filePath);
  const relative = path.relative(skillsDirectory, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new RegistryInputError('Skill 文件必须位于项目 skills/ 目录');
  if (path.extname(resolved).toLowerCase() !== '.md') throw new RegistryInputError('Skill 文件必须是 .md');
  return resolved;
}

async function readPrompt(filePath: string): Promise<string> {
  return readFile(resolveSkillPath(filePath), 'utf8');
}

async function writePrompt(filePath: string, content: string): Promise<void> {
  const target = resolveSkillPath(filePath);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temp, 'wx');
    try {
      await handle.writeFile(content, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, target);
  } finally {
    await unlink(temp).catch((error: unknown) => {
      if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
    });
  }
}

async function metadataRows(): Promise<SkillMetadata[]> {
  return readJson('skills.json', skillMetadataListSchema);
}

async function versionRows(): Promise<SkillVersion[]> {
  return readJson('skill-versions.json', skillVersionListSchema);
}

function hashSkill(skill: Skill): string {
  return createHash('sha256').update(JSON.stringify({ ...skill, systemPrompt: skill.systemPrompt })).digest('hex');
}

async function snapshotCurrent(metadata: SkillMetadata, content: string, changeNote: string): Promise<SkillVersion> {
  const skill = skillSchema.parse({ ...metadata, systemPrompt: content });
  const snapshot: SkillVersion = {
    ...skill,
    id: `version-${randomUUID()}`,
    skillId: skill.id,
    content,
    createdAt: new Date().toISOString(),
    changeNote,
    hash: hashSkill(skill),
  };
  await updateJson('skill-versions.json', skillVersionListSchema, rows => [snapshot, ...rows]);
  return snapshot;
}

export async function getAllSkills(): Promise<Skill[]> {
  const rows = await metadataRows();
  return Promise.all(rows.map(row => withSkillLock(row.id, async () => {
    const latest = (await metadataRows()).find(skill => skill.id === row.id);
    if (!latest) throw new RegistryInputError('Skill 不存在');
    return skillSchema.parse({ ...latest, systemPrompt: await readPrompt(latest.filePath) });
  })));
}

export async function getEnabledSkills(): Promise<Skill[]> {
  return (await getAllSkills()).filter(skill => skill.enabled);
}

async function getSkillUnlocked(id: string): Promise<Skill | null> {
  const metadata = (await metadataRows()).find(skill => skill.id === id);
  if (!metadata) return null;
  return skillSchema.parse({ ...metadata, systemPrompt: await readPrompt(metadata.filePath) });
}

export async function getSkill(id: string): Promise<Skill | null> {
  return withSkillLock(id, () => getSkillUnlocked(id));
}

export async function patchSkill(id: string, input: unknown): Promise<Skill> {
  return withSkillLock(id, async () => {
    const parsed = skillPatchSchema.safeParse(input);
    if (!parsed.success) throw new RegistryInputError(parsed.error.issues[0]?.message || 'PATCH 仅支持 enabled 布尔值');
    const current = await getSkillUnlocked(id);
    if (!current) throw new RegistryInputError('Skill 不存在');
    const next = skillSchema.parse({
      ...current,
      enabled: parsed.data.enabled,
    });
    await updateJson('skills.json', skillMetadataListSchema, rows => rows.map(row => {
      if (row.id !== id) return row;
      const { systemPrompt: _content, ...metadata } = next;
      void _content;
      return metadata;
    }));
    return next;
  });
}

export async function updateSkill(id: string, input: unknown): Promise<Skill> {
  return withSkillLock(id, async () => {
    const parsed = skillUpdateSchema.safeParse(input);
    if (!parsed.success) throw new RegistryInputError(parsed.error.issues[0]?.message || 'Skill 更新参数无效');
    const current = await getSkillUnlocked(id);
    if (!current) throw new RegistryInputError('Skill 不存在');

    const nextPath = parsed.data.filePath ?? current.filePath;
    resolveSkillPath(nextPath);
    const nextContent = parsed.data.content ?? current.systemPrompt;
    const next = skillSchema.parse({
      ...current,
      ...parsed.data,
      filePath: nextPath,
      systemPrompt: nextContent,
    });
    const changed = JSON.stringify(current) !== JSON.stringify(next);
    if (!changed) return current;

    await snapshotCurrent(current, current.systemPrompt, autoSnapshotNote);
    if (nextContent !== current.systemPrompt || nextPath !== current.filePath) await writePrompt(nextPath, nextContent);
    await updateJson('skills.json', skillMetadataListSchema, rows => rows.map(row => {
      if (row.id !== id) return row;
      const { systemPrompt: _content, ...metadata } = next;
      void _content;
      return metadata;
    }));
    return next;
  });
}

export async function saveSkillVersion(id: string, changeNote: string): Promise<SkillVersion> {
  return withSkillLock(id, async () => {
    if (!changeNote.trim()) throw new RegistryInputError('请填写版本说明');
    const metadata = (await metadataRows()).find(skill => skill.id === id);
    if (!metadata) throw new RegistryInputError('Skill 不存在');
    return snapshotCurrent(metadata, await readPrompt(metadata.filePath), changeNote.trim());
  });
}

export async function listSkillVersions(id: string): Promise<SkillVersion[]> {
  return (await versionRows()).filter(version => version.skillId === id);
}

export async function getSkillVersion(id: string, versionId: string): Promise<SkillVersion | null> {
  return (await versionRows()).find(version => version.id === versionId && version.skillId === id) ?? null;
}

export async function diffSkillVersion(id: string, fromId: string, toId: string) {
  const from = await getSkillVersion(id, fromId);
  if (!from) throw new RegistryInputError('起始版本不存在');
  const to = toId === 'current' ? await getSkill(id) : await getSkillVersion(id, toId);
  if (!to) throw new RegistryInputError('目标版本不存在');
  const toContent = 'systemPrompt' in to ? to.systemPrompt : to.content;
  const lines = createLineDiff(from.content, toContent);
  return {
    from: { id: from.id, version: from.version, createdAt: from.createdAt },
    to: { id: toId, version: to.version },
    hasChanges: lines.some(line => line.type !== 'same'),
    lines,
  };
}
