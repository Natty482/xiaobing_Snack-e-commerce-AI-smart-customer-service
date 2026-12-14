import type { Metadata } from 'next';
import { ToolManager } from '@/components/tool-manager';
import { getTools } from '@/lib/tool-registry';

export const metadata: Metadata = { title: 'Tool 工具库 · SnackOps' };
export const dynamic = 'force-dynamic';

export default async function ToolsPage() {
  const tools = await getTools();
  return (
    <>
      <div className="page-title">
        <div><h1>Tool 工具库</h1><p>查看数据契约、管理启用状态，并用真实业务数据运行测试。</p></div>
        <span className="status">{tools.filter(tool => tool.enabled).length} / {tools.length} 已启用</span>
      </div>
      <ToolManager initialTools={tools} />
    </>
  );
}
