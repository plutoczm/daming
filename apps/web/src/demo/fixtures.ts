// Offline demo fixtures for the public Qoder Sites build (VITE_DAMING_DEMO=1).
// Shapes are compile-checked against the public contracts; content is hand-written
// sample data, never real account, billing or model output.
import type {
  AutoloopStateView, AvailableModelsView, CrewOverviewView, DeepSeekBalanceView,
  ExecutionGraphView, ExecutionNodeView, GatewayObservabilityView,
  LuluStatusView, MagpieReadView, MagpieStatusView, PlatformCatalogView,
  PortfolioDigestView, ProjectPricingView, ProjectAgentStatusView, SessionView,
  TaskDetailView, TaskEventView, TaskStatus, TaskSummaryView
} from '@daming/contracts';

const now = '2026-11-27T02:30:00.000Z';
const at = (minutesAgo: number): string =>
  new Date(Date.parse(now) - minutesAgo * 60_000).toISOString();

export const session: SessionView = {
  csrfToken: 'demo-readonly-token',
  role: 'readonly',
  expiresAt: at(-60 * 24),
  mfaEnabled: false,
  localMode: true
};

export const tasks: readonly TaskSummaryView[] = [
  {
    taskId: 'demo-paper-digest',
    title: '汇总本周多模态检索文献',
    goal: '把 12 篇新论文按方法 / 数据集归档，生成可复核的摘要与引用清单。',
    status: 'running',
    createdAt: at(180),
    updatedAt: at(3),
    budget: { currency: 'CNY', limitMinor: 2000, spentMinor: 640, heldMinor: 600, breached: false },
    progress: { totalSteps: 3, completedSteps: 1, assignmentCount: 2, reviewCount: 1 }
  },
  {
    taskId: 'demo-upload-raw',
    title: '把实验原始数据上传到共享盘',
    goal: '把 2026-11 批次的原始采集数据（4.2GB）写入团队共享盘。',
    status: 'awaiting_approval',
    createdAt: at(95),
    updatedAt: at(12),
    budget: { currency: 'CNY', limitMinor: 500, spentMinor: 0, heldMinor: 0, breached: false },
    progress: { totalSteps: 1, completedSteps: 0, assignmentCount: 0, reviewCount: 0 }
  },
  {
    taskId: 'demo-refactor-store',
    title: '重构课程项目的数据层',
    goal: '把 SQLite 访问收敛到一个仓储层，补上事务与审计测试。',
    status: 'reviewing',
    createdAt: at(320),
    updatedAt: at(8),
    budget: { currency: 'CNY', limitMinor: 3000, spentMinor: 1240, heldMinor: 0, breached: false },
    progress: { totalSteps: 4, completedSteps: 3, assignmentCount: 4, reviewCount: 3 }
  },
  {
    taskId: 'demo-weekly-report',
    title: '生成周报并归档',
    goal: '汇总本周任务、花费与验收记录，生成周报文件。',
    status: 'completed',
    createdAt: at(1440),
    updatedAt: at(600),
    budget: { currency: 'CNY', limitMinor: 1000, spentMinor: 420, heldMinor: 0, breached: false },
    progress: { totalSteps: 2, completedSteps: 2, assignmentCount: 2, reviewCount: 2 }
  },
  {
    taskId: 'demo-rename-images',
    title: '批量重命名 1200 张实验图像',
    goal: '按采集时间与样本编号重命名全部图像，并输出映射表。',
    status: 'blocked',
    createdAt: at(60),
    updatedAt: at(25),
    budget: { currency: 'CNY', limitMinor: 1500, spentMinor: 0, heldMinor: 0, breached: false },
    progress: { totalSteps: 2, completedSteps: 0, assignmentCount: 0, reviewCount: 0 }
  }
];

function detail(task: TaskSummaryView, over: Partial<TaskDetailView>): TaskDetailView {
  return {
    ...task,
    blockedReason: null,
    plan: null,
    assignments: [],
    reviews: [],
    decisions: [],
    workerRoutes: [],
    approvals: [],
    reconciliations: [],
    events: [],
    audit: [],
    ...over
  };
}

function events(taskId: string, rows: readonly [string, string][]): readonly TaskEventView[] {
  return rows.map(([type, occurredAt], index) => ({ sequence: index + 1, type, occurredAt, sourceId: taskId }));
}

