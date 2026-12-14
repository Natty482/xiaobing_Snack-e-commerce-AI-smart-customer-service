import assert from 'node:assert/strict';
import test from 'node:test';
import { businessDate } from '../src/lib/business-time.ts';

test('业务日期在上海时区凌晨使用当天而不是 UTC 前一天', () => {
  assert.equal(
    businessDate(new Date('2026-12-11T16:30:00.000Z'), 'Asia/Shanghai'),
    '2026-12-12',
  );
});

test('业务日期支持显式时区并对无效时区回退上海', () => {
  const instant = new Date('2026-12-11T16:30:00.000Z');
  assert.equal(businessDate(instant, 'UTC'), '2026-12-11');
  assert.equal(businessDate(instant, 'Invalid/TimeZone'), '2026-12-12');
});
