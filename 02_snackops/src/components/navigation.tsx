'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Cookie, LayoutDashboard, BookOpen, Wrench, Database, BrainCircuit, Bot, MessageCircle, Gauge, FlaskConical } from 'lucide-react';
import { cn } from '@/lib/utils';
const links = [['/','Agent 工作台',LayoutDashboard],['/ops','运营中心',Gauge],['/eval','Eval 评测',FlaskConical],['/demo','客服体验',MessageCircle],['/planner','Planner 管理',BrainCircuit],['/skills','Skill 技能库',BookOpen],['/tools','Tool 工具库',Wrench],['/models','模型管理',Bot],['/catalog','业务数据',Database]] as const;
export function Navigation() {
  const pathname = usePathname();
  return <aside className="sidebar"><Link href="/" className="brand"><Cookie size={29}/><span>SnackOps<small>零食客服 · 运营工作台</small></span></Link><div className="workspace-label">工作空间 / 演示店铺</div><nav aria-label="主导航">{links.map(([href,label,Icon]) => <Link key={href} href={href} aria-current={pathname === href ? 'page' : undefined} className={cn('nav-link',pathname === href && 'active')}><Icon size={18}/>{label}</Link>)}</nav><div className="sidebar-footer"><span className="status">本地演示模式</span><p>知识驱动服务，每一步可追溯。</p><small>SnackOps / v0.1.0</small></div></aside>;
}