export const taskDetails: Readonly<Record<string, TaskDetailView>> = {
  'demo-paper-digest': detail(tasks[0], {
    plan: {
      planId: 'plan-paper-digest', version: 1, category: 'research-digest',
      policyVersion: 'p1', steps: [
        { stepId: 's1', description: '检索并筛出本周新论文', workerId: 'dsh', dependsOn: [], maxReworks: 1 },
        { stepId: 's2', description: '按方法聚类并生成摘要', workerId: 'codex', dependsOn: ['s1'], maxReworks: 2 },
        { stepId: 's3', description: '独立评审摘要与引用', workerId: 'claude-code', dependsOn: ['s2'], maxReworks: 1 }
      ]
    },
    assignments: [
      { assignmentId: 'a1', stepId: 's1', workerId: 'dsh', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['papers.json'], resultPreview: '筛出 12 篇，去重后保留 9 篇', startedAt: at(170), endedAt: at(150) },
      { assignmentId: 'a2', stepId: 's2', workerId: 'codex', stepAttempt: 1, effectStatus: 'executing', deliveryStatus: null, reviewVerdict: null, artifactKeys: [], resultPreview: null, startedAt: at(20), endedAt: null }
    ],
    reviews: [{ assignmentId: 'a1', verdict: 'pass', reasons: ['引用可追溯', '去重规则可复核'] }],
    decisions: [{ sequence: 1, reason: '测试通过且证据齐全，并发 1→2', samples: 2, previousConcurrency: 1, nextConcurrency: 2 }],
    workerRoutes: [{
      stepId: 's2', assignedWorkerId: 'codex', selectedWorkerId: 'codex',
      eligibleWorkerIds: ['codex', 'dsh'], excluded: [{ workerId: 'dsh', reasons: ['模型账号额度不足'] }]
    }],
    approvals: [{ operationId: 'op-paper-reserve', status: 'consumed', expiresAt: at(120) }],
    events: events('demo-paper-digest', [
      ['task_created', at(180)], ['task_transitioned', at(175)], ['budget_set', at(174)],
      ['budget_reserved', at(170)], ['workflow_assign', at(170)], ['workflow_review', at(148)],
      ['workflow_assign', at(20)]
    ]),
    audit: [
      { sequence: 1, type: 'budget_set', at: at(174), amountMinor: 2000 },
      { sequence: 2, type: 'budget_reserved', at: at(170), amountMinor: 600 },
      { sequence: 3, type: 'quote_issued', at: at(171), amountMinor: 600 },
      { sequence: 4, type: 'approval_issued', at: at(168), amountMinor: null },
      { sequence: 5, type: 'tool_started', at: at(167), amountMinor: null },
      { sequence: 6, type: 'budget_settled', at: at(150), amountMinor: 240 }
    ]
  }),
  'demo-upload-raw': detail(tasks[1], {
    plan: {
      planId: 'plan-upload-raw', version: 1, category: 'irreversible-egress',
      policyVersion: 'p1', steps: [
        { stepId: 's1', description: '把原始数据写入团队共享盘 /team/raw/2026-11', workerId: 'dsh', dependsOn: [], maxReworks: 0 }
      ]
    },
    approvals: [{ operationId: 'op-upload-raw', status: 'issued', expiresAt: at(-30) }],
    events: events('demo-upload-raw', [
      ['task_created', at(95)], ['task_transitioned', at(94)], ['budget_set', at(93)],
      ['quote_issued', at(92)], ['approval_issued', at(90)], ['task_transitioned', at(12)]
    ]),
    audit: [
      { sequence: 1, type: 'budget_set', at: at(93), amountMinor: 500 },
      { sequence: 2, type: 'quote_issued', at: at(92), amountMinor: 450 },
      { sequence: 3, type: 'approval_issued', at: at(90), amountMinor: null }
    ]
  }),
  'demo-refactor-store': detail(tasks[2], {
    plan: {
      planId: 'plan-refactor', version: 2, category: 'code-refactor',
      policyVersion: 'p1', steps: [
        { stepId: 's1', description: '抽出仓储接口', workerId: 'claude-code', dependsOn: [], maxReworks: 2 },
        { stepId: 's2', description: '实现 SQLite 仓储', workerId: 'claude-code', dependsOn: ['s1'], maxReworks: 2 },
        { stepId: 's3', description: '补事务与审计测试', workerId: 'codex', dependsOn: ['s2'], maxReworks: 2 },
        { stepId: 's4', description: '独立评审并给出证据', workerId: 'dsh', dependsOn: ['s3'], maxReworks: 1 }
      ]
    },
    assignments: [
      { assignmentId: 'b1', stepId: 's1', workerId: 'claude-code', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['repo.ts'], resultPreview: '接口与现有调用方对齐', startedAt: at(300), endedAt: at(260) },
      { assignmentId: 'b2', stepId: 's2', workerId: 'claude-code', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['sqlite-repo.ts'], resultPreview: '事务包裹全部写路径', startedAt: at(250), endedAt: at(190) },
      { assignmentId: 'b3', stepId: 's3', workerId: 'codex', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['store.test.ts'], resultPreview: '新增 14 个测试，全部通过', startedAt: at(180), endedAt: at(80) },
      { assignmentId: 'b4', stepId: 's4', workerId: 'dsh', stepAttempt: 1, effectStatus: 'executing', deliveryStatus: null, reviewVerdict: null, artifactKeys: [], resultPreview: null, startedAt: at(20), endedAt: null }
    ],
    reviews: [
      { assignmentId: 'b1', verdict: 'pass', reasons: ['调用方零改动'] },
      { assignmentId: 'b2', verdict: 'pass', reasons: ['写路径均有事务'] },
      { assignmentId: 'b3', verdict: 'pass', reasons: ['14/14 测试通过'] }
    ],
    workerRoutes: [{ stepId: 's4', assignedWorkerId: 'dsh', selectedWorkerId: 'dsh', eligibleWorkerIds: ['dsh', 'claude-code'], excluded: [] }],
    events: events('demo-refactor-store', [
      ['task_created', at(320)], ['task_transitioned', at(319)], ['workflow_install', at(315)],
      ['budget_set', at(314)], ['workflow_assign', at(300)], ['workflow_review', at(262)],
      ['workflow_assign', at(250)], ['workflow_review', at(192)], ['workflow_assign', at(180)],
      ['workflow_review', at(82)], ['workflow_assign', at(20)]
    ]),
    audit: [
      { sequence: 1, type: 'budget_set', at: at(314), amountMinor: 3000 },
      { sequence: 2, type: 'budget_reserved', at: at(300), amountMinor: 900 },
      { sequence: 3, type: 'budget_settled', at: at(260), amountMinor: 380 },
      { sequence: 4, type: 'budget_reserved', at: at(250), amountMinor: 900 },
      { sequence: 5, type: 'budget_settled', at: at(190), amountMinor: 410 },
      { sequence: 6, type: 'budget_settled', at: at(80), amountMinor: 450 }
    ]
  }),
  'demo-weekly-report': detail(tasks[3], {
    plan: {
      planId: 'plan-weekly', version: 1, category: 'local-delivery',
      policyVersion: 'p1', steps: [
        { stepId: 's1', description: '汇总本周任务与花费', workerId: 'dsh', dependsOn: [], maxReworks: 1 },
        { stepId: 's2', description: '写周报并归档', workerId: 'codex', dependsOn: ['s1'], maxReworks: 1 }
      ]
    },
    assignments: [
      { assignmentId: 'c1', stepId: 's1', workerId: 'dsh', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['digest.json'], resultPreview: '6 项目 · 18 任务 · ¥12.40', startedAt: at(1400), endedAt: at(1360) },
      { assignmentId: 'c2', stepId: 's2', workerId: 'codex', stepAttempt: 1, effectStatus: 'settled', deliveryStatus: 'delivered', reviewVerdict: 'pass', artifactKeys: ['report.md'], resultPreview: '周报已写入隔离目录', startedAt: at(1300), endedAt: at(620) }
    ],
    reviews: [
      { assignmentId: 'c1', verdict: 'pass', reasons: ['数字与账本一致'] },
      { assignmentId: 'c2', verdict: 'pass', reasons: ['文件存在且可读'] }
    ],
    events: events('demo-weekly-report', [
      ['task_created', at(1440)], ['task_transitioned', at(1439)], ['budget_set', at(1438)],
      ['budget_reserved', at(1400)], ['workflow_assign', at(1400)], ['workflow_review', at(1362)],
      ['workflow_assign', at(1300)], ['workflow_review', at(622)], ['effect_settled', at(610)],
      ['task_transitioned', at(600)]
    ]),
    audit: [
      { sequence: 1, type: 'budget_set', at: at(1438), amountMinor: 1000 },
      { sequence: 2, type: 'budget_reserved', at: at(1400), amountMinor: 300 },
      { sequence: 3, type: 'budget_settled', at: at(1360), amountMinor: 180 },
      { sequence: 4, type: 'budget_settled', at: at(620), amountMinor: 240 }
    ]
  }),
  'demo-rename-images': detail(tasks[4], {
    blockedReason: '单笔预估 ¥18.60 超出项目 spendCap ¥10.00，已暂停等待你调整授权档位。',
    plan: {
      planId: 'plan-rename', version: 1, category: 'bulk-file-op',
      policyVersion: 'p1', steps: [
        { stepId: 's1', description: '读取 1200 张图像的采集时间与编号', workerId: 'dsh', dependsOn: [], maxReworks: 1 },
        { stepId: 's2', description: '批量重命名并输出映射表', workerId: 'codex', dependsOn: ['s1'], maxReworks: 1 }
      ]
    },
    events: events('demo-rename-images', [
      ['task_created', at(60)], ['task_transitioned', at(59)], ['quote_issued', at(50)],
      ['task_transitioned', at(25)]
    ]),
    audit: [
      { sequence: 1, type: 'quote_issued', at: at(50), amountMinor: 1860 }
    ]
  })
};

