'use client';
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="zh-CN"><body><main><h1>SnackOps 暂时无法启动</h1><p>请检查服务状态后重试。</p><button onClick={reset}>重试</button></main></body></html>;
}
