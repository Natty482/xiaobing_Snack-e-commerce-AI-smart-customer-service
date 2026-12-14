import 'server-only';
import { recordSchema, type Collection } from './types';
import { readJson, updateJson } from './store';
import { answerFaq } from './faq';
export const recordsSchema = recordSchema.array();
export const listRecords = (collection: Collection) => readJson(`${collection}.json`, recordsSchema);
export async function createRun(question: string) {
  const answer = answerFaq(question, await listRecords('faq'));
  const run = {
    id: crypto.randomUUID(), name: question, ...answer,
    createdAt: new Date().toISOString(), mode: '演示',
    steps: ['识别咨询意图', '查询本地 FAQ', answer.matchedFaqIds.length ? '返回知识库答复' : '转人工处理'],
  };
  await updateJson('runs.json', recordsSchema, rows => [run, ...rows]);
  return run;
}