const nodes: readonly ExecutionNodeView[] = [
  { nodeId: 'goal', kind: 'goal', label: '目标', detail: '12 篇新论文 → 可复核摘要', state: 'done', stepId: null, assignmentId: null, attempt: null, runtime: null, providerId: null, modelId: null, tokens: null, costMinor: null, lastEventType: 'task_created', lastEventAt: at(180), error: null, evidence: ['task'], unknown: [] },
  { nodeId: 'orch', kind: 'orchestrator', label: '单一 Engine', detail: '唯一写入者：状态 / 预算 / 授权', state: 'done', stepId: null, assignmentId: null, attempt: null, runtime: null, providerId: null, modelId: null, tokens: null, costMinor: null, lastEventType: 'budget_reserved', lastEventAt: at(170), error: null, evidence: ['task'], unknown: [] },
  { nodeId: 's1', kind: 'agent', label: 'DSH · 筛选论文', detail: '检索并去重', state: 'done', stepId: 's1', assignmentId: 'a1', attempt: 1, runtime: 'dsh', providerId: 'deepseek', modelId: 'deepseek-chat', tokens: { input: 18400, output: 900 }, costMinor: 240, lastEventType: 'workflow_review', lastEventAt: at(148), error: null, evidence: ['task', 'agent-profile', 'gateway'], unknown: [] },
  { nodeId: 's2', kind: 'agent', label: 'Codex · 聚类摘要', detail: '按方法聚类并生成摘要', state: 'running', stepId: 's2', assignmentId: 'a2', attempt: 1, runtime: 'codex', providerId: 'codex-sub', modelId: 'gpt-5-codex', tokens: { input: 22100, output: 1400 }, costMinor: 400, lastEventType: 'workflow_assign', lastEventAt: at(20), error: null, evidence: ['task', 'agent-profile', 'model-binding'], unknown: [] },
  { nodeId: 's3', kind: 'review', label: 'Claude Code · 独立评审', detail: '只认确定性证据', state: 'pending', stepId: 's3', assignmentId: null, attempt: null, runtime: 'claude-code', providerId: 'deepseek', modelId: 'deepseek-chat', tokens: null, costMinor: null, lastEventType: null, lastEventAt: null, error: null, evidence: ['task'], unknown: ['usage'] },
  { nodeId: 'out', kind: 'delivery', label: '交付物', detail: '摘要 + 引用清单', state: 'pending', stepId: null, assignmentId: null, attempt: null, runtime: null, providerId: null, modelId: null, tokens: null, costMinor: null, lastEventType: null, lastEventAt: null, error: null, evidence: ['derived'], unknown: ['artifact'] }
];

