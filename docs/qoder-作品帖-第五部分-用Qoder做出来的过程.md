# 用 Qoder 做出来的过程（哪几步交给它、你改了什么）

> 截图 1：Qoder 工作区里的大铭 monorepo 文件树 + 一次对话记录

我是用 Qoder 一步步把《大铭》搭出来的。大铭是一个面向 Windows 11 的本地多 Agent 治理与协作平台：用户用自然语言提目标，它负责拆任务、按能力调度 DSH / Codex / Claude Code 执行、在花钱和危险操作前卡预算与授权、用独立证据验收，并把结果、费用、决策理由和审计记录摊开给你看。分工上——**我定义问题、定架构边界、砍范围、定验收；Qoder 负责把规则实现成能跑的系统。**

## 交给 Qoder 的部分

1. **工程骨架**：我给出"TypeScript + pnpm workspace + Node 24、React/Vite 前端、本地起 Host"的要求，Qoder 搭出 monorepo——`packages/core`（Engine 与状态迁移）、`packages/ports`（边界接口）、`packages/contracts`（网页可读 DTO）、`apps/server`（Host 装配）、`apps/web`（任务板），并按"core 不许依赖 Node、web 只准用 contracts"的分层落下来。

> 截图 2：`packages/governance` 的现金预留 / 一次性授权代码 + Qoder 对话

2. **治理内核**：我把三条硬规则讲给它——花钱先做现金预留、危险操作走一次性授权、结果不确定就保留未知转人工不猜。Qoder 实现成 `packages/governance` 与 `packages/store-sqlite`（SQLite 事务 + 审计 + Outbox）。
3. **任务状态机与规划**：我规定"状态只属于 core 的 Engine"。Qoder 写了 `packages/core` 的状态迁移、`packages/planning` 的 DAG 就绪选择、`packages/source-protocol` 的事件回执与时区 cron。
4. **多执行器路由**：我要"按真实能力在 DSH / Codex / Claude Code 之间选执行者"，Qoder 做了 `packages/workers` 能力路由与 `packages/worker-process` 的子进程执行适配。
5. **独立验收**：我把原则定死"交付不许执行者自证"，Qoder 写了 `packages/auditor`——用可信证据判定完成。

> 截图 3：`apps/web` 任务板界面 + TaskBoard/PipelinePanel 组件

6. **前端任务板**：我要"流程画布 + SSE 实时 + 审批/审计/费用可见"，Qoder 用 React 19 + Vite 写出 `apps/web` 的 `TaskBoard`、`CrewPanel`、`PipelinePanel`、`ExecutionGraphPanel`、`BudgetPanel`、`CodexApprovalPanel` 等整套面板。
7. **内置网关**：我要"不依赖外部 Magpie、随大铭自启"，Qoder 在 `services/damingd` 搭出 Go 网关并写好启动脚本。
8. **工程校验**：Qoder 写了 `pnpm check`（test + typecheck + 架构边界检查）和一批 `demo:*` / `probe:*` 回归脚本。

## 我改的部分（我做的判断，AI 没替我做的）

- **砍范围**：Qoder 想铺满 14 个包，我收到"治理内核 + 任务板"这条主线，先跑通"拆解→派工→卡预算→验收→展示"。
- **改验收口径**：它早期让执行器自报完成，我改成**独立 auditor 用证据判定**，执行器无权自证。
- **加现金硬约束**：从"统计花费"改成**派工前现金预留**，钱不够直接不派工，宁可停不可超。
- **改不确定性处理**：它会把超时当失败重试，我要求**保留未知、转人工核对**。
- **加架构边界**：它让 web 直接引 core 类型，我加边界检查脚本禁止跨层 import、`core` 不许碰 Node。

> 截图 4：`pnpm check` 通过输出 / demo 跑通的终端

一句话：**Qoder 负责实现——骨架、治理内核、状态机、执行器路由、独立验收、整套 React 任务板、Go 网关、校验脚本；我负责定命题、定分层边界、砍主线、定验收与现金口径、处理未知、逐层挑毛病验收。** 每加一块我先定验收标准、让 Qoder 实现，再跑 `pnpm check` 和 demo 脚本挑问题、让它针对具体条件改，来回收敛到现在能跑通完整闭环。
