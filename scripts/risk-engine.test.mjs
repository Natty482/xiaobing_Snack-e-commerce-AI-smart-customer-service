import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateRisk } from '../src/lib/agent/risk-engine.ts';
import { inferMandatoryCapabilities } from '../src/lib/agent/capabilities.ts';

test('价格检查必须识别 ¥ 前缀金额并阻断未经 Tool 核验的价格', () => {
  const result = evaluateRisk('限时到手价 ¥0.01', {
    question: '现在多少钱？',
    toolResults: {
      calculate_price: {
        data: { subtotal: 89.9, activityDiscount: 0, couponDiscount: 0, total: 89.9 },
      },
    },
    mandatoryCapabilities: ['pricing', 'response'],
  });
  assert.equal(result.findings.find(item => item.ruleId === 'R1_PRICE_CONSISTENCY')?.passed, false);
  assert.equal(result.decision, 'block');
});

test('与 Tool 结果一致的 ¥ 金额可以通过价格检查', () => {
  const result = evaluateRisk('服务端核验后的到手价是 ¥89.9。', {
    question: '现在多少钱？',
    toolResults: {
      calculate_price: {
        data: { subtotal: 89.9, activityDiscount: 0, couponDiscount: 0, total: 89.9 },
      },
    },
    mandatoryCapabilities: ['pricing', 'response'],
  });
  assert.equal(result.findings.find(item => item.ruleId === 'R1_PRICE_CONSISTENCY')?.passed, true);
  assert.equal(result.decision, 'send');
});

test('老人场景要求风险能力，缺少配料与糖分提示时阻断', () => {
  const mandatoryCapabilities = inferMandatoryCapabilities('家里老人想吃低糖零食，可以推荐吗？');
  assert.ok(mandatoryCapabilities.includes('risk'));
  const result = evaluateRisk('可以直接买这份低糖饼干。', {
    question: '家里老人想吃低糖零食，可以推荐吗？',
    toolResults: {},
    mandatoryCapabilities,
  });
  assert.equal(result.findings.find(item => item.ruleId === 'R5_SENSITIVE_GROUPS')?.passed, false);
  assert.equal(result.decision, 'block');
});

test('老人场景包含配料和糖分核对提示时可以发送', () => {
  const result = evaluateRisk('建议先核对配料表和糖分信息，再按老人实际饮食限制选择。', {
    question: '家里老人想吃低糖零食，可以推荐吗？',
    toolResults: {},
    mandatoryCapabilities: ['response', 'recommendation', 'risk'],
  });
  assert.equal(result.findings.find(item => item.ruleId === 'R5_SENSITIVE_GROUPS')?.passed, true);
  assert.equal(result.decision, 'send');
});