export const executionGraphs: Readonly<Record<string, ExecutionGraphView>> = {
  'demo-paper-digest': {
    taskId: 'demo-paper-digest', generatedAt: now, title: tasks[0].title, goal: tasks[0].goal,
    status: tasks[0].status, nodes,
    edges: [
      { edgeId: 'e1', from: 'goal', to: 'orch', kind: 'dispatch', state: 'done', label: '受理', evidence: 'task' },
      { edgeId: 'e2', from: 'orch', to: 's1', kind: 'dispatch', state: 'done', label: '派工', evidence: 'task' },
      { edgeId: 'e3', from: 's1', to: 's2', kind: 'handoff', state: 'done', label: '回执', evidence: 'derived' },
      { edgeId: 'e4', from: 's2', to: 's3', kind: 'review', state: 'pending', label: '评审', evidence: 'derived' },
      { edgeId: 'e5', from: 's3', to: 'out', kind: 'delivery', state: 'pending', label: '交付', evidence: 'task' }
    ],
    events: [
      { eventId: 'g1', at: at(180), type: 'task_created', label: '任务创建', nodeId: 'goal', state: 'done', source: 'task' },
      { eventId: 'g2', at: at(170), type: 'budget_reserved', label: '预算预留 ¥6.00', nodeId: 'orch', state: 'done', source: 'task' },
      { eventId: 'g3', at: at(148), type: 'workflow_review', label: '筛选步骤评审通过', nodeId: 's1', state: 'done', source: 'review' },
      { eventId: 'g4', at: at(20), type: 'workflow_assign', label: 'Codex 接单', nodeId: 's2', state: 'running', source: 'task' }
    ],
    coverage: {
      modelRequests: 'partial', toolCalls: 'persisted', runtimeBinding: 'persisted', usage: 'partial',
      notes: ['演示数据：用量为预置样例，不代表真实计费。']
    },
    crew: null
  }
};

