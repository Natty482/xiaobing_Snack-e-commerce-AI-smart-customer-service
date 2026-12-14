import Link from "next/link";
export default function NotFound(){return <div className="empty"><h1>页面不存在</h1><p className="my-4">请从导航选择可用的工作区。</p><Link href="/" className="text-primary underline">返回运营概览</Link></div>;}
