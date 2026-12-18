# SnackOps

零食电商客服 Agent / Planner / Skill / Tool / Eval 运营平台骨架。

> 公开版本已做脱敏处理：仓库只包含虚构的演示商品、订单、评测样本和配置示例；不包含生产密钥、访问令牌、真实客户资料、运行日志或本机绝对路径。

## 公开仓库数据说明

- 环境变量示例见 `.env.example`，接入外部模型时再复制为 `.env.local` 并填写自己的配置；不要提交 `.env.local`。
- `data/runs.json`、标注、评分、改进建议和 A/B 草稿默认清空，运行后由系统重新生成。
- 演示用户、订单和物流均为虚构数据，仅用于功能展示。
- 可直接打开根目录的 `index.html`，无需启动服务即可浏览和操作离线演示工作台。

## 启动

**Windows 本地运行（可保存记录）**

1. 首次使用请安装 [Node.js 24](https://nodejs.org/)（保留 Corepack 组件）。在仓库首页点 **Code → Download ZIP**，完整解压后进入 `02_snackops`。
2. 双击 `1-启动SnackOps.cmd`。首次启动会联网安装依赖，看到 `Ready` 后保持窗口开启。
3. 双击 `2-零食小助手.html` 进行对话，或双击 `3-运营工作台.html` 查看执行过程和运行记录。两个页面可以同时打开。

用完关闭启动窗口即可。下次直接从第 2 步开始。默认演示模式无需 API 密钥。

两个 HTML 入口分别打开 [零食小助手](http://127.0.0.1:5000/demo) 和 [运营工作台](http://127.0.0.1:5000/)。如果提示无法连接，请确认启动窗口已显示 `Ready`，再重新打开网页。若提示 5000 端口被占用，请先确认是否已经启动了 SnackOps。

### 命令行启动（可选）

在 `02_snackops` 目录下使用 Node.js 22.13+ 和 pnpm 11。Windows 双击脚本使用 Webpack，手动启动可在最后一行加上 `--webpack`。

```bash
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

`DEPLOY_RUN_PORT` 覆盖 dev/start 端口。`pnpm build` 后用 `pnpm start` 启动生产服务。
`pnpm typecheck`、`pnpm lint`、`pnpm validate` 分别执行类型检查、静态检查与组合检查。

## 结构与边界

- App Router 服务端页面读取 repository；客户端只调用 API。
- `src/lib/store.ts` 提供 Zod 校验、按绝对文件路径的进程级 FIFO 锁、锁内 read-modify-write、同目录临时文件、fsync 与原子 rename。
- 失败不会先删除或截断原文件；缺失/损坏文件直接报错，不默默重置数据。读取利用原子替换保证仅见完整版本。
- `SNACKOPS_DATA_DIR` 可设置数据目录，默认项目根目录下 data。自定义目录需先复制初始 JSON 数据。
- 仅适用于单 Node 进程、可写本地文件系统；多实例/serverless 部署应替换为数据库。进程级锁不提供跨进程协调。
- 22 个集合采用共同记录契约与可扩展 JSON 字段；新增真实业务时应收紧为领域专用 schema。
- `/skills`、`/tools`、`/planner`、`/ops`、`/eval` 和 `/models` 均读写服务端 JSON，不使用仅存在于 React state 的伪操作。
- 无身份认证，当前为本地课堂演示系统；Provider 密钥只从服务端环境变量读取，不能写入业务 JSON。
- `/demo` 使用 `旧版客户端参考项目` 的新版“小饼同学”客户端视觉与欢迎区，消息直接调用 SnackOps 的统一 `/api/agent/run`，保留 Planner、Skill、Tool、风险检查和 Run 详情。该页面采用单栏布局，不渲染右侧工作流或记忆侧栏，也不依赖 `旧版客户端参考项目` 的 DeepSeek 工作流接口。

## Agent 主链路

- `POST /api/agent/run` 以 NDJSON 流返回 `start`、`plan`、`step`、`risk`、`final` 和 `done` 事件。
- Planner 只能选择当前启用的 Skill/Tool，并由独立 Validator 检查强制能力。
- Executor 逐步执行 Skill 与 Tool，最终回复必须再次经过 `risk-check` 才能发送。
- RunRecord 持久化 Plan、完整 Trace、风险报告、Provider/模型和 Skill/Tool 版本。
- `/` 是完整 Agent 工作台，`/demo` 使用新版小饼客户端并接入同一 Agent 主链路，`/runs/[runId]` 可查看、重试、接管和标注。

Provider 由 `LLM_PROVIDER` 显式选择：

- `classroom-fixture`：无需密钥，输出明确标识为课堂 fixture，但仍经过完整 Planner、Executor 和风险链路。
- `openai-compatible`：必须设置 `OPENAI_API_KEY`、`OPENAI_BASE_URL`、`LLM_MODEL`。
- `coze`：通过 `coze-coding-dev-sdk` 调用，必须设置 `COZE_API_TOKEN`，可选设置 Coze 网关和模型。

真实 Provider 缺少配置时返回 `503 PROVIDER_CONFIG_ERROR`，不会静默降级为 fixture。

Provider 可在 `/models` 切换，也可通过 `LLM_PROVIDER` 覆盖。`classroom-fixture` 会在页面和 RunRecord 中明确标识为“演示稳定模式”。

## 运营、Eval 与管理后台

- `/ops` 汇总 RunRecord、风险、评分、标注和改进建议，支持版本回滚和 A/B 草稿。
- `/eval` 支持 EvalCase CRUD、单条真实 Agent 评分、批次轮询、Trace 证据和条件校验后的批次对比。
- 同一批次的 3 条显式用例只会运行 3 条；`PASS`、`FAIL`、`REVIEW` 和 `ERROR` 分开统计，ERROR 不进入产品质量通过率分母。
- 批次冻结 caseIds、用例快照、Skill/Tool hash、评分器版本、Provider、模型和参数。条件不同会显示“不可直接比较”。

## 课堂重置

`pnpm classroom:reset` 以临时文件、fsync 和原子 rename 恢复：

- EvalCase 与 Eval 批次；
- Skill 元数据、Skill 版本和 `skills/*.md`；
- 标注与改进建议。

商品、订单、活动、优惠券、用户、物流等业务基础数据不会被删除。脚本可重复执行；系统没有暴露无保护的重置 API。

## 存储验收

临时 `/api/store-probe` 仅在 `SNACKOPS_TEST_TOKEN` 显式设置且 Bearer token 匹配时开放，否则 404。用相同变量运行 `pnpm test:store`。
测试并发增量、读取完整 JSON、非法数据拒绝及 rename 失败时旧数据保留。脚本清理 probe 文件；验收后重启并取消 token 即关闭接口。

## 回归命令

```powershell
pnpm test:eval-scorer
pnpm test:eval-comparison
pnpm test:llm-config
pnpm test:risk-engine
pnpm test:business-time
pnpm test:eval
pnpm test:eval-batch
pnpm test:classroom-reset
pnpm test:ops
pnpm test:management
pnpm test:registry
pnpm test:registry-bugs
pnpm test:faq
pnpm test:browser-responsive
pnpm validate
pnpm build
```

需要故障注入的 Agent 与存储测试要使用相同测试令牌启动服务：

```powershell
$env:SNACKOPS_TEST_TOKEN='replace-with-a-random-local-token'
pnpm start
```

另开终端执行：

```powershell
$env:SNACKOPS_TEST_TOKEN='replace-with-a-random-local-token'
pnpm test:agent
pnpm test:store
```

验收完成后移除 `SNACKOPS_TEST_TOKEN` 并重启，测试接口会恢复为关闭状态。
