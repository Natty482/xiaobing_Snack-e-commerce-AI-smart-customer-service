import type { Metadata } from 'next';
import { PlannerManager } from '@/components/planner-manager';
import { getPlannerManagementState } from '@/lib/agent/planner-config';

export const metadata: Metadata = { title: 'Planner 管理 · SnackOps' };
export const dynamic = 'force-dynamic';

export default async function PlannerPage() {
  const state = await getPlannerManagementState();
  return (
    <>
      <div className="page-title"><div><h1>Planner 管理</h1><p>编辑 Planner Prompt、能力边界和强制能力，并预览真实校验结果。</p></div><span className="status">v{state.config.version}</span></div>
      <PlannerManager initialConfig={state.config} initialVersions={state.versions} availableSkills={state.availableSkills} availableTools={state.availableTools} />
    </>
  );
}
