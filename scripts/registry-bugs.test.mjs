import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { backupVersionStore } from './version-test-backup.mjs';

const base = `http://localhost:${process.env.DEPLOY_RUN_PORT || 5000}`;
const restoreVersionStore = await backupVersionStore();
after(restoreVersionStore);

async function request(path, init) {
  return fetch(`${base}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(15_000),
  });
}

async function json(path, init) {
  const response = await request(path, init);
  const body = await response.json();
  assert.ok(response.ok, `${init?.method || 'GET'} ${path} returned ${response.status}: ${JSON.stringify(body)}`);
  return body;
}

test('优惠券工具按实际新客身份和通用适用范围过滤', async () => {
  const oldCustomer = await json('/api/tools/query_coupons/test', {
    method: 'POST',
    body: JSON.stringify({ userId: 'users-1', productId: 'products-1', orderAmount: 120 }),
  });
  assert.deepEqual(oldCustomer.data.map(coupon => coupon.id), ['coupons-2']);

  const newCustomer = await json('/api/tools/query_coupons/test', {
    method: 'POST',
    body: JSON.stringify({ userId: 'users-2', productId: 'products-1', orderAmount: 120 }),
  });
  assert.deepEqual(newCustomer.data.map(coupon => coupon.id).sort(), ['coupons-1', 'coupons-2']);
});

test('价格工具不把活动应用到不适用的商品', async () => {
  const result = await json('/api/tools/calculate_price/test', {
    method: 'POST',
    body: JSON.stringify({
      items: [{ productId: 'products-2', quantity: 10 }],
      activityId: 'activities-1',
    }),
  });
  assert.equal(result.data.subtotal, 199);
  assert.equal(result.data.activityDiscount, 0);
  assert.equal(result.data.total, 199);
});

test('价格工具按 9 折规则计算百分比活动', async () => {
  const result = await json('/api/tools/calculate_price/test', {
    method: 'POST',
    body: JSON.stringify({
      items: [{ productId: 'products-2', quantity: 2 }],
      activityId: 'activities-2',
    }),
  });
  assert.equal(result.data.subtotal, 39.8);
  assert.equal(result.data.activityDiscount, 3.98);
  assert.equal(result.data.total, 35.82);
});

test('不可叠加的活动与优惠券同时使用时拒绝计算', async () => {
  const response = await request('/api/tools/calculate_price/test', {
    method: 'POST',
    body: JSON.stringify({
      items: [{ productId: 'products-1', quantity: 3 }],
      activityId: 'activities-1',
      couponId: 'coupons-2',
    }),
  });
  assert.equal(response.status, 400);
});

test('畸形 JSON 返回 400 而不是 500', async () => {
  for (const [path, method] of [
    ['/api/skills/risk-check', 'PUT'],
    ['/api/skills/risk-check/versions', 'POST'],
    ['/api/tools/query_products/test', 'POST'],
  ]) {
    const response = await request(path, { method, body: 'not-json' });
    assert.equal(response.status, 400, `${method} ${path}`);
  }
});

test('PATCH 只能启停，不能绕过版本快照修改版本字段', async () => {
  const original = await json('/api/skills/need-extraction');
  try {
    const response = await request('/api/skills/need-extraction', {
      method: 'PATCH',
      body: JSON.stringify({ version: '9.9.9' }),
    });
    assert.equal(response.status, 400);
  } finally {
    const current = await json('/api/skills/need-extraction');
    if (current.data.version !== original.data.version) {
      await json('/api/skills/need-extraction', {
        method: 'PUT',
        body: JSON.stringify({
          content: original.data.systemPrompt,
          version: original.data.version,
          changeNote: '修复测试恢复版本号',
        }),
      });
    }
  }
});

test('并发修改串行保存前序版本，不重复快照旧正文', async () => {
  const skillId = 'conversation-summary';
  const original = await json(`/api/skills/${skillId}`);
  const first = `${original.data.systemPrompt}\n\n<!-- 并发版本 A -->`;
  const second = `${original.data.systemPrompt}\n\n<!-- 并发版本 B -->`;
  const initialVersions = await json(`/api/skills/${skillId}/versions`);
  try {
    const responses = await Promise.all([
      request(`/api/skills/${skillId}`, {
        method: 'PUT',
        body: JSON.stringify({ content: first, changeNote: '并发版本 A' }),
      }),
      request(`/api/skills/${skillId}`, {
        method: 'PUT',
        body: JSON.stringify({ content: second, changeNote: '并发版本 B' }),
      }),
    ]);
    for (const response of responses) assert.ok(response.ok, `concurrent save returned ${response.status}`);

    const versions = await json(`/api/skills/${skillId}/versions`);
    const added = versions.data.slice(0, versions.data.length - initialVersions.data.length);
    assert.equal(added.length, 2);
    assert.deepEqual(
      added.map(version => version.content).sort(),
      [original.data.systemPrompt, first === (await json(`/api/skills/${skillId}`)).data.systemPrompt ? second : first].sort(),
    );
  } finally {
    await json(`/api/skills/${skillId}`, {
      method: 'PUT',
      body: JSON.stringify({
        content: original.data.systemPrompt,
        changeNote: '恢复并发测试前正文',
      }),
    });
  }
});
