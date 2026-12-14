"use client";
import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Box,
  ShoppingBag,
  Brain,
  Settings2,
  ArrowUp,
  ArrowUpRight,
  ChevronRight,
  RotateCcw,
  Workflow,
  Bookmark,
  Trash2,
  X,
  Cloud,
  Monitor,
  MessageSquareText,
  LoaderCircle,
  History,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { flows, intent } from "@/lib/flows";
import { local, type ResponseCard } from "@/lib/local";
const icons = [Box, ShoppingBag, Brain];
const prompts = [
  "帮我查一下订单 SN1001 到哪了？",
  "推荐几款 40 元以内的追剧零食",
  "记住我喜欢咸香，不吃辣",
];
const avatar = <Image alt="小饼" width={43} height={43} src="/cookie.svg" />;
type Row = ResponseCard & { mine?: boolean };
type Trace = { index: number; status: string; info: string };
function Workspace({ live, agent }: { agent: boolean; live: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [trace, setTrace] = useState<Trace[]>([]);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(false);
  const [forced, setForced] = useState(-1);
  const [pending, setPending] = useState<{
    index: number;
    pause: ResponseCard["pause"];
  }>();
  const chat = useRef<HTMLDivElement>(null);
  const conversation = useRef<string | undefined>(undefined);
  const key = agent ? "agentNotes" : live ? "cozeNotes" : "localNotes";
  useEffect(() => {
    setTags(JSON.parse(localStorage.getItem(key) || "[]"));
  }, [key]);
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [rows, busy, panel]);
  function save(list: string[]) {
    setTags(list);
    localStorage.setItem(key, JSON.stringify(list));
  }
  function reset() {
    conversation.current = undefined;
    setRows([]);
    setTrace([]);
    setDraft("");
    setPending(undefined);
    setForced(-1);
  }
  async function send(raw: string, selected = -1) {
    const q = raw.trim();
    if (!q || busy) return;
    const previous = rows.at(-1);
    const follow =
      live &&
      !pending &&
      selected < 0 &&
      forced < 0 &&
      trace[0]?.index === 1 &&
      previous &&
      !previous.error &&
      /[?？]/.test(previous.reply) &&
      !/(订单|记住|查单|物流|快递)/.test(q) &&
      !q.startsWith("推荐");
    const index = agent
      ? -1
      : (pending?.index ??
        (selected >= 0
          ? selected
          : forced >= 0
            ? forced
            : follow
              ? 1
              : intent(q)));
    setRows((r) => [...r, { mine: true, reply: q }]);
    setDraft("");
    setForced(-1);
    if (index < 0 && !agent) {
      setRows((r) => [
        ...r,
        {
          reply: "我可以帮你查订单、挑零食或记口味。试试下面的问题吧！",
          suggest: prompts,
        },
      ]);
      return;
    }
    setBusy(true);
    const log = (status: string, info: string) =>
      setTrace((t) => [
        { index, status, info },
        ...t.filter((x) => x.index !== index),
      ]);
    log("运行中", q);
    let result: ResponseCard;
    try {
      if (live) {
        let user = localStorage.getItem("snackUser");
        if (!user) {
          user = "snack_demo_" + crypto.randomUUID();
          localStorage.setItem("snackUser", user);
        }
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            agent
              ? {
                  agent,
                  user,
                  index,
                  text: q,
                  conversation: conversation.current,
                }
              : {
                  user,
                  index,
                  text: follow
                    ? (rows.at(-2)?.reply + "，补充要求：" + q).slice(-1000)
                    : q,
                  memory: tags.join("，"),
                  resume: pending?.pause,
                },
          ),
        });
        result = await res.json();
        if (!res.ok || result.error)
          throw Error(result.error || "未收到有效结果");
        if (agent) {
          conversation.current = result.conversation;
          const called = result.called ?? [];
          if (called.includes(2)) save([q + "\n" + result.reply]);
          const info =
            (called.length
              ? "调用了" + called.map((i) => flows[i].name).join("、")
              : "智能体直接回复") +
            "\n" +
            result.reply;
          setTrace((t) => [
            { index: -1, status: "已回答", info },
            ...called.map((i) => ({ index: i, status: "已调用", info })),
            ...t.filter((x) => x.index !== -1 && !called.includes(x.index)),
          ]);
        } else {
          setPending(result.pause ? { index, pause: result.pause } : undefined);
          if (index === 2 && !result.pause) save([result.reply]);
        }
      } else {
        await new Promise((resolve) => setTimeout(resolve, 620));
        result = local(index, q, tags);
        if (result.tags) save(result.tags);
      }
      if (!agent) log(result.pause ? "待回复" : "已完成", result.reply);
    } catch (e: unknown) {
      result = {
        reply: e instanceof Error ? e.message : "连接失败，请重试",
        error: q,
        failedIndex: index,
      };
      log("失败", result.reply);
    }
    setRows((r) => [...r, result]);
    setBusy(false);
  }
  const last = rows.at(-1);
  return (
    <main className={panel ? "inspect" : ""}>
      <section className="chat card">
        <header>
          {avatar}
          <div>
            <h2>小饼同学</h2>
            <small>
              <i />
              {live
                ? agent
                  ? "V3 · DeepSeek · 仅用测试数据"
                  : "DeepSeek · 直连工作流"
                : "在线 · 本地模拟服务"}
            </small>
          </div>
          <Button
            variant="ghost"
            className="reset"
            onClick={reset}
            disabled={busy}
          >
            <RotateCcw />
            新对话
          </Button>
          <Button
            className="mobile"
            variant="outline"
            onClick={() => setPanel(true)}
          >
            <Workflow />
            工作流
          </Button>
        </header>
        <div className="scroll" ref={chat} aria-live="polite">
          {!rows.length ? (
            <div className="welcome">
              <div className="hero">
                <h1>
                  嗨，我是<span>小饼</span>！
                </h1>
                <p>你的零食小助手，今天想聊点什么？</p>
              </div>
              <h3>你可以这样问我</h3>
              {prompts.map((p, i) => {
                const Icon = icons[i];
                return (
                  <button
                    className="example"
                    key={p}
                    onClick={() => send(p, i)}
                  >
                    <b className={"icon t" + i}>
                      <Icon />
                    </b>
                    {p}
                    <ChevronRight />
                  </button>
                );
              })}
            </div>
          ) : (
            rows.map((r, i) => (
              <div key={i} className={"row " + (r.mine ? "mine" : "")}>
                {!r.mine && avatar}
                <div className={"bubble " + (r.error ? "error" : "")}>
                  {r.reply}
                  {r.steps && (
                    <div className="steps">
                      {r.steps.map((s) => (
                        <span key={s}>{s}</span>
                      ))}
                    </div>
                  )}
                  {r.products?.map((p) => (
                    <div key={p.sku_id} className="product">
                      <strong>{p.product_name}</strong>
                      <em>¥{p.price.toFixed(2)}</em>
                      <small>
                        {p.spec} · {p.taste_tags}
                      </small>
                    </div>
                  ))}
                  {r.error && i === rows.length - 1 && (
                    <Button
                      variant="outline"
                      onClick={() => send(r.error!, r.failedIndex)}
                      disabled={busy}
                    >
                      重新尝试
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
          {busy && (
            <div className="row">
              {avatar}
              <div className="bubble flex items-center gap-2">
                <LoaderCircle className="animate-spin" size={16} />
                {flows[trace[0].index]?.name ?? "智能体"}运行中…
              </div>
            </div>
          )}
          {!busy && last?.suggest && (
            <div className="chips" aria-label="快捷回复">
              {last.suggest.map((q) => (
                <Button
                  key={q}
                  variant="outline"
                  size="sm"
                  onClick={() => send(q)}
                >
                  {q}
                </Button>
              ))}
            </div>
          )}
        </div>
        <footer>
          <div className="chips">
            {flows.map((f, i) => {
              const Icon = icons[i];
              return (
                <button
                  key={f.id}
                  disabled={busy || !!pending}
                  className={forced === i ? "chosen" : ""}
                  onClick={() => {
                    setForced(forced === i ? -1 : i);
                    setDraft(forced === i ? "" : prompts[i]);
                    document.getElementById("ask")?.focus();
                  }}
                >
                  <Icon />
                  {["查订单", "挑零食", "记偏好"][i]}
                </button>
              );
            })}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(draft);
            }}
          >
            <textarea
              id="ask"
              aria-label="输入消息"
              value={draft}
              maxLength={1000}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              placeholder={
                pending ? "请回答工作流的追问…" : "输入你的问题，按 Enter 发送…"
              }
            />
            <Button
              size="icon"
              aria-label="发送"
              disabled={busy || !draft.trim()}
            >
              <ArrowUp />
            </Button>
          </form>
        </footer>
      </section>
      <aside>
        <section className="card flow">
          <h2>
            <Workflow />
            工作流动态
            <Button
              className="mobile"
              variant="ghost"
              onClick={() => setPanel(false)}
            >
              <X />
              返回
            </Button>
          </h2>
          {flows.map((f, i) => {
            const Icon = icons[i],
              t = trace.find((x) => x.index === i);
            return (
              <div key={f.id} className="flowrow">
                <b className={"icon t" + i}>
                  <Icon />
                </b>
                <div>
                  <a href="#ask">
                    {f.name}
                    <ArrowUpRight />
                  </a>
                  <small>{f.desc}</small>
                </div>
                <span className={"status " + (t?.status || "")}>
                  {t?.status || "待调用"}
                </span>
              </div>
            );
          })}
          <div className="log">
            <History size={16} />
            {trace.length ? (
              <details>
                <summary>
                  最近调用 · {flows[trace[0].index]?.name ?? "智能体"}
                </summary>
                {trace[0].info}
              </details>
            ) : (
              "发送消息后，这里会显示调用结果"
            )}
          </div>
        </section>
        <section className="card memory">
          <h2>
            <Bookmark />
            {live ? "记忆模块回执" : "顾客记忆"}
            <Button
              variant="ghost"
              size="icon"
              disabled={!tags.length || busy}
              aria-label="清空本地记忆"
              title="只清空浏览器记录"
              onClick={() => save([])}
            >
              <Trash2 />
            </Button>
          </h2>
          {tags.length ? (
            <>
              <small>
                {live
                  ? "上次记忆调用的问答，仅在此浏览器展示"
                  : "新对话会沿用以下偏好"}
              </small>
              <div className="tags">
                {tags.map((t) => (
                  <span key={t}>
                    {t}
                    <button
                      aria-label={"移除" + t}
                      disabled={busy}
                      onClick={() => save(tags.filter((x) => x !== t))}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <div className="empty">
              <div>
                <MessageSquareText />
              </div>
              <strong>{live ? "暂无记忆回执" : "还没有偏好记录"}</strong>
              <small>试着说「记住我喜欢咸香，不吃辣」</small>
            </div>
          )}
        </section>
      </aside>
    </main>
  );
}
export default function Page() {
  const [direct, setDirect] = useState(false);
  const [live, setLive] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <nav>
        <div>
          {avatar}
          <strong>小饼同学</strong>
          <span>零食电商 AI 客服 V3</span>
          <div className="switch">
            {["本地演示", "DeepSeek 实时"].map((t, i) => (
              <button
                key={t}
                aria-pressed={live === !!i}
                onClick={() => setLive(!!i)}
              >
                {i ? <Cloud /> : <Monitor />}
                {t}
              </button>
            ))}
          </div>
          <Button
            size="icon"
            variant="outline"
            aria-label="工作流设置"
            title="工作流设置"
            onClick={() => {
              dialog.current?.showModal();
            }}
          >
            <Settings2 />
          </Button>
        </div>
      </nav>
      <Workspace
        agent={live && !direct}
        key={String(live) + String(live && direct)}
        live={live}
      />
      <dialog ref={dialog}>
        <h2>
          DeepSeek 工作流设置
          <Button
            variant="ghost"
            size="icon"
            aria-label="关闭"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </h2>
        <p>选择实时模式的调用方式。切换方式会新开对话，请使用测试数据。</p>
        <div className="chips">
          {["智能体对话", "直连工作流"].map((label, i) => (
            <button
              key={label}
              className={direct === !!i ? "chosen" : ""}
              onClick={() => setDirect(!!i)}
            >
              {label}
            </button>
          ))}
        </div>
        <p>
          {direct
            ? "根据关键词选择工作流，也可以点击聊天框上方的快捷入口。"
            : "自动识别订单查询、商品推荐和偏好记忆，支持连续追问。"}
        </p>
      </dialog>
    </>
  );
}