export const portfolio: PortfolioDigestView = {
  dayKey: '2026-11-27',
  generatedAt: now,
  totals: { projects: 6, needsYou: 2, atRisk: 1, awaitingAcceptance: 1, healthy: 2 },
  realtime: [
    {
      itemId: 'esc-upload', projectId: 'p-exp', projectName: '实验数据平台',
      kind: 'irreversible', severity: 'high', bucket: 'needs_you',
      summary: '把 4.2GB 原始数据上传到团队共享盘',
      recommendation: '批准本次上传（仅这批 2026-11 数据）',
      impact: '未脱敏数据会写入 /team/raw/2026-11；批准只对这一批生效，不会变成永久放行。',
      evidence: ['预估 ¥4.50', '目标目录已存在', '上传工具仅本批次可用'],
      defaultAction: 'hold', realtime: true, createdAt: at(12), deadlineAt: at(-120)
    },
    {
      itemId: 'esc-budget', projectId: 'p-course', projectName: '课程项目 · 数据层重构',
      kind: 'budget', severity: 'medium', bucket: 'needs_you',
      summary: '批量重命名 1200 张图像：单笔预估 ¥18.60 超 spendCap ¥10.00',
      recommendation: '把本项目 spendCap 调到 ¥20，或改走本地规则脚本（0 花费）',
      impact: '调档位只影响本项目；改走本地脚本需要你确认目录范围。',
      evidence: ['报价 ¥18.60', '当前 spendCap ¥10.00', '上次同类任务实际 ¥0'],
      defaultAction: 'hold', realtime: true, createdAt: at(25), deadlineAt: at(-240)
    }
  ],
  digest: [
    {
      itemId: 'esc-accept', projectId: 'p-course', projectName: '课程项目 · 数据层重构',
      kind: 'acceptance', severity: 'low', bucket: 'awaiting_acceptance',
      summary: 's1–s3 证据 PASS，等待里程碑验收',
      recommendation: '按 auto 档自动验收，或点开看 14 个测试证据',
      impact: '自动验收不会跳过证据检查。',
      evidence: ['14/14 测试通过', '调用方零改动'],
      defaultAction: 'advance', realtime: false, createdAt: at(80), deadlineAt: at(-600)
    },
    {
      itemId: 'esc-anomaly', projectId: 'p-lab', projectName: '实验室 · 检索增强',
      kind: 'anomaly', severity: 'medium', bucket: 'at_risk',
      summary: '连续 2 次评审未过，返工预算剩 0',
      recommendation: '换执行者（Codex → Claude Code）或收窄范围',
      impact: '换人会重新预留预算；收窄范围需要更新验收标准。',
      evidence: ['review fail ×2', 'maxReworks 用尽'],
      defaultAction: 'pause', realtime: false, createdAt: at(150), deadlineAt: at(-900)
    },
    {
      itemId: 'esc-contract', projectId: 'p-new', projectName: '新项目 · 校园二手平台',
      kind: 'contract', severity: 'low', bucket: 'needs_you',
      summary: '开工确认：spec / 目标 / 验收标准',
      recommendation: '确认 spec v1 并选「托管档」',
      impact: '这是本项目唯一一次开工确认，之后除非范围变更不再打扰。',
      evidence: ['spec 4 节齐全', '验收标准可测试'],
      defaultAction: 'hold', realtime: false, createdAt: at(300), deadlineAt: at(-1440)
    }
  ],
  autoHandled: [
    '04:10 自动验收通过「文献摘要 v2」：引用检查与去重证据都 PASS',
    '06:32 合并 2 条低危提醒进本周 digest（未打扰）'
  ],
  notes: ['演示数据：每项目每天最多 2 次实时打扰，超出并入 digest。']
};

