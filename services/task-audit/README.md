# daming 任务监控与审计服务

这是一套可选的本机服务。daming 桌面端继续用原有 Engine 和 SQLite 执行任务。采集器以只读方式打开一个明确指定的任务库，审计服务只记录状态变迁，无法派工、重试、审批或修改任务。

## 先运行隔离验收

需要 Node.js 24.18+、Python 3.10+ 和支持 Linux 容器的 Docker Compose v2 或更新版本。主机 Python 只使用标准库，服务依赖安装在镜像中。以下命令在 `services/task-audit` 执行，请先在仓库根目录执行 pnpm install --frozen-lockfile。

```sh
node --test tests/export.test.mjs
python -X utf8 tests/integration.py
```

集成测试使用随机 Compose 项目名、回环端口、临时数据库和独立凭据。首次构建需要下载基础镜像和 Python 依赖。测试会暂停自己的服务、模拟队列丢消息，等待真实的 60 秒补发窗口，退出时清理本次测试项目的容器和卷。它不会读取桌面端数据库或启动真实 Agent。

## 本机部署

每套部署只跟踪一个 SQLite 事件库。首次使用时创建独立凭据，再启动服务。

```sh
python -X utf8 manage.py init
python -X utf8 manage.py up
python -X utf8 manage.py metrics
```

`init` 以独占创建方式生成已被 Git 忽略的 `.env.audit`，文件中含读写令牌和数据库密码，请限制本机文件访问权限并妥善保管。默认 HTTP 入口仅绑定 `127.0.0.1:18731`，端口冲突时可以在首次启动前调整 `AUDIT_PORT`。PostgreSQL 和 Redis 不发布主机端口。API 与两个后台进程使用普通数据库角色，初始化管理员密码只交给数据库容器。此配置面向可信的单机 Docker 环境，未提供公网、多租户或防篡改存证能力。

未执行采集时，监控返回 `source_stale=true`。可用下面的命令创建全新隔离样例并查询。请将演示和正式数据分开部署，避免将演示事件写入正式审计库。

```sh
node tests/fixture.mjs demo.sqlite
python -X utf8 manage.py sync demo.sqlite
python -X utf8 manage.py events alpha --limit 2
python -X utf8 manage.py tasks failed
python -X utf8 manage.py metrics
```

任务视图异步更新，等 `backlog` 为 0 后，样例应显示完成、失败、排队各一个任务。演示文件由使用者保留。采集命令默认追到本次观察到的日志末尾后退出。对于获准接入的独立任务库，可指定绝对路径并加 `--follow`，每 5 秒追踪一次，按 Ctrl+C 停止。主机服务的任务库相对其运行根目录为 `host/tasks.sqlite`，不自动探测或接入。停止容器用 `python -X utf8 manage.py stop`，保留数据卷，再次执行 `up` 可恢复。

## 监控看板与本机压测

下列命令从 `services/task-audit` 目录执行。完成上文的 `init` 后，使用 `monitor` 代替 `up`，即可同时启动审计服务和监控组件。已有凭据无需重建。

```sh
python -X utf8 manage.py monitor
```

