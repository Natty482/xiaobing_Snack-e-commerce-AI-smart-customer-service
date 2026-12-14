import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import { Navigation } from '@/components/navigation';
import './globals.css';

export const metadata: Metadata = { title: 'SnackOps · 客服运营工作台', description: '零食电商 Agent、技能、工具和评测运营平台' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body><Navigation/><div className="main-shell"><header className="topbar"><span>运营工作空间 <span className="muted"> / 零食旗舰店</span></span><span className="status">演示数据</span></header><main>{children}</main><footer>SnackOps · 让每一次服务都有据可循 <span>单进程 JSON 存储</span></footer></div><Toaster richColors position="top-right"/></body></html>;
}
