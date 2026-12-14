'use client';

import { useState } from 'react';
import { BarChart3, ClipboardCheck, DatabaseZap, Sparkles, Waypoints } from 'lucide-react';
import { OpsMonitor } from './ops-monitor';
import { OpsAnnotations, OpsRatings } from './ops-feedback';
import { OpsImprovements } from './ops-improvements';
import { OpsReleases } from './ops-releases';

export function OpsCenter() {
  const [revision, setRevision] = useState(0);
  const changed = () => setRevision(current => current + 1);

  return (
    <div className="ops-center">
      <section className="ops-intro">
        <div>
          <span className="ops-rule-badge">规则聚类 · 可审计数据链路</span>
          <h1>运营中心</h1>
          <p>从 Run Trace 发现问题，经评分和人工标注形成改进建议，再通过 Prompt 草案、版本快照与 A/B 测试跟踪处理。</p>
        </div>
        <nav aria-label="运营中心分区">
          <a href="#monitor"><BarChart3 size={15} />运行监控</a>
          <a href="#ratings"><ClipboardCheck size={15} />评分与标注</a>
          <a href="#improvements"><Sparkles size={15} />改进建议</a>
          <a href="#rollback"><Waypoints size={15} />版本与实验</a>
        </nav>
      </section>

      <div id="monitor"><OpsMonitor revision={revision} /></div>

      <section id="ratings" className="ops-feedback-section">
        <div className="ops-section-heading">
          <div><span className="ops-eyebrow">反馈闭环</span><h2>服务评分与人工评估</h2><p className="help">评分保存当时问答对；低分自动生成 Bad Case。标注可转改进建议或评测集。</p></div>
          <span className="ops-data-badge"><DatabaseZap size={14} />服务端 JSON 持久化</span>
        </div>
        <OpsRatings revision={revision} onChanged={changed} />
        <OpsAnnotations revision={revision} onChanged={changed} />
      </section>

      <OpsImprovements revision={revision} onChanged={changed} />
      <OpsReleases revision={revision} onChanged={changed} />
    </div>
  );
}
