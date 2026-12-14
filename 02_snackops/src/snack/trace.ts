import { randomUUID } from "node:crypto";
import { appendRun } from "@/lib/agent/run-store";
import type { ExecutionStep, RiskResult } from "@/lib/agent/types";

const redact = (text: string) => text.replace(/\d{7,}/g, "[号码]");

export class ChatTrace {
  readonly id = randomUUID();
  private readonly start = Date.now();
  private readonly steps: ExecutionStep[] = [];
  workflow = "会话初始化";
  constructor(private question: string, public conversation: string = randomUUID()) {}

  async measure<T>(name: string, invoke: () => Promise<T>): Promise<T> {
    const start = Date.now();
    let success = false;
    try {
      const output = await invoke();
      success = true;
      return output;
    } finally {
      this.steps.push({
        stepId: randomUUID(), type: "skill", capabilityId: name, version: "04_snack_1",
        input: { workflow: this.workflow }, output: { success },
        durationMs: Date.now() - start, status: success ? "success" : "error",
        error: success ? null : "模型节点执行失败",
      });
    }
  }

  async save(reply: string, risk: RiskResult | null, error?: string, products: string[] = []) {
    const handoff = risk?.decision === "block" || /人工/.test(reply);
    if (risk) this.steps.push({
      stepId: randomUUID(), type: "risk", capabilityId: "risk-check", version: "SnackOps",
      input: { products }, output: { decision: risk.decision, score: risk.score },
      durationMs: 0, status: "success", error: null,
    });
    try {
      await appendRun({
        id: this.id, name: this.workflow, description: "小饼同学 · " + this.workflow,
        question: redact(this.question), source: "snack-chat", conversationId: this.conversation,
        createdAt: new Date(this.start).toISOString(), durationMs: Date.now() - this.start,
        status: error ? "error" : handoff ? "handoff" : "completed",
        finalReply: redact(reply), plan: null, planValidation: null,
        steps: this.steps, riskResult: risk,
        error: error ? { code: "SNACK_CHAT_ERROR", message: error } : null,
        provider: "DeepSeek", model: process.env.DEEPSEEK_MODEL?.trim() || "未配置",
        skillVersions: { [this.workflow]: "04_snack_1" }, toolVersions: {},
      });
    } catch (cause: unknown) {
      // SQLite may already have committed. Never replay a preference change for a logging failure.
      console.error("SnackOps 运行记录写入失败", this.id, cause instanceof Error ? cause.name : "unknown");
    }
  }
}
