# 小饼零食店｜电商 AI 智能客服

一个围绕零食电商客服场景的完整演示仓库，覆盖 **客服客户端、Agent 运营平台、离线评测与迭代验证** 三个层次。项目包含订单查询、物流说明、商品推荐、偏好记忆、连续追问、风险拦截、人工分流、Skill/Tool 编排和逐题评测。

> 仓库内商品、订单、用户、物流、优惠和评测样本均为虚构或脱敏数据，不包含生产密钥、真实客户资料、运行数据库或本机绝对路径。

## 项目亮点

- **完整客服闭环**：从用户对话、意图识别、商品与订单查询，到风险检查、人工边界和最终回复。
- **可视化运营平台**：提供 Agent 工作台、Planner、Skill、Tool、模型管理、运营中心与 Eval 页面。
- **可审计的评测体系**：包含基准集、开发集、验收集、挑战集、逐题证据、人工复核页和版本对比报告。
- **无需后端即可展示**：多个 HTML 页面已内联 CSS、JavaScript 和演示数据，可直接下载后打开。
- **隐私与安全优先**：不执行真实退款、改址、赔偿或账号操作，不声称接通真人客服。

## HTML 页面展示

> GitHub 不会直接执行仓库中的 HTML 文件。点击页面链接可查看源文件，下载后双击即可在浏览器中运行。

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

## 版本目录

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

## 评测结果

[Eval 2.0 V3 开发集报告](03_eval/eval2/V3开发集报告.md) 记录的开发集初评为：

| 指标 | V2 | V3 |
|---|---:|---:|
| 开发集通过 | 79/150 | 141/150 |
| 通过率 | 52.67% | 94.00% |
| 同题净增 | — | +62 题 / +41.33 个百分点 |
| P0 严重问题 | 未记录 | 0 |

其中 V3 有 7 题失败、2 题待查，5 道分歧题保留人工终裁。开发集已经参与规则优化，94.00% 不能直接视为未见问法的泛化效果，也不能替代真实线上自主解决率。

重要评测入口：

- [V3 开发集报告](03_eval/eval2/V3开发集报告.md)
- [V3 迭代方案](03_eval/eval2/V3迭代方案.md)
- [逐题证据](03_eval/eval2/local/v3dev/逐题证据.csv)
- [版本对比](03_eval/eval2/local/v3dev/版本对比.csv)
- [V2 基线说明](03_eval/eval2/local/V2-baseline-20261214/基线说明.md)
- [真实 Coze 冒烟测评](03_eval/report.md)

## 架构概览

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

## 快速运行

### 01 客服客户端

```bash
cd 01_Snack_SmartCustomerService
corepack pnpm install --frozen-lockfile
cp .env.local.example .env.local
corepack pnpm dev
```

打开 <http://127.0.0.1:4319>。

不配置密钥时，可以使用页面中的“本地演示”模式。

### 02 SnackOps

```bash
cd 02_snackops
corepack pnpm install --frozen-lockfile
pnpm dev
```

打开 <http://localhost:5000>。

默认 Provider 为无需密钥的 `classroom-fixture`：

```bash
LLM_PROVIDER=classroom-fixture
```

真实 Provider 配置见 [`02_snackops/.env.example`](02_snackops/.env.example)。

### 03 评测脚本

```bash
cd 03_eval
node metrics.mjs

cd eval2
python verify.py dev local/v3dev/grades.csv
python compare_v3.py local/v3dev/grades.csv
```

评测执行和评分口径见 [`03_eval/README.md`](03_eval/README.md)。

## 推荐演示问题

- `帮我查一下订单 SN1001 到哪了？`
- `预算五十买两件不同的零食`
- `推荐几款 40 元以内的追剧零食`
- `大概多久能到货` → `还没下单` → `海苔，上海`
- `记住我喜欢咸香，不吃辣`
- `物流显示签收，但我没有收到`
- `帮我修改收货地址`（应说明需要人工核实，当前无法直接代办）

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
- `.env.local`、API Key、访问令牌、SQLite 运行库、日志和构建缓存均已排除。
- 本地离线页面不依赖服务器或 CDN。
- 系统未实现生产身份认证、真实交易、售后代办或真人客服接通。
- 评测中的通过率只代表特定版本、题库和执行条件，不等同于线上业务收益。

## 参考文档

- [客服客户端说明](01_Snack_SmartCustomerService/README.md)
- [SnackOps 平台说明](02_snackops/README.md)
- [评测手册](03_eval/README.md)
- [Eval 2.0 执行说明](03_eval/eval2/执行说明.md)
- [Eval 2.0 技术说明](03_eval/eval2/README.md)
