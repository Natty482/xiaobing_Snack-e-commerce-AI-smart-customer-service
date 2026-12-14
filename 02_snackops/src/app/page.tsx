import { AgentWorkbench } from '@/components/agent-workbench';
import { listRuns } from '@/lib/agent/run-store';
import { getPublicLlmConfig } from '@/lib/llm/config';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const recent = await listRuns(1, 5);
  const provider = await getPublicLlmConfig();
  const configured = provider.providers.find(item => item.id === provider.activeProvider)?.configured ?? false;
  return <AgentWorkbench initialProvider={`${provider.activeProvider} / ${provider.activeModel}${configured ? '' : ' · 配置缺失'}`} recentRuns={recent.data} />;
}
