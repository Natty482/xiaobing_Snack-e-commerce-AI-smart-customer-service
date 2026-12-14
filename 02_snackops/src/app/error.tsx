'use client';
import { Button } from '@/components/ui/button';
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <section className="panel p-8" role="alert"><h1>工作台暂时无法加载</h1><p className="my-4 muted">请确认数据文件有效并稍后重试。</p><Button onClick={reset}>重试</Button></section>; }
