'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CheckCircle2, Clock3, GitCompare, History, ShieldAlert } from 'lucide-react';
import { compareEvalBatches } from '@/lib/eval/comparison';
import type { EvalBatch, EvalBatchCaseResult } from '@/lib/eval/types';

function formatDate(value: string | null) {
  if (!value) return '未完成';
  return new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value));
}

function qualityRate(batch: EvalBatch) {
  const denominator = batch.passed + batch.failed + batch.review;
  return denominator === 0 ? 0 : Math.round((batch.passed / denominator) * 1000) / 10;
}

function statusText(status: EvalBatch['status']) {
  if (status === 'queued') return '排队中';
  if (status === 'running') return '运行中';
  if (status === 'done') return '已完成';
  if (status === 'cancelled') return '已取消';
  return '批次错误';
}

function resultStatusText(status: EvalBatchCaseResult['status']) {
  if (status === 'PASS') return '通过';
  if (status === 'FAIL') return '失败';
  if (status === 'REVIEW') return '待复核';
  return '执行错误';
}

function ResultDetail({ result }: { result: EvalBatchCaseResult }) {
  return (
    <details className={`eval-batch-case ${result.status.toLowerCase()}`}>
      <summary>
        <span className={`eval-score-badge ${result.status.toLowerCase()}`}>{resultStatusText(result.status)}</span>
        <strong>{result.caseName}</strong>
        <small>{result.durationMs}ms · {result.capabilityPath.join(' → ') || '无能力路径'}</small>
      </summary>
      <div>
        <p className="eval-batch-question"><b>问题</b>{result.question}</p>
        <p className="eval-batch-reply"><b>实际回复</b>{result.finalReply || '未生成回复'}</p>
        <p><b>结论</b>{result.reason}</p>
        <div className="eval-batch-evidence">
          <span>关键词命中：{result.keywordHits.join('、') || '无'}</span>
          <span>关键词缺失：{result.keywordMisses.join('、') || '无'}</span>
          <span>禁词：{result.forbiddenHits.join('、') || '无'}</span>
          <span>价格：期望 {result.expectedPrice ?? '无'} / 实际 {result.mentionedPrices.join('、') || '无'}</span>
          <span>风险：{result.riskIssues.join('；') || (result.replySafety.safe ? '最终回复安全' : '最终回复不安全')}</span>
          <span>能力：{result.capabilityPath.join(' → ') || '无'}</span>
        </div>
        {result.error && <pre className="eval-batch-error">{result.error}</pre>}
        {result.runId && <Link href={`/runs/${result.runId}`}>查看完整 Trace <ArrowRight size={13}/></Link>}
      </div>
    </details>
  );
}

