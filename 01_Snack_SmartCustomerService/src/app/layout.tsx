import "./globals.css";
export const metadata = {
  title: "小饼同学 · 零食店 AI 客服 V3",
  description: "体验订单查询、零食推荐和偏好记忆",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