打开 [Grafana 任务审计看板](http://127.0.0.1:18732/d/daming-audit/daming)。Grafana 仅向本机开放匿名只读视图，任何能访问此回环端口的本机用户均可看到汇总指标。仅用于可信单机环境。Prometheus 不发布主机端口，使用独立的采集令牌，每 5 秒访问一次 `/internal/metrics`。保留期最多 7 天或 512 MB。停止时运行 `python -X utf8 manage.py stop`，后续仍用 `monitor` 启动。在停止监控前请勿单独切换到普通 `up`，以免旧采集器继续访问已关闭的采集接口。

看板展示接口可达性、源端新鲜度、消费组、任务总数、失败任务和积压。查询图按近 30 秒统计请求速率和服务端耗时。耗时基于直方图插值，短时流量可能被平滑。无样本时分位数为空。任务标识、查询参数和请求正文不作为指标标签。只支持当前单 Uvicorn 进程部署。

独立压测使用临时凭据、随机回环端口与独立容器卷，不依赖已运行的服务或 `.env.audit`。以下命令生成一份新的离线报告，文件名必须尚未使用。

```sh
python -X utf8 tests/benchmark.py --output run-1.json
python -X utf8 tests/report.py run-1.json --output report.html
```

可为压测增加 `--hold 120`，在最后保留容器两分钟查看看板。控制台会显示本次 Grafana 端口。报告脚本可接收多个 JSON 文件，按各指标中位数汇总。参见[三轮实测报告](../../showcase/performance.html)和[验收说明](./BENCHMARK.md)。

## 事件流与故障处理

1. `export.mjs` 在一个 SQLite 只读事务内核对上次的序号、来源 ID 和事件 ID，按序取最多 200 条，结束事务后才发 HTTP 请求。只导出事件、来源、任务、运行和尝试标识，以及序号、类型、时间和状态。标题、目标、命令、正文和工具结果留在本地。标识本身仍可能敏感。
2. FastAPI 分离采集和查询权限。写入端用 PostgreSQL 行锁串行校验游标，事件和新游标在同一事务提交。序号主键和来源、事件联合唯一约束防止重复。冲突返回 409，重新同步时从服务器游标恢复。遇到断档、日志回退或检查点不符应核实输入库，不能直接跳过。末条事件校验无法识别所有历史分叉。
3. 事件行同时充当待发布记录。发布进程用 `FOR UPDATE SKIP LOCKED` 批量领取，向 Redis Streams 发送序号。写入 Redis 后才记录发布时间。超过 60 秒尚未完成投影的事件会再次发布。流长度达到 5,000 时暂停新一批发布，未处理事件留在 PostgreSQL。Redis 中断时仍可采集并查询已入库的历史。
4. 消费者组用 `XAUTOCLAIM` 接管空闲超过 15 秒的待确认消息。每批按序锁定事件，按任务取最新状态，只有更大的序号可以更新任务视图。投影和处理标记在同一 PostgreSQL 事务内完成，提交后才执行 `XACK` 与 `XDEL`。采用至少一次投递，重复消息不会重复计算任务。流仅供此消费组使用。
5. 任务历史保留在 PostgreSQL，未设置自动清理。长期使用应监控磁盘。PostgreSQL 停机时采集器的跟随模式会退避重试，能否补采取决于源库仍保留事件。查看故障原因需回到 daming，服务不存储原始报错正文。

## 查询接口

管理脚本自动读取本地令牌。直接调用 API 时使用 `Authorization: Bearer <token>`，采集与查询使用不同令牌。

| 接口 | 权限 | 用途 |
| --- | --- | --- |
| GET /health | 无 | 只检查 API 和数据库连接 |
| GET /v1/cursor | 写 | 读取断点及末条事件标识 |
| POST /v1/events | 写 | 提交连续事件及本轮观察到的最大序号 |
| GET /v1/events?task_id=alpha | 读 | 按序号降序返回任务历史 |
| GET /v1/tasks?status=failed | 读 | 查询当前状态为失败的任务 |
| GET /v1/metrics | 读 | 查询任务数、失败数、积压、采集时间和消费组情况 |

两个列表接口支持 `limit` 和排他游标 `before`，下一页使用当前页最后一项的 `seq`。单页最多 200 条。任务列表随新投影变化。

| 指标 | 含义 |
| --- | --- |
| position / source_gap | 已入库序号及相对上次已知源日志末尾的差值 |
| last_poll / source_stale | 最后同步时间，超过 30 秒未轮询或从未同步时标记过期 |
| backlog / oldest_pending | 已入库但尚未投影的事件数与最早接收时间 |
| total_tasks / failed_tasks / by_status | 按任务最新已投影状态统计，失败任务计一次 |
| stream.pending / stream.lag | 已领取未确认及尚未交付给消费组的消息数。Redis 不可用或组未创建时 stream 为 null |

一次性采集完成 30 秒后同样会标记过期。积压为 0 只能说明已入库的事件处理完毕，还需结合采集新鲜度和源端差值判断是否追平。
