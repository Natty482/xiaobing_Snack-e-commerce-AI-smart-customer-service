import { SnackChat } from '@/components/coze-chat-panel';
import '../coze-chat.css';

export const metadata = {
  title: '小饼同学 · 零食小助手',
  description: '查询订单物流、挑选零食和管理口味偏好。',
};

export default function DemoPage() {
  return <SnackChat />;
}
