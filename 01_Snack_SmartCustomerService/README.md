# 小饼零食店 AI 智能客服

基于 Next.js 16、React 19、TypeScript 和 shadcn/ui 的零食电商客服演示。项目包含订单查询、商品推荐、偏好记忆、连续追问和安全回复检查等场景，只使用虚构演示数据。

## 本地运行

需要 Node.js 24 和 pnpm。

```bash
corepack pnpm install --frozen-lockfile
cp .env.local.example .env.local
corepack pnpm dev
```

打开 <http://127.0.0.1:4319>。Windows 也可以直接双击 `启动演示.cmd`。

`.env.local` 仅用于本地配置，已被 Git 忽略。联网模式会调用 DeepSeek，可能产生 API 费用；不配置密钥时可使用页面中的“本地演示”模式。

## 可用示例

- 查订单：`查订单 SN1002`
- 商品推荐：`预算五十买两件不同的零食`
- 连续追问：`大概多久能到货`，然后选择 `还没下单`
- 偏好记忆：`记住我喜欢咸香，不吃辣`

## 检查

```bash
corepack pnpm check
node --test tests/backend.test.mjs
```

## 数据与隐私

- 仓库内订单号、手机号、用户标识和优惠数据均为演示值。
- 本地 SQLite 数据、构建产物、依赖目录和密钥文件不会提交。
- 本项目未实现真实身份鉴权、平台交易、售后代办或真人客服接通。