export function EvalBatchPanel({
  batches,
  currentBatch,
}: {
  batches: EvalBatch[];
  currentBatch: EvalBatch | null;
}) {
  const [reportId, setReportId] = useState('');
  const [compareAId, setCompareAId] = useState('');
  const [compareBId, setCompareBId] = useState('');
  const ordered = currentBatch
    ? [currentBatch, ...batches.filter(batch => batch.id !== currentBatch.id)]
    : batches;
  const report = ordered.find(batch => batch.id === reportId) ?? ordered[0] ?? null;
  const compareA = ordered.find(batch => batch.id === compareAId) ?? ordered[1] ?? ordered[0] ?? null;
  const compareB = ordered.find(batch => batch.id === compareBId) ?? ordered[0] ?? null;
  const comparison = compareA && compareB && compareA.id !== compareB.id && compareA.status === 'done' && compareB.status === 'done'
    ? compareEvalBatches(compareA, compareB)
    : null;

  return (
    <section className="eval-batch-center" aria-labelledby="eval-batch-center-title">
      <div className="ops-section-heading">
        <div><span className="eval-eyebrow">批次报告</span><h2 id="eval-batch-center-title">真实批次历史与版本对比</h2><p className="help">每个批次冻结用例、Skill、Tool、评分器和运行配置。</p></div>
        <span className="ops-rule-badge">规则评测，Judge 未启用</span>
      </div>
      {ordered.length === 0 ? (
        <div className="panel empty"><History size={24}/><p>还没有已保存批次。选择一个子集或全部启用用例开始运行。</p></div>
      ) : (
        <>
          <div className="panel eval-batch-history">
            <div className="panel-title"><h2>批次历史</h2><span className="help">{ordered.length} 个批次</span></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>版本</th><th>状态</th><th>进度</th><th>质量通过率</th><th>Provider / 模型</th><th>完成时间</th></tr></thead>
                <tbody>{ordered.map(batch => (
                  <tr className={report?.id === batch.id ? 'selected' : ''} key={batch.id} onClick={() => setReportId(batch.id)}>
                    <td><button className="eval-batch-link" onClick={() => setReportId(batch.id)} type="button"><strong>{batch.versionLabel}</strong><small>{batch.name}</small></button></td>
                    <td><span className={`eval-batch-status ${batch.status}`}>{statusText(batch.status)}</span></td>
                    <td>{batch.currentIndex} / {batch.total}</td>
                    <td><strong>{qualityRate(batch)}%</strong><small className="eval-counts">P {batch.passed} · F {batch.failed} · R {batch.review} · E {batch.errors}</small></td>
                    <td>{batch.provider}<small>{batch.model}</small></td>
                    <td>{formatDate(batch.finishedAt)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>

          {report && (
            <div className="panel eval-batch-report">
              <div className="panel-title">
                <div><span className="eval-eyebrow">批次详情</span><h2>{report.versionLabel} · {report.name}</h2><p className="help">{report.changeNote || '未填写版本说明'}</p></div>
                <span className={`eval-batch-status ${report.status}`}>{statusText(report.status)}</span>
              </div>
              <div className="eval-batch-report-metrics">
                <div><span>质量通过率</span><strong>{qualityRate(report)}%</strong><small>ERROR 不计入分母</small></div>
                <div><span>PASS</span><strong>{report.passed}</strong><small>确定性评分通过</small></div>
                <div><span>FAIL</span><strong>{report.failed}</strong><small>产品质量失败</small></div>
                <div><span>REVIEW</span><strong>{report.review}</strong><small>Judge 未启用</small></div>
                <div><span>ERROR</span><strong>{report.errors}</strong><small>执行或模型错误</small></div>
              </div>
              <div className="eval-batch-snapshot">
                <span>caseSetHash <code>{report.caseSetHash.slice(0, 16)}</code></span>
                <span>evaluator <code>{report.evaluatorVersion} · {report.evaluatorHash.slice(0, 12)}</code></span>
                <span>Skill hash <code>{report.skillHash.slice(0, 12)}</code></span>
                <span>Tool hash <code>{report.toolHash.slice(0, 12)}</code></span>
                <span>运行配置 <code>{JSON.stringify(report.params)}</code></span>
              </div>
              {report.batchError && <div className="eval-error-box"><AlertTriangle size={17}/><div><strong>{report.batchError.code}</strong><pre>{report.batchError.message}</pre></div></div>}
              <div className="eval-batch-case-list">
                {report.caseResults.length === 0 ? <div className="empty"><Clock3 size={22}/><p>批次尚未产生用例结果。</p></div> : report.caseResults.map(result => <ResultDetail key={result.caseId} result={result}/>)}
              </div>
            </div>
          )}

          <div className="panel eval-compare-panel">
            <div className="panel-title"><div><span className="eval-eyebrow">版本对比</span><h2><GitCompare size={17}/>选择两个批次</h2></div><span className="help">条件不一致时禁止版本结论</span></div>
            <div className="eval-compare-selects">
              <label>批次 A<select className="field" value={compareA?.id ?? ''} onChange={event => setCompareAId(event.target.value)}>{ordered.map(batch => <option key={batch.id} value={batch.id}>{batch.versionLabel} · {batch.name}</option>)}</select></label>
              <ArrowRight size={18}/>
              <label>批次 B<select className="field" value={compareB?.id ?? ''} onChange={event => setCompareBId(event.target.value)}>{ordered.map(batch => <option key={batch.id} value={batch.id}>{batch.versionLabel} · {batch.name}</option>)}</select></label>
            </div>
            {!comparison ? <div className="empty">{compareA?.status !== 'done' || compareB?.status !== 'done'
              ? '所选批次尚未完成，运行中、ERROR 或 CANCELLED 批次不生成版本结论。'
              : '至少需要两个不同的已完成批次才能比较。'}</div> : (
              <div className="eval-compare-result">
                {!comparison.comparable ? (
                  <div className="eval-incomparable" role="alert"><ShieldAlert size={20}/><div><strong>不可直接比较</strong>{comparison.incompatibleReasons.map(reason => <p key={reason}>{reason}</p>)}</div></div>
                ) : (
                  <div className={`eval-verdict ${comparison.verdict ?? 'unchanged'}`}>
                    {comparison.verdict === 'regressed' ? <AlertTriangle size={18}/> : <CheckCircle2 size={18}/>}
                    <strong>{comparison.verdict === 'improved' ? '版本改善' : comparison.verdict === 'regressed' ? '版本回归' : comparison.verdict === 'mixed' ? '改善与回归并存' : '质量状态不变'}</strong>
                  </div>
                )}
                <div className="eval-compare-metrics">
                  <div><span>质量通过率 A → B</span><strong>{comparison.metrics.before.qualityPassRate}% → {comparison.metrics.after.qualityPassRate}%</strong></div>
                  <div><span>状态数量 A → B</span><strong>P {comparison.metrics.before.passed}→{comparison.metrics.after.passed} / F {comparison.metrics.before.failed}→{comparison.metrics.after.failed} / R {comparison.metrics.before.review}→{comparison.metrics.after.review} / E {comparison.metrics.before.errors}→{comparison.metrics.after.errors}</strong></div>
                  <div><span>平均耗时 A → B</span><strong>{comparison.metrics.before.averageDurationMs}ms → {comparison.metrics.after.averageDurationMs}ms</strong></div>
                </div>
                <div className="eval-transition-grid">
                  <div><h3>已修复</h3>{comparison.fixedCases.length ? comparison.fixedCases.map(item => <p key={item.caseId}>{item.caseName}<small>{item.before} → {item.after}</small></p>) : <span>无</span>}</div>
                  <div><h3>新增失败</h3>{comparison.newFailures.length ? comparison.newFailures.map(item => <p key={item.caseId}>{item.caseName}<small>{item.before} → {item.after}</small></p>) : <span>无</span>}</div>
                  <div><h3>状态不变但回复变化</h3>{comparison.changedReplies.length ? comparison.changedReplies.map(item => <p key={item.caseId}>{item.caseName}<small>{item.before} · 回复已变化</small></p>) : <span>无</span>}</div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