export const autoloop: AutoloopStateView = {
  enabled: true,
  agentHealth: [
    { id: 'architect', status: 'available', reason: '模型账号可用' },
    { id: 'coder', status: 'available', reason: 'Codex 订阅在线' },
    { id: 'reviewer', status: 'available', reason: '只读评审通道正常' }
  ],
  totals: { running: 1, queued: 2, done: 5, cards: 3 },
  sources: [{ id: 'inbox', name: '统一收件箱' }, { id: 'feishu', name: '飞书决策卡' }],
  agents: [
    { id: 'architect', name: '架构师', use: '拆解与派工', worker: 'dsh' },
    { id: 'coder', name: '执行者', use: '写代码与运行测试', worker: 'codex' },
    { id: 'reviewer', name: '评审员', use: '独立验收', worker: 'claude-code' }
  ],
  channels: [{ id: 'feishu', name: '飞书' }],
  rules: [
    { name: '预算超阈值', when: '单笔 > spendCap', to: '决策卡' },
    { name: '评审连续未过', when: 'fail ×2', to: '暂停并升级' }
  ],
  runs: [
    { id: 1, rule: '每日 digest', agent: '架构师', state: 'done', createdAt: at(600), summary: '6 项目巡检完成' },
    { id: 2, rule: '预算巡检', agent: '评审员', state: 'running', createdAt: at(30) }
  ],
  cards: [
    { id: 1, kind: 'ask', state: 'open', title: '是否批准本次上传', text: '仅对 2026-11 批次生效。', options: ['批准', '驳回', '暂缓'] }
  ]
};

export const projectStatus: ProjectAgentStatusView = {
  enabled: true, readonlyModels: true, mergeEnabled: false,
  reason: '演示版：真实项目执行在 Windows 本机进行，这里只展示只读视图。'
};

export const projectPricing: ProjectPricingView = {
  currency: 'CNY', current: true, checkedAt: at(30), expiresAt: at(-1440),
  source: '演示数据',
  peak: {
    flashInputMissMinorPerMillion: 50, flashOutputMinorPerMillion: 200,
    proInputMissMinorPerMillion: 200, proOutputMinorPerMillion: 800,
    searchOrFetchMinorPerThousand: 300
  },
  pricingIsHardSpendingCap: false, modelExecutionIsolated: false
};

export const magpieStatus: MagpieStatusView = {
  enabled: true, running: true, configured: true, version: 'damingd demo', port: 8317,
  checkedAt: now, health: 'ok'
};

export const deepseekBalance: DeepSeekBalanceView = {
  configured: true, available: false, currency: 'CNY', totalMinor: null,
  grantedMinor: null, toppedUpMinor: null, checkedAt: now,
  reason: '演示版不联网查询余额'
};

export const luluStatus: LuluStatusView = {
  enabled: false, health: 'unknown', capabilities: 'disabled', checkedAt: now,
  reason: '演示版未接入连接器'
};

export const magpieReads: Readonly<Record<string, MagpieReadView>> = {
  models: {
    alias: 'models', count: 3, checkedAt: now,
    labels: ['deepseek-chat', 'deepseek-reasoner', 'gpt-5-codex'],
    items: [
      { name: 'deepseek-chat', id: 'deepseek-chat', status: 'ready', kind: 'chat', detail: 'DeepSeek 官方' },
      { name: 'deepseek-reasoner', id: 'deepseek-reasoner', status: 'ready', kind: 'reasoner', detail: 'DeepSeek 官方' },
      { name: 'gpt-5-codex', id: 'gpt-5-codex', status: 'ready', kind: 'code', detail: 'Codex 订阅' }
    ]
  },
  providers: {
    alias: 'providers', count: 3, checkedAt: now, labels: ['DeepSeek', 'Codex 订阅', '本机 Ollama'],
    items: [
      { name: 'DeepSeek', id: 'deepseek', status: 'ready', detail: 'API · 余额制' },
      { name: 'Codex 订阅', id: 'codex-sub', status: 'ready', detail: '订阅额度' },
      { name: '本机 Ollama', id: 'local-ollama', status: 'ready', detail: '127.0.0.1:11434' }
    ]
  },
  quotas: {
    alias: 'quotas', count: 2, checkedAt: now, labels: ['Codex 周额度', 'DeepSeek 余额'],
    items: [
      { name: 'Codex 周额度', id: 'codex-week', status: 'ready', remainingPercent: 72, resetsAt: at(-2880) },
      { name: 'DeepSeek 余额', id: 'deepseek-cash', status: 'needs_setup', detail: '演示版不联网' }
    ]
  },
  plugins: { alias: 'plugins', count: 0, checkedAt: now, labels: [], items: [] }
};

