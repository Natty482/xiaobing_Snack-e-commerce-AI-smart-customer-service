import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isProviderConfigured,
  providerConfigurationIssue,
} from '../src/lib/llm/provider-status.ts';

test('classroom-fixture 无需外部配置', () => {
  assert.equal(isProviderConfigured('classroom-fixture', {}), true);
});

test('OpenAI-compatible 必须同时配置密钥、地址和模型', () => {
  const partial = {
    OPENAI_API_KEY: 'replace-with-test-key',
    OPENAI_BASE_URL: 'http://127.0.0.1:9/v1',
  };
  assert.equal(isProviderConfigured('openai-compatible', partial), false);
  assert.match(providerConfigurationIssue('openai-compatible', partial) ?? '', /LLM_MODEL/);
  assert.equal(isProviderConfigured('openai-compatible', {
    ...partial,
    LLM_MODEL: 'demo-model',
  }), true);
});

test('Coze 缺少令牌时返回包含 fixture 降级方式的错误', () => {
  const issue = providerConfigurationIssue('coze', {});
  assert.match(issue ?? '', /COZE_API_TOKEN/);
  assert.match(issue ?? '', /classroom-fixture/);
  assert.equal(isProviderConfigured('coze', { COZE_CODING_API_KEY: 'replace-with-test-key' }), true);
});
