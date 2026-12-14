import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { answerFaq } from '../src/lib/faq.ts';
const faqs = JSON.parse(await readFile(new URL('../data/faq.json', import.meta.url), 'utf8'));

test('多意图保留全部答案，过敏提示优先且不依赖 FAQ 顺序', () => {
  for (const rows of [faqs, [...faqs].reverse()]) {
    const result = answerFaq('我对坚果过敏，可以吃吗？什么时候发货？如何退货？', rows);
    assert.equal(result.status, '已完成');
    assert.equal(result.matchedFaqIds.length, 3);
    assert.match(result.description, /请勿食用/);
    assert.match(result.description, /48 小时/);
    assert.match(result.description, /申请售后/);
    assert.ok(result.description.indexOf('请勿食用') < result.description.indexOf('48 小时'));
  }
});
test('单意图保持原答案，未知问题转人工', () => {
  assert.equal(answerFaq('什么时候发货？', faqs).description, faqs[0].description);
  const unknown = answerFaq('发票抬头怎么修改？', faqs);
  assert.equal(unknown.status, '待接管');
  assert.deepEqual(unknown.matchedFaqIds, []);
});
test('未发布、空关键词或缺失关键词的 FAQ 不作为答案', () => {
  const rows = [{...faqs[0], status:'草稿'}, {...faqs[1], keyword:''}, {...faqs[2], keyword:undefined}];
  assert.equal(answerFaq('发货 undefined', rows).status, '待接管');
});