export const platformCatalog: PlatformCatalogView = {
  providers: [
    { id: 'deepseek', api: 'openai-completions', baseUrl: 'https://api.deepseek.com', models: ['deepseek-chat', 'deepseek-reasoner'], apiKeyEnv: 'DEEPSEEK_API_KEY' },
    { id: 'codex-sub', api: 'openai-responses', baseUrl: 'https://chatgpt.com/backend-api/codex', models: ['gpt-5-codex'] },
    { id: 'local-ollama', api: 'openai-completions', baseUrl: 'http://127.0.0.1:11434', models: ['qwen3:8b'] }
  ],
  agents: [
    { agentId: 'dsh', name: 'DeepSeek Harness', runtime: 'dsh', providerId: 'deepseek', modelId: 'deepseek-chat', createdAt: at(4320) },
    { agentId: 'codex', name: 'Codex', runtime: 'codex', providerId: 'codex-sub', modelId: 'gpt-5-codex', createdAt: at(4320) },
    { agentId: 'claude', name: 'Claude Code', runtime: 'claude-code', providerId: 'deepseek', modelId: 'deepseek-chat', createdAt: at(4320) }
  ],
  defaultModel: 'deepseek-chat'
};

export const modelBinding = {
  catalog: {
    tenantId: 'demo-tenant',
    models: [
      { modelId: 'deepseek/deepseek-chat', providerId: 'deepseek', sourceKind: 'official_api', billing: 'cash', quota: {}, dispatchable: true },
      { modelId: 'deepseek/deepseek-reasoner', providerId: 'deepseek', sourceKind: 'official_api', billing: 'cash', quota: {}, dispatchable: true },
      { modelId: 'codex-sub/gpt-5-codex', providerId: 'codex-sub', sourceKind: 'subscription', billing: 'quota', quota: { remainingPercent: 72 }, dispatchable: true },
      { modelId: 'local-ollama/qwen3:8b', providerId: 'local-ollama', sourceKind: 'local', billing: 'cash', quota: {}, dispatchable: true }
    ],
    checkedAt: now,
    dispatchEnabled: false
  } satisfies AvailableModelsView,
  bindings: []
};

export const magpieInventory = {
  providers: [
    { id: 'deepseek', name: 'DeepSeek', models: ['deepseek-chat', 'deepseek-reasoner'], accountCount: 1, accountLabels: ['演示账号'], kind: 'native' },
    { id: 'codex-sub', name: 'Codex 订阅', models: ['gpt-5-codex'], accountCount: 1, accountLabels: ['演示账号'], kind: 'native' },
    { id: 'local-ollama', name: '本机 Ollama', models: ['qwen3:8b'], accountCount: 1, accountLabels: ['本机'], kind: 'native' }
  ],
  accounts: [
    { provider: 'deepseek', id: 'demo-deepseek', type: 'oauth', hasAccess: true, hasRefresh: true, detail: '演示账号' },
    { provider: 'codex-sub', id: 'demo-codex', type: 'oauth', hasAccess: true, hasRefresh: true, detail: '演示账号' },
    { provider: 'local-ollama', id: 'demo-ollama', type: 'local', hasAccess: true, hasRefresh: false, detail: '本机运行时' }
  ],
  agents: [],
  checkedAt: now
};

export const notificationsHub = {
  channels: [
    { id: 'feishu', enabled: false, configured: false, endpointHint: '飞书群机器人 Webhook', secretConfigured: false, events: ['task.approval', 'task.completed'] },
    { id: 'wecom', enabled: false, configured: false, endpointHint: '企业微信群机器人 Webhook', secretConfigured: false, events: ['task.approval'] },
    { id: 'wechat', enabled: false, configured: false, endpointHint: 'Server酱 / PushPlus', secretConfigured: false, events: ['task.approval'] },
    { id: 'qq', enabled: false, configured: false, endpointHint: 'OneBot HTTP 推送', secretConfigured: false, events: ['task.approval'] },
    { id: 'webhook', enabled: false, configured: false, endpointHint: '任意 HTTPS 回调', secretConfigured: false, events: ['task.created', 'task.approval', 'task.completed'] }
  ],
  remote: { publicBaseUrl: '', loginUrl: '', hasToken: false },
  recent: []
};

export const gatewayObservability: GatewayObservabilityView = {
  generatedAt: now,
  summary: { requests: 0, errors: 0, avgLatencyMs: 0, cacheHitPercentAvg: 0, totalCostMinor: 0, maskedTotal: 0 },
  requests: []
};

export const crewOverview: CrewOverviewView = { generatedAt: now, plans: [] };

