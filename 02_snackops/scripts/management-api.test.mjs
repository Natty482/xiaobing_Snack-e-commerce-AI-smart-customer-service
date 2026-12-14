import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupDataFiles } from './data-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restore = await backupDataFiles([
  'skills.json',
  'skill-versions.json',
  'planner-config.json',
  'planner-versions.json',
  'llm-config.json',
  'runs.json',
]);
after(restore);

async function request(path, init) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(20_000),
  });
}

async function json(path, init) {
  const response = await request(path, init);
  const body = await response.json();
  assert.ok(response.ok, `${init?.method || 'GET'} ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

async function runAgent(question) {
  const response = await request('/api/agent/run', {
    method: 'POST',
    body: JSON.stringify({ question, source: 'management-test' }),
  });
  assert.equal(response.status, 200);
  const events = (await response.text()).split('\n').filter(Boolean).map(line => JSON.parse(line));
  return events.find(event => event.type === 'final').run;
}

test('Skill 编辑保存后刷新仍生效，并保留修改前版本', async () => {
  const original = await json('/api/skills/risk-check');
  const marker = `\n\n<!-- management ${Date.now()} -->`;
  try {
    await json('/api/skills/risk-check', {
      method: 'PUT',
      body: JSON.stringify({
        content: `${original.data.systemPrompt}${marker}`,
        changeNote: '管理后台保存回归',
      }),
    });
    const refreshed = await json('/api/skills/risk-check');
    assert.ok(refreshed.data.systemPrompt.endsWith(marker.trim()));
    const versions = await json('/api/skills/risk-check/versions');
    assert.ok(versions.data.some(version => version.content === original.data.systemPrompt));
  } finally {
    await json('/api/skills/risk-check', {
      method: 'PUT',
      body: JSON.stringify({
        content: original.data.systemPrompt,
        changeNote: '恢复 Skill 管理测试',
      }),
    });
  }
});

test('Tool 测试返回服务端真实结果、耗时和结构错误', async () => {
  const success = await json('/api/tools/query_products/test', {
    method: 'POST',
    body: JSON.stringify({ query: '坚果' }),
  });
  assert.equal(success.data[0].id, 'products-1');
  assert.equal(typeof success.durationMs, 'number');
  assert.ok(success.durationMs >= 0);
  assert.equal(success.meta.toolId, 'query_products');

  const failureResponse = await request('/api/tools/query_products/test', {
    method: 'POST',
    body: JSON.stringify({ limit: 0 }),
  });
  assert.equal(failureResponse.status, 400);
  const failure = await failureResponse.json();
  assert.equal(failure.error.code, 'TOOL_INPUT_INVALID');
});

test('Planner 配置持久化，预览随启用能力变化并显示校验错误', async () => {
  const initial = await json('/api/planner');
  assert.match(initial.data.prompt, /Planner/);
  assert.ok(Array.isArray(initial.data.allowedSkills));
  assert.ok(Array.isArray(initial.data.versions));

  const allowedTools = initial.data.allowedTools.filter(id => id !== 'query_products');
  const saved = await json('/api/planner', {
    method: 'PUT',
    body: JSON.stringify({
      allowedSkills: initial.data.allowedSkills,
      allowedTools,
      mandatoryCapabilities: initial.data.mandatoryCapabilities,
      prompt: `${initial.data.prompt}\n\n<!-- planner management test -->`,
      changeNote: 'Planner 管理回归',
    }),
  });
  assert.ok(saved.data.prompt.includes('planner management test'));

  const preview = await json('/api/planner/preview', {
    method: 'POST',
    body: JSON.stringify({ question: '推荐一个坚果零食' }),
  });
  assert.equal(preview.data.validation.valid, false);
  assert.ok(preview.data.validation.errors.some(error => error.code === 'MANDATORY_TOOL_MISSING'));

  await json('/api/planner', {
    method: 'PUT',
    body: JSON.stringify({
      allowedSkills: initial.data.allowedSkills,
      allowedTools: initial.data.allowedTools,
      mandatoryCapabilities: initial.data.mandatoryCapabilities,
      prompt: initial.data.prompt,
      changeNote: '恢复 Planner 管理测试',
    }),
  });
});

test('Planner 预览读取 Tool 当前启用状态', async () => {
  const disable = await request('/api/tools/query_products', {
    method: 'PATCH',
    body: JSON.stringify({ enabled: false }),
  });
  assert.equal(disable.status, 200);
  try {
    const preview = await json('/api/planner/preview', {
      method: 'POST',
      body: JSON.stringify({ question: '推荐一个坚果零食' }),
    });
    assert.equal(preview.data.validation.valid, false);
    assert.ok(preview.data.validation.errors.some(error => error.capabilityId === 'query_products'));
  } finally {
    await json('/api/tools/query_products', {
      method: 'PATCH',
      body: JSON.stringify({ enabled: true }),
    });
  }
});

test('Planner 并发保存串行快照，不重复保存旧配置', async () => {
  const initial = await json('/api/planner');
  const original = initial.data;
  const versionCount = initial.data.versions.length;
  try {
    const responses = await Promise.all([
      request('/api/planner', {
        method: 'PUT',
        body: JSON.stringify({
          version: original.version,
          prompt: `${original.prompt}\n\n<!-- planner concurrent A -->`,
          allowedSkills: original.allowedSkills,
          allowedTools: original.allowedTools,
          mandatoryCapabilities: original.mandatoryCapabilities,
          changeNote: 'Planner 并发 A',
        }),
      }),
      request('/api/planner', {
        method: 'PUT',
        body: JSON.stringify({
          version: original.version,
          prompt: `${original.prompt}\n\n<!-- planner concurrent B -->`,
          allowedSkills: original.allowedSkills,
          allowedTools: original.allowedTools,
          mandatoryCapabilities: original.mandatoryCapabilities,
          changeNote: 'Planner 并发 B',
        }),
      }),
    ]);
    for (const response of responses) assert.ok(response.ok, `planner save returned ${response.status}`);
    const refreshed = await json('/api/planner');
    const added = refreshed.data.versions.slice(0, refreshed.data.versions.length - versionCount);
    assert.equal(added.length, 2);
    assert.equal(added.filter(version => version.prompt === original.prompt).length, 1);
  } finally {
    await json('/api/planner', {
      method: 'PUT',
      body: JSON.stringify({
        version: original.version,
        prompt: original.prompt,
        allowedSkills: original.allowedSkills,
        allowedTools: original.allowedTools,
        mandatoryCapabilities: original.mandatoryCapabilities,
        changeNote: '恢复 Planner 并发测试',
      }),
    });
  }
});

test('LLM 配置只返回环境变量存在性，不泄露密钥原文', async () => {
  const response = await fetch(`${base}/api/llm-config`);
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.equal(text.includes(process.env.OPENAI_API_KEY || '__missing__'), false);
  assert.equal(text.includes(process.env.COZE_API_TOKEN || '__missing__'), false);
  assert.equal(text.includes('apiKey'), false);
  const payload = JSON.parse(text);
  assert.equal(payload.data.activeProvider, 'classroom-fixture');
  assert.ok(payload.data.providers.every(provider => provider.env.every(item => typeof item.present === 'boolean')));
});

test('Provider 切换影响后续运行，fixture 连接测试成功', async () => {
  const models = await json('/api/llm-config');
  const fixture = models.data.providers.find(provider => provider.id === 'classroom-fixture');
  const nextModel = fixture.models.find(model => model !== models.data.activeModel);
  assert.ok(nextModel);

  const switched = await json('/api/llm-config/switch', {
    method: 'POST',
    body: JSON.stringify({ provider: 'classroom-fixture', model: nextModel }),
  });
  assert.equal(switched.data.activeModel, nextModel);

  const connection = await json('/api/llm-config/test', {
    method: 'POST',
    body: JSON.stringify({ provider: 'classroom-fixture', model: nextModel }),
  });
  assert.equal(connection.data.ok, true);
  assert.equal(connection.data.provider, 'classroom-fixture');

  const run = await runAgent('推荐一个办公室零食');
  assert.equal(run.provider, 'classroom-fixture');
  assert.equal(run.model, nextModel);

  await json('/api/llm-config/switch', {
    method: 'POST',
    body: JSON.stringify({ provider: 'classroom-fixture', model: 'snackops-fixture-v1' }),
  });
});

test('真实 Provider 缺配置时切换和测试返回结构化错误', async () => {
  const switchResponse = await request('/api/llm-config/switch', {
    method: 'POST',
    body: JSON.stringify({ provider: 'openai-compatible' }),
  });
  assert.ok([400, 409].includes(switchResponse.status));
  const switchError = await switchResponse.json();
  assert.equal(switchError.error.code, 'PROVIDER_NOT_CONFIGURED');

  const testResponse = await request('/api/llm-config/test', {
    method: 'POST',
    body: JSON.stringify({ provider: 'openai-compatible' }),
  });
  assert.equal(testResponse.status, 503);
  const testError = await testResponse.json();
  assert.equal(testError.error.code, 'PROVIDER_CONFIG_ERROR');
  assert.match(testError.error.message, /OPENAI_API_KEY/);
});

test('Planner 与 Models 页面可访问', async () => {
  for (const path of ['/planner', '/models']) {
    assert.equal((await request(path)).status, 200, path);
  }
});
