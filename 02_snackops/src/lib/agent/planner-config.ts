import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { readJson, updateJson } from '../store';
import { getEnabledSkills } from '../skill-registry';
import { getEnabledTools } from '../tool-registry';
import { createLlmProvider } from '../llm/provider';
import { getEffectiveLlmSelection } from '../llm/config';
import { inferMandatoryCapabilities } from './capabilities';
import { createPlan, validatePlan } from './planner';
import { mandatoryCapabilitySchema } from './types';

const plannerConfigSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  prompt: z.string().min(20),
  allowedSkills: z.array(z.string()),
  allowedTools: z.array(z.string()),
  mandatoryCapabilities: z.array(mandatoryCapabilitySchema),
});
const plannerVersionSchema = plannerConfigSchema.extend({
  snapshotId: z.string(),
  plannerId: z.string(),
  createdAt: z.iso.datetime(),
  changeNote: z.string(),
  hash: z.string(),
});
const plannerVersionsSchema = z.array(plannerVersionSchema);
const plannerUpdateSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
  prompt: z.string().min(20),
  allowedSkills: z.array(z.string()),
  allowedTools: z.array(z.string()),
  mandatoryCapabilities: z.array(mandatoryCapabilitySchema),
  changeNote: z.string().trim().min(1).max(200),
});
const globalPlannerState = globalThis as typeof globalThis & {
  snackopsPlannerLock?: Promise<void>;
};

async function withPlannerLock<T>(operation: () => Promise<T>): Promise<T> {
  const previous = globalPlannerState.snackopsPlannerLock ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>(resolve => {
    release = resolve;
  });
  globalPlannerState.snackopsPlannerLock = current;
  await previous;
  try {
    return await operation();
  } finally {
    release();
    if (globalPlannerState.snackopsPlannerLock === current) globalPlannerState.snackopsPlannerLock = undefined;
  }
}

export class PlannerConfigError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'PlannerConfigError';
  }
}

async function readPlannerConfig() {
  return readJson('planner-config.json', plannerConfigSchema);
}

async function readPlannerVersions() {
  return readJson('planner-versions.json', plannerVersionsSchema);
}

function hashPlanner(config: z.infer<typeof plannerConfigSchema>) {
  return createHash('sha256').update(JSON.stringify(config)).digest('hex');
}

export async function getPlannerManagementState() {
  const [config, versions, skills, tools] = await Promise.all([
    readPlannerConfig(),
    readPlannerVersions(),
    getEnabledSkills(),
    getEnabledTools(),
  ]);
  return {
    config,
    versions,
    availableSkills: skills.map(skill => ({ id: skill.id, name: skill.name })),
    availableTools: tools.map(tool => ({ id: tool.id, name: tool.name })),
  };
}

export async function updatePlannerConfig(input: unknown) {
  return withPlannerLock(async () => {
    const parsed = plannerUpdateSchema.safeParse(input);
    if (!parsed.success) throw new PlannerConfigError(parsed.error.issues[0]?.message || 'Planner 配置无效');
    const [current, skills, tools] = await Promise.all([readPlannerConfig(), getEnabledSkills(), getEnabledTools()]);
    const enabledSkillIds = new Set(skills.map(skill => skill.id));
    const enabledToolIds = new Set(tools.map(tool => tool.id));
    const invalidSkill = parsed.data.allowedSkills.find(id => !enabledSkillIds.has(id));
    const invalidTool = parsed.data.allowedTools.find(id => !enabledToolIds.has(id));
    if (invalidSkill) throw new PlannerConfigError(`Skill ${invalidSkill} 不存在或未启用`);
    if (invalidTool) throw new PlannerConfigError(`Tool ${invalidTool} 不存在或未启用`);

    const next = plannerConfigSchema.parse({
      ...current,
      ...parsed.data,
      version: parsed.data.version || current.version,
      allowedSkills: [...new Set(parsed.data.allowedSkills)],
      allowedTools: [...new Set(parsed.data.allowedTools)],
      mandatoryCapabilities: [...new Set(parsed.data.mandatoryCapabilities)],
    });
    const snapshot = plannerVersionSchema.parse({
      ...current,
      snapshotId: `planner-version-${randomUUID()}`,
      plannerId: current.id,
      createdAt: new Date().toISOString(),
      changeNote: parsed.data.changeNote,
      hash: hashPlanner(current),
    });
    await updateJson('planner-versions.json', plannerVersionsSchema, rows => [snapshot, ...rows]);
    await updateJson('planner-config.json', plannerConfigSchema, () => next);
    return getPlannerManagementState();
  });
}

export async function previewPlanner(input: unknown) {
  const parsed = z.object({
    question: z.string().trim().min(2).max(2000),
    mandatoryCapabilities: z.array(mandatoryCapabilitySchema).optional(),
  }).strict().safeParse(input);
  if (!parsed.success) throw new PlannerConfigError(parsed.error.issues[0]?.message || '预览输入无效');
  const [config, skills, tools, selection] = await Promise.all([
    readPlannerConfig(),
    getEnabledSkills(),
    getEnabledTools(),
    getEffectiveLlmSelection(),
  ]);
  const availableSkills = skills.map(skill => skill.id).filter(id => config.allowedSkills.includes(id));
  const availableTools = tools.map(tool => tool.id).filter(id => config.allowedTools.includes(id));
  const mandatoryCapabilities = [...new Set([
    ...config.mandatoryCapabilities,
    ...(parsed.data.mandatoryCapabilities ?? []),
    ...inferMandatoryCapabilities(parsed.data.question),
  ])];
  const provider = createLlmProvider(selection);
  const planned = await createPlan({
    provider,
    question: parsed.data.question,
    conversationHistory: [],
    availableSkills,
    availableTools,
    mandatoryCapabilities,
    plannerPrompt: config.prompt,
  });
  const validation = validatePlan({
    plan: planned.plan,
    availableSkills,
    availableTools,
    mandatoryCapabilities,
    parseError: planned.parseError,
  });
  return {
    provider: { provider: provider.provider, model: provider.model },
    availableSkills,
    availableTools,
    mandatoryCapabilities,
    plan: planned.plan,
    validation,
  };
}
