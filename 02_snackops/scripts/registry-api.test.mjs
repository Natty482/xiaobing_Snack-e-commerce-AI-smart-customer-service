import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupVersionStore } from './version-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restoreVersionStore = await backupVersionStore();
after(restoreVersionStore);

async function request(path, init) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...init?.headers,
    },
    signal: AbortSignal.timeout(15_000),
  });
}

async function json(path, init) {
  const response = await request(path, init);
  assert.ok(response.ok, `${init?.method || 'GET'} ${path} returned ${response.status}`);
  return response.json();
}

test('注册表 API 返回完整元数据，并按启用状态过滤 Skill', async () => {
  const skills = await json('/api/skills');
  const tools = await json('/api/tools');
  assert.equal(skills.data.length, 13);
  assert.equal(tools.data.length, 6);

  const target = skills.data.find((skill) => skill.id === 'need-extraction');
  assert.ok(target);
  try {
    const disabled = await json(`/api/skills/${target.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: false }),
    });
    assert.equal(disabled.data.enabled, false);
    const enabled = await json('/api/skills?enabled=true');
    assert.ok(enabled.data.every((skill) => skill.id !== target.id));
  } finally {
    await json(`/api/skills/${target.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: true }),
    });
  }
});

test('停用 Tool 后，启用列表不再包含它', async () => {
  const target = await json('/api/tools/query_products');
  try {
    await json(`/api/tools/${target.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: false }),
    });
    const enabled = await json('/api/tools?enabled=true');
    assert.ok(enabled.data.every((tool) => tool.id !== target.data.id));
  } finally {
    await json(`/api/tools/${target.data.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled: true }),
    });
  }
});

test('Tool 测试读取真实商品 JSON', async () => {
  const result = await json('/api/tools/query_products/test', {
    method: 'POST',
    body: JSON.stringify({ query: '坚果' }),
  });
  assert.ok(result.data.length > 0);
  assert.ok(result.data.every((product) => product.name.includes('坚果')));
  assert.equal(typeof result.data[0].price, 'number');
  assert.ok(Array.isArray(result.data[0].allergens));
});

test('Skill 修改前自动快照，并且版本 diff 可读取', async () => {
  const current = await json('/api/skills/risk-check');
  const original = current.data;
  try {
    const changed = await json('/api/skills/risk-check', {
      method: 'PUT',
      body: JSON.stringify({
        content: `${original.systemPrompt}\n\n<!-- 版本验收标记 -->`,
        changeNote: '验证修改前快照与 diff',
      }),
    });
    assert.match(changed.data.systemPrompt, /版本验收标记/);

    const versions = await json('/api/skills/risk-check/versions');
    const snapshot = versions.data.find((version) => version.changeNote === '自动快照：修改前保留当前版本');
    assert.ok(snapshot, '修改前应自动生成当前版本快照');
    assert.equal(snapshot.hash.length, 64);

    const detail = await json(`/api/skills/risk-check/versions/${snapshot.id}`);
    assert.equal(detail.data.content, original.systemPrompt);

    const diff = await json(`/api/skills/risk-check/diff?from=${snapshot.id}&to=current`);
    assert.equal(diff.data.hasChanges, true);
    assert.ok(diff.data.lines.some((line) => line.type === 'add' && line.text.includes('版本验收标记')));

    const manual = await json('/api/skills/risk-check/versions', {
      method: 'POST',
      body: JSON.stringify({ changeNote: '版本验收手动快照' }),
    });
    assert.equal(manual.data.skillId, 'risk-check');
    const refreshedPage = await (await request('/skills')).text();
    assert.match(refreshedPage, /版本验收手动快照/);
  } finally {
    await json('/api/skills/risk-check', {
      method: 'PUT',
      body: JSON.stringify({
        content: original.systemPrompt,
        changeNote: '恢复验收前内容',
      }),
    });
  }
});

test('Skill 路径穿越在写文件前被拒绝', async () => {
  const response = await request('/api/skills/risk-check', {
    method: 'PUT',
    body: JSON.stringify({
      content: 'blocked',
      filePath: '../../outside-project.md',
      changeNote: 'path traversal test',
    }),
  });
  assert.equal(response.status, 400);
});

test('Skill、Tool 与 Catalog 页面可访问', async () => {
  for (const path of ['/skills', '/tools', '/catalog']) {
    const response = await request(path);
    assert.equal(response.status, 200, `${path} returned ${response.status}`);
  }
});
