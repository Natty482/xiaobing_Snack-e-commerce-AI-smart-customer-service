import { notFound } from 'next/navigation';
import Link from 'next/link';
import { collectionSchema, collectionNames } from '@/lib/types';
import { listRecords } from '@/lib/repository';
import { RecordList } from '@/components/record-list';
export const dynamic = 'force-dynamic';
const titles: Record<string,string> = { runs:'Agent / Planner 运行记录',tickets:'客服工单',skills:'Skill 技能库',tools:'Tool 工具库',eval_cases:'Eval 评测用例',products:'业务数据', 'llm-config':'运行配置' };
export default async function Workspace({params}:{params:Promise<{collection:string}>}) {
  const parsed=collectionSchema.safeParse((await params).collection);
  if(!parsed.success) notFound();
  const rows=await listRecords(parsed.data);
  return <><div className="page-title"><div><h1>{titles[parsed.data] ?? parsed.data}</h1><p>服务端 JSON 数据源 · 当前阶段支持查看与搜索，运行记录支持真实持久化。</p></div></div><details className="mb-5"><summary className="cursor-pointer text-xs text-primary">浏览全部 22 个数据集合</summary><div className="flex flex-wrap gap-3 py-4">{collectionNames.map(name=><Link className="text-xs underline" key={name} href={`/workspace/${name}`}>{titles[name] ?? name}</Link>)}</div></details><RecordList rows={rows}/></>;
}
