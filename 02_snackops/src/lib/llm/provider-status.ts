export type LlmProviderId = 'classroom-fixture' | 'openai-compatible' | 'coze';
export type LlmEnvironment = Record<string, string | undefined>;

export function providerConfigurationIssue(
  provider: LlmProviderId,
  environment: LlmEnvironment = process.env,
): string | null {
  if (provider === 'classroom-fixture') return null;
  if (provider === 'openai-compatible') {
    const missing = [
      !environment.OPENAI_API_KEY ? 'OPENAI_API_KEY' : '',
      !environment.OPENAI_BASE_URL ? 'OPENAI_BASE_URL' : '',
      !environment.LLM_MODEL ? 'LLM_MODEL' : '',
    ].filter(Boolean);
    return missing.length === 0
      ? null
      : `OpenAI-compatible 配置不完整，缺少 ${missing.join('、')}。请补齐环境变量，或将 Provider 切换到 classroom-fixture 演示稳定模式。`;
  }
  if (!(environment.COZE_API_TOKEN || environment.COZE_CODING_API_KEY)) {
    return 'Coze 配置不完整，缺少 COZE_API_TOKEN。请补齐环境变量，或将 Provider 切换到 classroom-fixture 演示稳定模式。';
  }
  return null;
}

export function isProviderConfigured(
  provider: LlmProviderId,
  environment: LlmEnvironment = process.env,
): boolean {
  return providerConfigurationIssue(provider, environment) === null;
}
