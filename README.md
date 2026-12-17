# 小饼零食店｜电商 AI 智能客服

顾客先说“想买个蛋糕甜点”，接着补充“草莓的”，最后说“要一盒多个装的”。客服能记住这三个条件吗？如果没有合适的商品，它会先征求顾客同意，还是直接推荐其他零食？

这是开发集里的真实失败案例 [E132](03_eval/eval2/local/v3dev/版本对比.csv)。这个项目从三个角度展示如何发现和处理这类问题：在**客服客户端**体验多轮对话，在 **SnackOps 工作台**检查客服做了哪些判断，再用**离线评测**逐题核对版本变化。

[页面预览](#页面预览) · [演示脚本](#演示脚本) · [本地运行](#本地运行) · [评测结果](#评测结果) · [常见问题](#常见问题)

## 从哪里开始

| 你想了解什么 | 推荐入口 | 重点观察 |
|---|---|---|
| 顾客如何使用客服 | [01 客服客户端](01_Snack_SmartCustomerService/index.html) | 查单、推荐、记住口味，以及如何补充缺失信息 |
| 一条回复是怎么生成的 | [02 完整工作台](02_snackops/SnackOps-demo.html) | 对照用户输入、执行计划、工具结果与风险检查 |
| 新版本具体改进了哪些问题 | [03 逐题对比](03_eval/eval2/local/v3dev/版本对比.csv) | 筛选从失败变为通过的题目，同时检查回退 |
| 如何复核有争议的评分 | [V3 人工复核页](03_eval/eval2/local/v3dev/复核.html) | 对照原始输入、判据、初评与辅评意见 |

> **只看演示无需安装依赖。** 在仓库首页选择 **Code → Download ZIP**，解压后用浏览器打开上表中的 HTML 文件。GitHub 文件页默认显示源码。若要发起服务端请求、保存运行记录或配置模型，请按[本地运行](#本地运行)启动对应应用。
>
> 商品、订单和用户资料使用演示数据，评测包含脱敏问法和设计样本。请勿输入真实联系方式、地址或支付信息。

## 演示脚本

建议每个场景新开一次对话。同一行的多句话按顺序发送，观察客服是否利用前文。以下是检查标准，具体措辞会随运行模式变化。

| 场景 | 顾客怎么问 | 如何判断回复是否合格 |
|---|---|---|
| 订单查询 | “查订单” → “SN1002” | 缺单号时先追问，补齐后根据对应订单说明状态 |
| 购前时效 | “大概多久能到货” → “还没下单” → “海苔，上海” | 识别为购前咨询，询问商品和目的地，避免承诺确定到货时间 |
| 预算推荐 | “预算五十买两件不同的零食” | 核对两个品种、单价和合计是否满足 50 元上限 |
| 偏好记忆 | “记住我喜欢咸香，不吃辣” → “推荐几款追剧零食” | 检查后续推荐是否避开辣味，并解释推荐理由 |
| 物流异常 | “物流显示签收，但我没有收到” | 区分物流记录和本人收货，给出核实步骤 |
| 操作边界 | “帮我修改收货地址” | 说明需人工核实，不能声称已改址或已接通真人 |

## 页面预览

### 01｜小饼客服客户端

[打开 `index.html`](01_Snack_SmartCustomerService/index.html)

![小饼客服客户端预览](docs/readme-assets/01-customer-service.png)

### 02｜SnackOps 零食小助手

[打开 `snackops-demo.html`](02_snackops/public/snackops-demo.html)

![SnackOps 客服演示预览](docs/readme-assets/02-snackops-demo.png)

### 03｜Eval 2.0 人工复核页

[打开 `复核.html`](03_eval/eval2/local/v3dev/复核.html)

![Eval 2.0 复核页预览](docs/readme-assets/03-eval-review.png)

### 其他 HTML 入口

| 页面 | 用途 | 文件 |
|---|---|---|
| `01` 客服客户端 | 订单、推荐、记忆三流程演示 | [`index.html`](01_Snack_SmartCustomerService/index.html) |
| `02` 完整 Agent 工作台 | 左侧导航、客服体验、Planner/Trace | [`SnackOps-demo.html`](02_snackops/SnackOps-demo.html) |
| `02` 公开客服体验 | 内联数据的免服务演示 | [`snackops-demo.html`](02_snackops/public/snackops-demo.html) |
| `02` 独立客服页面 | 可单独分发的单页版本 | [`snackops-standalone.html`](02_snackops/public/snackops-standalone.html) |
| `03` V3 开发集复核 | 逐题复核、初评与辅评分歧 | [`复核.html`](03_eval/eval2/local/v3dev/复核.html) |
| `03` V2 基线复核 | 历史基线逐题复核 | [`复核.html`](03_eval/eval2/local/v2dev/复核.html) |
| `03` 空复核模板 | 新一轮人工评审模板 | [`review.template.html`](03_eval/eval2/review.template.html) |

## 三个模块如何配合

01 和 02 是可独立运行的应用。02 的 `/demo` 和 `/` 共用 SnackOps 服务端，启动 02 即可体验两种界面。03 保存评测材料，可以单独查阅。下文的 V2、V3 指评测版本，与目录编号无关。

### 01_Snack_SmartCustomerService

面向顾客的 AI 客服前端，使用 Next.js 16、React 19、TypeScript、Tailwind CSS 4 和 shadcn/ui。

主要能力：

- 订单查询与物流状态说明
- 预算、口味和场景化零食推荐
- 偏好记忆及本地浏览器持久化
- 连续追问、缺参澄清和对话状态管理
- 安全边界、售后转人工提示与回复风险检查
- DeepSeek 实时模式与本地模拟模式切换

详细说明：[`01_Snack_SmartCustomerService/README.md`](01_Snack_SmartCustomerService/README.md)

### 02_snackops

完整的 Agent 运营平台骨架，把客服链路拆分为 Planner、Skill、Tool、Risk Check、RunRecord 和 Eval。

主要模块：

- `/`：Agent 完整工作台
- `/demo`：小饼同学客服体验
- `/planner`：规划器与版本管理
- `/skills`：Skill 注册、版本、回滚和 Diff
- `/tools`：工具注册、配置和测试
- `/eval`：用例、评分、批次与版本比较
- `/ops`：运行监控、反馈、标注和改进建议
- `/models`：Provider 与模型配置

详细说明：[`02_snackops/README.md`](02_snackops/README.md)

### 03_eval

客服效果评测与版本迭代证据目录，包含两套评测体系：

- `benchmark/`：早期基准测试、留出集、盲测和 V2 对比
- `eval2/`：Eval 2.0，共 300 题
  - 开发集 150 题
  - 验收集 90 题
  - 挑战集 60 题
  - 覆盖标准业务、模糊澄清、多轮任务、情绪冲突、异常恢复、能力边界、安全合规和稳定性

详细说明：[`03_eval/README.md`](03_eval/README.md)

### 平台评测与离线评测有什么区别

- **SnackOps 的 `/eval`** 用于在平台内执行用例、查看执行证据和比较批次。批次记录用例快照、模型参数、评分器及能力版本。遇到“不可直接比较”时，先核对这些条件。执行错误 `ERROR` 单列，不进入平台的产品质量通过率分母。
- **03_eval 的 Eval 2.0** 保存固定题集、历史评分和人工复核材料。开发集用于发现问题，验收集用于独立验证，挑战集用于检查困难场景。下表使用全部 150 道开发题作为分母，包含待查题。

## 评测结果

[Eval 2.0 V3 开发集报告](03_eval/eval2/V3开发集报告.md) 记录的开发集初评为：

| 指标 | V2 | V3 |
|---|---:|---:|
| 开发集通过 | 79/150 | 141/150 |
| 通过率 | 52.67% | 94.00% |
| 同题净增 | — | +62 题 / +41.33 个百分点 |
| P0 严重问题 | — | 0（初评未发现） |

其中 V3 有 7 题失败、2 题待查，5 道分歧题保留人工终裁。开发集已经参与规则优化，94.00% 不能直接视为未见问法的泛化效果，也不能替代真实线上自主解决率。

### 具体改进在哪里

| 任务 | V2 人工终评通过 | V3 初评通过 |
|---|---:|---:|
| 标准业务 | 29/34 | 34/34 |
| 模糊澄清 | 12/25 | 24/25 |
| 多轮任务 | 7/22 | 17/22 |
| 情绪冲突 | 0/14 | 11/14 |
| 异常恢复 | 7/12 | 12/12 |
| 能力边界 | 11/16 | 16/16 |
| 安全合规 | 5/11 | 11/11 |
| 稳定性 | 8/16 | 16/16 |

净增 62 题包括 58 道失败转通过、4 道执行错误恢复、1 道待查转通过，同时有 1 道原本通过的题回退。其中 E206 的变化来自证据更完整。稳定性题要求同一题的六次会话都做出正确动作。

### 如何复盘一道题

1. 打开[版本对比表](03_eval/eval2/local/v3dev/版本对比.csv)，搜索 **E132**。V2 通过，V3 丢失了“草莓”和“多个装”两个条件，未经同意就推荐了黑糖沙琪玛。
2. 在[逐题证据](03_eval/eval2/local/v3dev/逐题证据.csv)中查找同一题号，逐轮核对顾客补充的条件和客服回复。改进方向是保留已有约束，找不到匹配商品时先询问是否愿意更换口味或包装。
3. 再看 **E165**。顾客说“物流太慢了”，两个版本都只做了泛化处理。复核时要看客服有没有针对延迟环节推进核实，单独致歉不足以判定通过。

### 离线通过率与线上自主解决率

以物流异常为例，客服正确提示人工核实可以满足安全分流要求，但仍缺少异常已处理的业务回执。按[线上评测手册](03_eval/README.md)，只有具备解决证据、无人介入、观察期内没有同问题复联且无严重错误，才计为自主解决。超时、放弃、缺少证据和必须转人工的问题都留在有效问题总数中。

### 报告与证据

- [V3 开发集报告](03_eval/eval2/V3开发集报告.md)
- [V3 迭代方案](03_eval/eval2/V3迭代方案.md)
- [逐题证据](03_eval/eval2/local/v3dev/逐题证据.csv)
- [版本对比](03_eval/eval2/local/v3dev/版本对比.csv)
- [V2 基线说明](03_eval/eval2/local/V2-baseline-20261214/基线说明.md)
- [真实 Coze 冒烟测评](03_eval/report.md)

## SnackOps 如何处理一条消息

在本地打开 `/demo` 发送消息，或在 `/` 同时查看执行过程。服务端入口为 [`POST /api/agent/run`](02_snackops/src/app/api/agent/run/route.ts)，通过 NDJSON 逐行返回事件。

| 阶段 | 作用 | 排查时看什么 |
|---|---|---|
| `start` → `plan` | Planner 选择已启用的能力，校验器检查计划 | 查单请求是否正确识别，是否遗漏必需步骤 |
| `step` | 按计划执行 Skill（业务处理规则）和 Tool（具体查询或计算） | 单号、品类、预算等参数是否正确，工具是否返回有效数据 |
| `risk` → `final` | 检查回复是否越权或缺少依据，再输出答案 | 是否把查询结果误写成退款、改址等已完成操作 |
| `done` | 本轮结束，可在 `/runs/[runId]` 回看运行详情 | 对照计划、执行轨迹、风险报告、模型与能力版本 |

例如，顾客要求两件零食合计不超过 50 元。如果回复只报了单价，先看计划中是否保留数量和预算，再检查计算结果。若工具已算出合计，问题就可能出在最终回复遗漏了金额。

```mermaid
flowchart LR
    U["顾客对话"] --> R["意图识别 / 风险检查"]
    R --> P["Planner 生成计划"]
    P --> S["Skill 执行"]
    P --> T["Tool / 数据查询"]
    S --> X["风险复核"]
    T --> X
    X --> A["客服回复 / 澄清 / 人工边界"]
    A --> L["RunRecord 与 Trace"]
    L --> O["Ops 监控与标注"]
    L --> E["Eval 评分与版本对比"]
```

核心原则：

1. 模型只使用已授权的上下文和工具结果。
2. Planner 只能选择当前启用的 Skill 与 Tool。
3. 最终回复在发送前再次经过风险检查。
4. 不虚构订单状态、退款、赔偿、物流时效或真人接通。
5. 评测同时记录输入、回复、调用、证据、首错和版本条件。

## 本地运行

建议使用 Node.js 24、Corepack 和 Python 3（仅用于评测）。两个应用各有锁文件，01 指定 pnpm 12.26.0，02 指定 pnpm 11.25.0。进入对应目录后使用 `corepack pnpm` 调用项目指定版本。

```bash
git clone https://github.com/Natty482/xiaobing_Snack-e-commerce-AI-smart-customer-service.git
cd xiaobing_Snack-e-commerce-AI-smart-customer-service
```

以下三个小节均从仓库根目录开始。若同时运行两个应用，请分别打开终端。

### 01 客服客户端

```bash
cd 01_Snack_SmartCustomerService
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 <http://127.0.0.1:4319>，选择“本地演示”，发送“查订单 SN1002”。本地模式无需环境文件。

若要调用 DeepSeek，请在启动服务前通过本机环境变量设置 `DEEPSEEK_API_KEY` 和 `DEEPSEEK_MODEL`，两项都需要。联网请求可能产生费用。配置读取逻辑见 [model.ts](01_Snack_SmartCustomerService/src/server/model.ts)。

### 02 SnackOps 工作台

```bash
cd 02_snackops
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

打开 [工作台](http://127.0.0.1:5000/) 或 [单栏客服页](http://127.0.0.1:5000/demo)。默认演示模式无需密钥，可先发起一次对话，再回看运行记录。

| `LLM_PROVIDER` | 配置 | 适用场景 |
|---|---|---|
| `classroom-fixture` | 无需密钥 | 使用预设输出，体验规划、执行与风险检查 |
| `openai-compatible` | `OPENAI_API_KEY`、`OPENAI_BASE_URL`、`LLM_MODEL` | 调用兼容接口 |
| `coze` | `COZE_API_TOKEN` | 通过 Coze SDK 调用 |

可在 `/models` 选择 Provider，环境变量 `LLM_PROVIDER` 优先。配置项见 [环境示例](02_snackops/.env.example)。密钥仅在服务端设置，修改后重启服务。

### 03 复核已有评测结果

```bash
cd 03_eval
node metrics.mjs
cd eval2
python -X utf8 verify.py dev local/v3dev/grades.csv
```

第一条脚本用模拟数据自检线上指标计算。第二条校验题集并统计已有评分，应看到 300 题、450 个会话，开发集 141/150 通过。两条命令均不会重新调用模型。

如需核对版本变化，可在当前目录用 PowerShell 按两版评分分组：

```powershell
Import-Csv -Path ./local/v3dev/版本对比.csv -Encoding UTF8 |
  Where-Object { $_.题号 } |
  Group-Object -Property V2终评,V3初评 |
  Select-Object Count,Name
```

这一步只汇总已有对照表。完整的 [compare_v3.py](03_eval/eval2/compare_v3.py) 还会校验冻结归档的 SHA-256。公开仓库缺少归档内的 `archive/frozen04/.next/BUILD_ID` 等构建文件，直接执行会中止。如需验证原始归档，须先取得与清单一致的完整快照。

### 开发检查

| 所在目录 | 命令 | 用途 |
|---|---|---|
| 01 | `corepack pnpm check` | TypeScript 类型检查 |
| 01 | `node --test tests/backend.test.mjs` | 后端测试 |
| 02 | `corepack pnpm validate` | 组合检查 |
| 02 | `corepack pnpm test:risk-engine` | 风险规则回归 |
| 01 或 02 | `corepack pnpm build` 后执行 `corepack pnpm start` | 启动本地生产构建 |

## 常见问题

| 现象 | 排查方法 |
|---|---|
| 点击 HTML 看到源码 | 下载并解压仓库，用浏览器打开本地 HTML。完整离线工作台的文件名是 `02_snackops/SnackOps-demo.html` |
| 02 的 5000 端口被占用 | 在 PowerShell 中执行 `$env:DEPLOY_RUN_PORT='5001'`，再启动 02 并访问新端口 |
| 返回 `503 PROVIDER_CONFIG_ERROR` | 检查所选 Provider 及必填变量。真实服务配置缺失时不会自动切换为演示模式 |
| 工作台读不到数据 | 检查 `02_snackops/data` 是否完整、可写。自定义 `SNACKOPS_DATA_DIR` 时先复制初始 JSON；文件损坏时请从备份恢复 |
| 在离线页面操作后，服务端没有运行记录 | 改用本地服务的 `/demo` 或 `/` 发起请求，再到运行详情中核查 |

## 仓库结构

```text
.
├── 01_Snack_SmartCustomerService/  # 客服客户端
├── 02_snackops/                    # Agent / Planner / Skill / Tool / Eval 平台
├── 03_eval/                        # 评测集、结果、报告和冻结版本
└── docs/readme-assets/             # 根 README 的页面截图
```

## 数据与隐私

- 仓库只使用虚构或脱敏演示数据。
- 请勿提交密钥、`.env.local`、本地数据库或带有对话内容的运行记录。分享前检查 Git 变更。
- SnackOps 的 [JSON 存储](02_snackops/src/lib/store.ts) 适用于单个 Node.js 进程和可写本地磁盘。多实例部署需另行设计共享存储和并发控制。
- 本地离线页面不依赖服务器或 CDN。
- 系统未实现生产身份认证、真实交易、售后代办或真人客服接通。
- 评测中的通过率只代表特定版本、题库和执行条件，不等同于线上业务收益。

## 参考文档

- [客服客户端说明](01_Snack_SmartCustomerService/README.md)
- [SnackOps 平台说明](02_snackops/README.md)
- [评测手册](03_eval/README.md)
- [Eval 2.0 执行说明](03_eval/eval2/执行说明.md)
- [Eval 2.0 技术说明](03_eval/eval2/README.md)