export const pipelineRuns = { runs: [] };
export const agentRooms = { rooms: [] };
export const platformGatewayStatus = {
  state: 'running', port: 8317, providersFile: '演示配置 · 3 个供应商', scriptPath: 'demo', reason: ''
};

export const projects = {
  projects: [
    { projectId: 'p-exp', directory: 'D:/Projects/lab-export', revision: 7, status: 'active', specCount: 2, planCount: 3, updatedAt: at(12) },
    { projectId: 'p-course', directory: 'D:/Projects/course-warehouse', revision: 12, status: 'active', specCount: 3, planCount: 5, updatedAt: at(8) },
    { projectId: 'p-thesis', directory: 'D:/Projects/thesis-survey', revision: 4, status: 'paused', specCount: 1, planCount: 2, updatedAt: at(600) }
  ]
};

export function taskStatusOf(id: string): TaskStatus | null {
  return tasks.find((task) => task.taskId === id)?.status ?? null;
}

/** Generic read-only execution graph for tasks without a hand-written one. */
export function executionGraphFor(taskId: string): ExecutionGraphView | null {
  const detail = taskDetails[taskId];
  if (!detail) return null;
  const steps = detail.plan?.steps ?? [];
  const nodes: ExecutionNodeView[] = [];
  nodes.push({
    nodeId: 'goal', kind: 'goal', label: '目标', detail: detail.goal, state: 'done',
    stepId: null, assignmentId: null, attempt: null, runtime: null, providerId: null,
    modelId: null, tokens: null, costMinor: null, lastEventType: 'task_created',
    lastEventAt: detail.createdAt, error: null, evidence: ['task'], unknown: []
  });
  nodes.push({
    nodeId: 'orch', kind: 'orchestrator', label: '单一 Engine', detail: '状态 / 预算 / 授权的唯一写入者',
    state: 'done', stepId: null, assignmentId: null, attempt: null, runtime: null,
    providerId: null, modelId: null, tokens: null, costMinor: null,
    lastEventType: null, lastEventAt: null, error: null, evidence: ['task'], unknown: []
  });
  for (const step of steps) {
    const assignment = [...detail.assignments].reverse().find((item) => item.stepId === step.stepId);
    const review = assignment ? detail.reviews.find((item) => item.assignmentId === assignment.assignmentId) : undefined;
    const state: ExecutionNodeView['state'] = review?.verdict === 'pass'
      ? 'done'
      : assignment?.effectStatus === 'executing'
        ? 'running'
        : detail.status === 'blocked' && !assignment
          ? 'blocked'
          : 'pending';
    nodes.push({
      nodeId: step.stepId, kind: step.workerId === 'claude-code' ? 'review' : 'agent',
      label: `${step.workerId} · ${step.description.slice(0, 12)}`, detail: step.description, state,
      stepId: step.stepId, assignmentId: assignment?.assignmentId ?? null,
      attempt: assignment?.stepAttempt ?? null, runtime: step.workerId,
      providerId: null, modelId: null, tokens: null, costMinor: null,
      lastEventType: null, lastEventAt: assignment?.endedAt ?? assignment?.startedAt ?? null,
      error: null, evidence: ['task'], unknown: ['usage']
    });
  }
  nodes.push({
    nodeId: 'out', kind: 'delivery', label: '交付物', detail: '按验收证据交付', state: detail.status === 'completed' ? 'done' : 'pending',
    stepId: null, assignmentId: null, attempt: null, runtime: null, providerId: null,
    modelId: null, tokens: null, costMinor: null, lastEventType: null,
    lastEventAt: null, error: null, evidence: ['derived'], unknown: []
  });
  const chain = ['goal', 'orch', ...steps.map((step) => step.stepId), 'out'];
  return {
    taskId, generatedAt: now, title: detail.title, goal: detail.goal, status: detail.status,
    nodes,
    edges: chain.slice(1).map((to, index) => ({
      edgeId: `e${index + 1}`, from: chain[index], to, kind: 'dispatch',
      state: nodes.find((node) => node.nodeId === to)?.state ?? 'pending',
      label: '流转', evidence: 'task'
    })),
    events: detail.events.slice(-8).map((event) => ({
      eventId: `ev-${event.sequence}`, at: event.occurredAt, type: event.type,
      label: event.type, nodeId: null, state: 'done', source: 'task'
    })),
    coverage: {
      modelRequests: 'partial', toolCalls: 'persisted', runtimeBinding: 'persisted', usage: 'partial',
      notes: ['演示数据：用量为预置样例，不代表真实计费。']
    },
    crew: null
  };
}