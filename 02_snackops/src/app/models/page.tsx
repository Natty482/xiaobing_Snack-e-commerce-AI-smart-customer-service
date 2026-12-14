import type { Metadata } from 'next';
import { ModelsManager } from '@/components/models-manager';
import { getPublicLlmConfig } from '@/lib/llm/config';

export const metadata: Metadata = { title: '模型管理 · SnackOps' };
export const dynamic = 'force-dynamic';

export default async function ModelsPage() {
  const config = await getPublicLlmConfig();
  return (
    <>
      <div className="page-title"><div><h1>模型管理</h1><p>切换 Agent Provider，检查环境变量和连接状态。</p></div><span className="status">{config.activeProvider}</span></div>
      <ModelsManager initialConfig={config} />
    </>
  );
}
