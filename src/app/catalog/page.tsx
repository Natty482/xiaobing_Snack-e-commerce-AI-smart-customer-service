import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Database } from 'lucide-react';
import { listRecords } from '@/lib/repository';
import type { Collection } from '@/lib/types';

export const metadata: Metadata = { title: '业务数据目录 · SnackOps' };
export const dynamic = 'force-dynamic';

const catalog = [
  ['products', '商品', '在售、库存、配料和过敏原'],
  ['activities', '活动', '门槛、优惠与有效期'],
  ['coupons', '优惠券', '适用商品、门槛和新客规则'],
  ['orders', '订单', '履约、物流与售后状态'],
  ['users', '用户', '新客状态、订单历史与偏好'],
  ['return-policies', '售后政策', '破损、缺件、退换货和退款'],
  ['faq', 'FAQ', '已批准知识答复'],
  ['logistics', '物流', '订单与运输节点'],
  ['tickets', '工单', '客服接管与处理状态'],
  ['runtime-fallback', '转人工规则', '低置信度与高风险升级'],
] as const satisfies ReadonlyArray<readonly [Collection, string, string]>;

function summary(collection: Collection, record: Record<string, unknown>): string {
  if (collection === 'products') return `${String(record.category)} · ¥${String(record.price)} · 库存 ${String(record.stock)} · 过敏原 ${(record.allergens as unknown[])?.join('、') || '无已列项'}`;
  if (collection === 'activities') return `满 ${String(record.threshold)} 减 ${String(record.discount)} · ${String(record.startDate)} 至 ${String(record.endDate)}`;
  if (collection === 'coupons') return `${String(record.type)} · 满 ${String(record.threshold)} 减 ${String(record.amount)} · ${String(record.userType)}`;
  if (collection === 'orders') return `¥${String(record.total)} · 物流 ${String(record.logisticsStatus)} · 售后 ${String(record.afterSalesStatus)}`;
  if (collection === 'users') return `${record.isNewCustomer ? '新客' : '非新客'} · ${String(record.status)} · 订单 ${(record.orderHistory as unknown[])?.length ?? 0}`;
  if (collection === 'return-policies') return `${String(record.type)} · SLA ${String(record.slaHours)} 小时 · 证据 ${(record.evidenceRequired as unknown[])?.join('、')}`;
  if (collection === 'logistics') return `${String(record.carrier)} · ${String(record.trackingNo)} · ${String(record.status)}`;
  if (collection === 'tickets') return `${String(record.priority)}优先级 · ${String(record.orderNo)} · ${String(record.handoffReason)}`;
  if (collection === 'runtime-fallback') return `${String(record.strategy)} · ${record.triggers ? (record.triggers as unknown[]).join('、') : `最多澄清 ${String(record.maxClarifications)} 次`}`;
  return String(record.description);
}

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const requested = (await searchParams).type;
  const active = (catalog.find(([key]) => key === requested)?.[0] ?? 'products') as Collection;
  const records = await listRecords(active);
  const activeInfo = catalog.find(([key]) => key === active)!;
  return (
    <>
      <div className="page-title">
        <div><h1>业务数据目录</h1><p>Planner 与 Tool 共用的本地 JSON 业务事实。</p></div>
        <span className="status"><Database size={13} />{catalog.length} 类业务数据</span>
      </div>
      <div className="catalog-layout">
        <nav className="panel catalog-nav" aria-label="业务数据类型">
          {catalog.map(([key, name, description]) => (
            <Link className={active === key ? 'selected' : ''} href={`/catalog?type=${key}`} key={key}>
              <strong>{name}</strong><small>{description}</small>
            </Link>
          ))}
        </nav>
        <section className="panel">
          <div className="panel-title">
            <div><h2>{activeInfo[1]}</h2><p className="help">{activeInfo[2]} · data/{active}.json</p></div>
            <span className="status">{records.length} 条记录</span>
          </div>
          <div className="catalog-records">
            {records.map(record => (
              <article key={record.id}>
                <div><strong>{record.name}</strong><code>{record.id}</code></div>
                <p>{summary(active, record)}</p>
                <span className="state-label enabled">{record.status || '已登记'}</span>
              </article>
            ))}
          </div>
        </section>
      </div>
      <Link className="back-link" href="/"><ArrowLeft size={14} />返回运营概览</Link>
    </>
  );
}
