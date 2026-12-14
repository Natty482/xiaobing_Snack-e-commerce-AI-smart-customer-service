import type { Metadata } from 'next';
import { OpsCenter } from '@/components/ops/ops-center';

export const metadata: Metadata = { title: '运营中心 · SnackOps' };
export const dynamic = 'force-dynamic';

export default function OpsPage() {
  return <OpsCenter />;
}
