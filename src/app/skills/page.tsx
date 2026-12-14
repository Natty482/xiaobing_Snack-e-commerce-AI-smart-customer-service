import type { Metadata } from 'next';
import { SkillManager } from '@/components/skill-manager';
import { getAllSkills, listSkillVersions } from '@/lib/skill-registry';

export const metadata: Metadata = { title: 'Skill 技能库 · SnackOps' };
export const dynamic = 'force-dynamic';

export default async function SkillsPage() {
  const skills = await getAllSkills();
  const versionRows = await Promise.all(skills.map(async skill => [skill.id, await listSkillVersions(skill.id)] as const));
  const initialVersions = Object.fromEntries(versionRows);
  return (
    <>
      <div className="page-title">
        <div><h1>Skill 技能库</h1><p>管理 Agent 客服能力、启用状态、提示词和可审计版本。</p></div>
        <span className="status">{skills.filter(skill => skill.enabled).length} / {skills.length} 已启用</span>
      </div>
      <SkillManager initialSkills={skills} initialVersions={initialVersions} />
    </>
  );
}
