import 'server-only';
import { z } from 'zod';
import { updateJson, readJson } from '../store';
import { createLlmProvider, ProviderConfigError, type LlmProviderSelection } from './provider';
import { isProviderConfigured, providerConfigurationIssue } from './provider-status';

const providerIdSchema = z.enum(['classroom-fixture', 'openai-compatible', 'coze']);
const providerDefinitionSchema = z.object({
  id: providerIdSchema,
  name: z.string(),
  description: z.string(),
  models: z.array(z.string()),
});
const storedConfigSchema = z.array(z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  description: z.string(),
  activeProvider: providerIdSchema,
  activeModel: z.string(),
  providers: z.array(providerDefinitionSchema),
})).length(1);

export class LlmConfigError extends Error {
  constructor(
    readonly code: 'PROVIDER_NOT_CONFIGURED' | 'ENV_OVERRIDE_ACTIVE' | 'INVALID_MODEL',
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'LlmConfigError';
  }
}

const envMap: Record<z.infer<typeof providerIdSchema>, string[]> = {
  'classroom-fixture': [],
  'openai-compatible': ['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'LLM_MODEL'],
  coze: ['COZE_API_TOKEN', 'COZE_INTEGRATION_BASE_URL', 'COZE_INTEGRATION_MODEL_BASE_URL', 'COZE_MODEL'],
};

async function readStoredConfig() {
  return (await readJson('llm-config.json', storedConfigSchema))[0];
}

function providerConfigured(provider: z.infer<typeof providerIdSchema>): boolean {
  return isProviderConfigured(provider);
}

function providerModels(provider: z.infer<typeof providerDefinitionSchema>) {
  const dynamicModels = provider.id === 'openai-compatible'
    ? [process.env.LLM_MODEL].filter((model): model is string => Boolean(model))
    : provider.id === 'coze'
      ? [process.env.COZE_MODEL || process.env.LLM_MODEL].filter((model): model is string => Boolean(model))
      : [];
  return [...new Set([...provider.models, ...dynamicModels])];
}

export async function getPublicLlmConfig() {
  const stored = await readStoredConfig();
  const envOverride = Boolean(process.env.LLM_PROVIDER);
  const activeProvider = (process.env.LLM_PROVIDER || stored.activeProvider) as z.infer<typeof providerIdSchema>;
  const activeModel = envOverride
    ? activeProvider === 'openai-compatible'
      ? process.env.LLM_MODEL || '未配置'
      : activeProvider === 'coze'
        ? process.env.COZE_MODEL || process.env.LLM_MODEL || 'coze-default'
        : stored.activeModel
    : stored.activeModel;
  return {
    activeProvider,
    activeModel,
    persistedProvider: stored.activeProvider,
    persistedModel: stored.activeModel,
    environmentOverride: envOverride,
    providers: stored.providers.map(provider => ({
      id: provider.id,
      name: provider.name,
      description: provider.description,
      models: providerModels(provider),
      configured: providerConfigured(provider.id),
      env: envMap[provider.id].map(key => ({ key, present: Boolean(process.env[key] || (key === 'COZE_API_TOKEN' && process.env.COZE_CODING_API_KEY)) })),
    })),
  };
}

export async function getEffectiveLlmSelection(): Promise<LlmProviderSelection> {
  const config = await getPublicLlmConfig();
  return { provider: config.activeProvider, model: config.activeModel };
}

export async function setLlmSelection(input: unknown) {
  const parsed = z.object({
    provider: providerIdSchema,
    model: z.string().trim().min(1).optional(),
  }).strict().safeParse(input);
  if (!parsed.success) throw new LlmConfigError('INVALID_MODEL', 'Provider 或模型参数无效');
  if (process.env.LLM_PROVIDER) {
    throw new LlmConfigError('ENV_OVERRIDE_ACTIVE', '当前由 LLM_PROVIDER 环境变量强制指定 Provider，请先移除该环境变量再切换。', 409);
  }
  const stored = await readStoredConfig();
  const provider = stored.providers.find(item => item.id === parsed.data.provider);
  if (!provider) throw new LlmConfigError('INVALID_MODEL', 'Provider 不存在');
  if (!providerConfigured(provider.id)) {
    throw new LlmConfigError(
      'PROVIDER_NOT_CONFIGURED',
      providerConfigurationIssue(provider.id) ?? `${provider.name} 尚未配置必要的环境变量。`,
      409,
    );
  }
  const models = providerModels(provider);
  const model = parsed.data.model || models[0];
  if (!model || (models.length > 0 && !models.includes(model))) {
    throw new LlmConfigError('INVALID_MODEL', '所选模型不在当前 Provider 的可用模型列表中');
  }
  const next = { ...stored, activeProvider: provider.id, activeModel: model, status: provider.id };
  await updateJson('llm-config.json', storedConfigSchema, () => [next]);
  return getPublicLlmConfig();
}

export async function testLlmSelection(input: unknown) {
  const parsed = z.object({
    provider: providerIdSchema.optional(),
    model: z.string().trim().optional(),
  }).strict().safeParse(input);
  if (!parsed.success) throw new LlmConfigError('INVALID_MODEL', 'Provider 测试参数无效');
  const current = await getEffectiveLlmSelection();
  const selection = {
    provider: parsed.data.provider || current.provider,
    model: parsed.data.model || (parsed.data.provider ? '' : current.model),
  };
  try {
    const provider = createLlmProvider({ provider: selection.provider, model: selection.model });
    const reply = await provider.generate([
      { role: 'system', content: '只回复 OK。' },
      { role: 'user', content: '连接测试' },
    ], { temperature: 0, maxTokens: 10, context: { task: 'connection-test' } });
    return { ok: true, provider: provider.provider, model: provider.model, reply: reply.slice(0, 80) };
  } catch (error: unknown) {
    if (error instanceof ProviderConfigError) throw error;
    throw new ProviderConfigError(error instanceof Error ? `Provider 测试失败：${error.message}` : 'Provider 测试失败');
  }
}
