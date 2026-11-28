// Read-only demo API for the public Qoder Sites build.
// Replaces fetch/EventSource with in-memory fixtures so the real task board can be
// explored without a local Host, model account or network access.
import {
  agentRooms, autoloop, crewOverview, deepseekBalance, executionGraphFor, executionGraphs,
  gatewayObservability, luluStatus, magpieInventory, magpieReads, magpieStatus, modelBinding,
  notificationsHub, pipelineRuns, platformCatalog, platformGatewayStatus, portfolio,
  projectPricing, projectStatus, projects, session, taskDetails, tasks
} from './fixtures.ts';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' }
  });
}

function notIncluded(): Response {
  return json({ error: 'demo_not_included', reason: '演示版未包含该数据（只读样例）' }, 404);
}

function route(pathname: string): Response | null {
  if (pathname === '/api/session') return json(session);
  if (pathname === '/api/tasks') return json({ tasks });
  if (pathname === '/api/portfolio/digest') return json(portfolio);
  if (pathname === '/api/autoloop/state') return json(autoloop);
  if (pathname === '/api/project/status') return json(projectStatus);
  if (pathname === '/api/project/pricing') return json(projectPricing);
  if (pathname === '/api/magpie/status') return json(magpieStatus);
  if (pathname === '/api/magpie/operations') return json({ operations: [] });
  if (pathname === '/api/magpie/local-quotas') return json({ cards: [] });
  if (pathname === '/api/magpie/checkins') return json({ items: [] });
  if (pathname === '/api/magpie/inventory') return json(magpieInventory);
  if (pathname === '/api/model-binding') return json(modelBinding);
  if (pathname === '/api/lulu/status') return json(luluStatus);
  if (pathname === '/api/deepseek/balance') return json(deepseekBalance);
  if (pathname === '/api/projects') return json(projects);
  if (pathname === '/api/platform/catalog') return json(platformCatalog);
  if (pathname === '/api/platform/groups') return json({ groups: [] });
  if (pathname === '/api/platform/profiles') return json({ profiles: [] });
  if (pathname === '/api/platform/gateway/status') return json(platformGatewayStatus);
  if (pathname === '/api/notifications') return json(notificationsHub);
  if (pathname === '/api/gateway/observability') return json(gatewayObservability);
  if (pathname === '/api/crew/overview') return json(crewOverview);
  if (pathname === '/api/pipeline/runs') return json(pipelineRuns);
  if (pathname === '/api/rooms') return json(agentRooms);

  const read = /^\/api\/magpie\/read\/([A-Za-z0-9_-]+)$/.exec(pathname);
  if (read) {
    const view = magpieReads[read[1]];
    return view ? json(view) : notIncluded();
  }

  const graph = /^\/api\/tasks\/([^/]+)\/execution-graph$/.exec(pathname);
  if (graph) {
    const taskId = decodeURIComponent(graph[1]);
    const view = executionGraphs[taskId] ?? executionGraphFor(taskId);
    return view ? json(view) : notIncluded();
  }

  const detail = /^\/api\/tasks\/([^/]+)$/.exec(pathname);
  if (detail) {
    const view = taskDetails[decodeURIComponent(detail[1])];
    return view ? json(view) : notIncluded();
  }

  return null;
}

class DemoEventSource {
  readonly url: string;
  readyState = 0;
  onerror: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onopen: ((event: Event) => void) | null = null;
  private readonly listeners = new Map<string, Set<(event: MessageEvent) => void>>();

  constructor(url: string | URL) {
    this.url = String(url);
    window.setTimeout(() => {
      this.readyState = 1;
      this.emit('ready', new MessageEvent('ready', { data: JSON.stringify({ seq: 1 }) }));
    }, 40);
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  close(): void {
    this.readyState = 2;
  }

  private emit(type: string, event: MessageEvent): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

function installBanner(): void {
  if (document.getElementById('daming-demo-banner')) return;
  const banner = document.createElement('aside');
  banner.id = 'daming-demo-banner';
  banner.setAttribute('role', 'note');
  banner.style.cssText = [
    'position:fixed', 'left:50%', 'bottom:16px', 'transform:translateX(-50%)', 'z-index:130',
    'max-width:min(560px,calc(100vw - 32px))', 'padding:9px 13px',
    'border-radius:12px', 'background:rgba(17,19,28,0.92)', 'color:#f4f5fb',
    'border:1px solid rgba(255,255,255,0.16)', 'box-shadow:0 10px 30px rgba(0,0,0,0.28)',
    'font:12px/1.55 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif',
    'backdrop-filter:blur(8px)', 'display:flex', 'gap:10px', 'align-items:flex-start'
  ].join(';');
  const text = document.createElement('div');
  text.innerHTML = '<strong style="color:#c7d2fe">演示版 · 只读</strong>　'
    + '预置数据；点开收件箱或项目里的任务可查看预算、验收与审计记录。';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '关闭演示提示');
  close.style.cssText = 'background:none;border:0;color:#9aa3c7;font-size:16px;line-height:1;cursor:pointer;padding:0 0 0 4px';
  close.addEventListener('click', () => banner.remove());
  banner.append(text, close);
  document.body.append(banner);
}

export function installDemoApi(): void {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    let pathname: string;
    try {
      pathname = new URL(raw, window.location.origin).pathname;
    } catch {
      return realFetch(input, init);
    }
    if (!pathname.startsWith('/api/')) return realFetch(input, init);

    const method = (init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    if (method !== 'GET') {
      return json({ error: 'readonly_demo', reason: '演示版为只读会话，不能执行写操作' }, 403);
    }
    return route(pathname) ?? notIncluded();
  };

  window.EventSource = DemoEventSource as unknown as typeof EventSource;
  installBanner();
}