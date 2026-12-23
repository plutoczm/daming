# daming

**[桌面端交互演示](https://plutoczm.github.io/daming/)　·　[交互式压测报告](https://plutoczm.github.io/daming/performance.html)　·　[任务审计源码](services/task-audit/)　·　[故障恢复测试](services/task-audit/tests/integration.py)**

daming 是面向本地项目的多 Agent 任务协作平台。执行引擎记录任务状态、审批和交付结果。独立的审计服务通过只读采集同步事件，提供历史查询、失败统计和消费积压监控。

## 体验桌面工作流

1. 打开[在线演示](https://plutoczm.github.io/daming/)，从「工作概览」进入「体验项目协作」。也可以[直接进入团队周报群](https://plutoczm.github.io/daming/#room?project=demo-weekly)。
2. 保留预填的周报任务，选择「双 Agent」或「主控派工」，勾选模拟运行并点击「发送任务」。查看群里各成员的回复，下载由 12 条合成任务汇总的 Markdown 周报。
3. 进入「执行链」，选择 demo-weekly，点开节点查看上下游和任务详情。也可以去「收件箱」处理待办，或在「噜噜」发送「帮我整理本周任务」。
4. 打开独立的[审计实验](https://plutoczm.github.io/daming/audit.html)，运行样例，再点击「模拟消息丢失」，观察补发后积压归零的过程。

在线演示使用桌面端的 React 页面、导航和样式。浏览器用合成数据模拟业务操作，刷新会重置任务和配置。无需登录或 API Key，请勿输入真实凭据。演示不访问本地项目、模型、飞书或数据库。审计实验将补发等待缩短到 3 秒，真实的 60 秒补发、消息接管及并发写入校验可用[本地容器测试](services/task-audit/README.md)复现。

公开仓库保留原有桌面端源码基线，另含任务审计服务和网页演示构建产物。在线演示使用更新的桌面界面，未同步全部本地开发改动。

## 后端实现

| 场景 | 实现 |
| --- | --- |
| 任务执行与追溯 | [TypeScript 任务引擎](packages/core/src/) 与 [SQLite 存储](packages/store-sqlite/src/) 负责状态变更、事件和 Outbox。采集器只导出标识、序号、状态和时间等限定字段。 |
| 重复事件与采集中断 | [FastAPI](services/task-audit/api.py) 区分读写权限。[PostgreSQL](services/task-audit/schema.sql) 通过唯一约束与事务校验游标，断点与事件同时提交。 |
| Redis 离线与投递丢失 | [发布和消费进程](services/task-audit/stream.py) 从 PostgreSQL 领取待发记录，通过 Redis Streams 消费组处理。按序号更新状态，提交后确认，重复投递不会让状态回退。 |
| 接口延迟和消息积压 | [Prometheus 与 Grafana](services/task-audit/monitoring/) 展示请求速率、耗时、积压和采集新鲜度。 |

## 可复现实验

本机 Docker Desktop Linux 容器，单 API 进程、单消费者，合成数据。8 并发循环查询同一任务的 5 条历史事件，三轮吞吐量中位数 **550.61 次/秒**，P95 延迟中位数 **16.98 ms**。隔离故障测试最终处理 1,014 条事件、203 个任务，积压归零。详细口径与限制见[实测记录](services/task-audit/BENCHMARK.md)。

```sh
# Node.js 24.18+（24.x）、pnpm 11.25.0、Python 3.10+、Docker Compose v2
pnpm install --frozen-lockfile
cd services/task-audit
node --test tests/export.test.mjs
python -X utf8 tests/integration.py
```

本地预览[演示构建产物](showcase/)可在仓库根目录运行 `python -m http.server 8000 --bind 127.0.0.1 --directory showcase`，再访问 [localhost](http://127.0.0.1:8000/)。桌面端的真实付费执行仍受预算、授权与核验限制。

## 工程校验

在项目根目录执行 `pnpm check`（test + typecheck + check:boundaries）；构建 Web 前端用 `pnpm build:web`。

## 开发环境

- Node.js **>=24.18.0 <25**
- pnpm **11.25.0**
- TypeScript **5.9.3**、@types/node **24.19.2**（锁文件固定）
- 可选 Python 工具环境：`python`（3.12）；Node 主控不依赖 Conda 激活。

在项目根目录（Windows PowerShell / cmd）：

```sh
pnpm install --frozen-lockfile
pnpm check        # test + typecheck + check:boundaries
```

也可分别执行 `pnpm test`、`pnpm typecheck`、`pnpm check:boundaries`。

本地密钥放在项目根目录 `.env`（已被 `.gitignore` 忽略），参考 [`.env.example`](.env.example)：填入 `DEEPSEEK_API_KEY` 后可运行 `pnpm probe:dsh`；`DAMING_CODEX_EXE` / `DAMING_CODEX_MODEL` / `DAMING_CODEX_OFFICIAL` 控制真实 Codex Worker；`DAMING_DSH_EXE` / `DAMING_DSH_ENTRY` 控制真实 DSH Worker。离线测试不需要模型账号；Electron 安装包尚未实施。

## 运行入口（部分）

```sh
pnpm start                 # 本机 Host + 内置网关
pnpm start:web             # 本机认证任务板（打印带 token 的 127.0.0.1 链接）
pnpm build:web             # 构建 Web
pnpm test:web:browser      # 真实 Chrome 任务板/SSE 端到端（离线 fixture）
pnpm gateway:configure     # 本机窗口录入 DeepSeek key
pnpm probe:dsh / probe:magpie / probe:isolation
pnpm demo:task / demo:workflow / demo:governance / demo:model-gateway / demo:codex-protocol / demo:codex-process
```

## 工程结构

| 路径 | 职责 |
| --- | --- |
| packages/core | 无 Node 依赖的 Engine、状态迁移、领域与仓库契约 |
| packages/ports | Host 依赖的边界接口，type-only 依赖 core |
| packages/contracts | 网页可读取的公开 DTO |
| packages/source-protocol | 从 Autoloop 适配的事件/回执校验与时区 cron |
| packages/session-contracts | 从 Lancer 复用的会话、用量、运行时与交接契约 |
| packages/store-sqlite | SQLite 事务、审计查询与持久化 Outbox |
| packages/planning | DAG 就绪选择、冻结契约入口与有界历史监督 |
| packages/auditor | 独立验收公开入口与可信证据评估 |
| packages/governance | 现金预留、一次性操作授权与 Tool Gateway |
| packages/workers | Worker 注册、能力路由与离线协议解析 |
| packages/worker-process | 固定子进程 stdio/生命周期与 Codex/DSH 执行适配 |
| packages/model-gateway | 只读发现、fixture 回归与内置 Go 网关私有客户端 |
| packages/connectors-lulu | Lulu 只读健康/能力与签名授权提交客户端 |
| packages/autoloop | Autoloop 事件→规则→run→Agent→卡片→tick 内核（vendored） |
| apps/server | Host 装配、独占锁、账本、本机 HTTP/认证/路由、受治理模型与 Agent 调度 |
| apps/web | React/Vite 任务板 + Lancer light-ui 动画；只使用公开 contracts |
| services/damingd | 内置 daming Go 网关（vendored 自 yetone/magpie 的精简 nogui 源码，仅保留供应商/账号/模型路由/网关；随daming 启动，无需外部 Magpie） |
| services/model-gateway-go | 历史单发送 Go 分支（¥5 烟测证据保留） |
| scripts | 测试发现、TypeScript AST 架构检查、演示与验收脚本 |

任务状态机只属于 core 的 Engine；source-protocol 与 session-contracts 不会独立调度任务。安装与测试不依赖 `lancer` 或 `agent-autoloop` 存在。

## 许可

- 第三方许可与来源：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)、[licenses/upstream-reuse.json](licenses/upstream-reuse.json)

daming 自有代码的开源许可尚未由创建者决定；复用的第三方 MIT 源码保留各自许可证。
