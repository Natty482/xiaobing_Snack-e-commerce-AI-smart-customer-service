import type { DataRecord } from './types';

/** Local demo matching: include every known intent instead of silently discarding matches. */
export function answerFaq(question: string, faqs: DataRecord[]) {
  const matches = faqs.filter(item => item.status === '已发布' && typeof item.keyword === 'string' && item.keyword.trim().length > 0 && question.includes(item.keyword));
  // Put the existing allergy warning first without changing its approved wording.
  matches.sort((a, b) => Number(b.keyword === '过敏') - Number(a.keyword === '过敏'));
  return {
    status: matches.length ? '已完成' : '待接管',
    description: matches.length
      ? matches.map(item => matches.length > 1 ? `${item.name}：${item.description}` : item.description).join('\n\n')
      : '当前演示知识库未命中，请由人工客服接管。',
    matchedFaqIds: matches.map(item => item.id),
  };
}
