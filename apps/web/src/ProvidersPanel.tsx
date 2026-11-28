import { useMemo, useState } from 'react';
import type { AvailableModelView, AvailableModelsView, PlatformCatalogView, SessionView } from '@daming/contracts';
import { notifyRefresh, useAdaptiveResource } from './live-refresh.ts';
import { providerLogo } from './provider-logos.ts';

interface ProviderGroup {
  readonly providerId: string;
  readonly displayName: string;
  readonly models: readonly AvailableModelView[];
  readonly kinds: readonly string[];
  readonly dispatchable: number;
  readonly accountCount: number;
  readonly accountLabels: readonly string[];
  readonly extraModels: readonly string[];
  readonly platformModels: readonly string[];
}
interface InventoryProvider { id: string; name: string; models: string[]; accountCount: number; accountLabels: string[]; kind: string }
interface InventoryAccount { provider: string; id: string; accountId?: string; type?: string; expiresAt?: number; hasAccess: boolean; hasRefresh: boolean; detail?: string }
interface Inventory { providers: InventoryProvider[]; accounts: InventoryAccount[]; agents: unknown[]; checkedAt: string }
interface QuotaWindow { name: string; used: number; remainingPercent: number; resetsAt?: string; display?: string }
interface QuotaCard { provider: string; name: string; plan: string; user: string; checkedAt: string; windows: QuotaWindow[] }
interface CheckinItem { readonly provider: string; readonly account: string; readonly day: string; readonly at: string; readonly outcome: string; readonly credit?: number; readonly streak?: number; readonly message?: string }

const CHECKIN_LABEL: Record<string, string> = {
  claimed: '已领取', already: '已签到', ineligible: '不适用', inactive: '无权益', failed: '失败', skipped: '已跳过'
};

const KIND_LABEL: Record<string, string> = {
  subscription: '订阅账号', api_key: 'API Key', local: '本地运行时', native: '原生', magpie: '网关',
};

export function ProvidersPanel({ session }: { session: SessionView }) {
  const [catalog, setCatalog] = useState<AvailableModelsView | null>(null);
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [platform, setPlatform] = useState<PlatformCatalogView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [addMsg, setAddMsg] = useState('');
  const [form, setForm] = useState({ id: '', api: 'openai-completions', baseUrl: '', models: '', apiKeyEnv: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [quotas, setQuotas] = useState<QuotaCard[] | null>(null);
  const [checkins, setCheckins] = useState<CheckinItem[] | null>(null);

  const openDetail = async (providerId: string) => {
    const next = openId === providerId ? null : providerId;
    setOpenId(next);
    if (next && quotas === null) {
      try {
        const response = await fetch('/api/magpie/local-quotas', { credentials: 'same-origin' });
        if (response.ok) {
          const data = await response.json().catch(() => ({})) as { cards?: QuotaCard[] };
          setQuotas(data.cards ?? []);
        }
      } catch { /* quota windows are optional */ }
    }
  };

  const load = async () => {
    setBusy(true); setError('');
    try {
      const [response, inventoryResponse, platformResponse, checkinResponse] = await Promise.all([
        fetch('/api/model-binding', { credentials: 'same-origin' }),
        fetch('/api/magpie/inventory', { credentials: 'same-origin' }),
        fetch('/api/platform/catalog', { credentials: 'same-origin' }),
        fetch('/api/magpie/checkins', { credentials: 'same-origin' })
      ]);
      const data = await response.json().catch(() => ({})) as { catalog?: AvailableModelsView };
      if (!response.ok) throw new Error('provider_catalog_unavailable');
      setCatalog(data.catalog ?? null);
      if (inventoryResponse.ok) setInventory(await inventoryResponse.json() as Inventory);
      if (platformResponse.ok) setPlatform(await platformResponse.json() as PlatformCatalogView);
      if (checkinResponse.ok) setCheckins(((await checkinResponse.json()) as { items?: CheckinItem[] }).items ?? []);
      setLoaded(true);
    } catch { setError('暂时读不到供应商目录，请检查网关。'); }
    finally { setBusy(false); }
  };

  // Live: the Host publishes `providers` after a provider/gateway write is persisted;
  // polling stays as the fallback when SSE is disconnected.
  useAdaptiveResource({
    enabled: !!session,
    identity: 'providers:' + (session.identity?.tenantId ?? 'local'),
    scope: 'providers',
    scopes: ['platform'],
    intervalMs: 60000,
    fetcher: async (signal) => {
      const [response, inventoryResponse, platformResponse, checkinResponse] = await Promise.all([
        fetch('/api/model-binding', { signal, credentials: 'same-origin' }),
        fetch('/api/magpie/inventory', { signal, credentials: 'same-origin' }),
        fetch('/api/platform/catalog', { signal, credentials: 'same-origin' }),
        fetch('/api/magpie/checkins', { signal, credentials: 'same-origin' })
      ]);
      if (!response.ok) throw new Error('provider_catalog_unavailable');
      const data = await response.json().catch(() => ({})) as { catalog?: AvailableModelsView };
      const next: { catalog: AvailableModelsView | null; inventory: Inventory | null; platform: PlatformCatalogView | null; checkins: CheckinItem[] | null } = {
        catalog: data.catalog ?? null, inventory: null, platform: null, checkins: null
      };
      if (inventoryResponse.ok) next.inventory = await inventoryResponse.json() as Inventory;
      if (platformResponse.ok) next.platform = await platformResponse.json() as PlatformCatalogView;
      if (checkinResponse.ok) next.checkins = ((await checkinResponse.json()) as { items?: CheckinItem[] }).items ?? [];
      return next;
    },
    onData: (value) => {
      setCatalog(value.catalog);
      if (value.inventory) setInventory(value.inventory);
      if (value.platform) setPlatform(value.platform);
      if (value.checkins) setCheckins(value.checkins);
      setLoaded(true);
      setError('');
      setBusy(false);
    },
    onError: () => { setError('暂时读不到供应商目录，请检查网关。'); setBusy(false); }
  });

  const addProvider = async () => {
    setAddMsg('');
    try {
      const response = await fetch('/api/platform/providers', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json', 'x-daming-csrf': session.csrfToken },
        body: JSON.stringify({
          id: form.id.trim(), api: form.api, baseUrl: form.baseUrl.trim(),
          models: form.models.split(/[,，\s]+/).map((item) => item.trim()).filter(Boolean),
          ...(form.apiKeyEnv.trim() ? { apiKeyEnv: form.apiKeyEnv.trim() } : {})
        })
      });
      const data = await response.json().catch(() => ({})) as { reason?: string };
      if (!response.ok) throw new Error(String(data.reason ?? 'provider_add_failed'));
      setAddMsg('已添加供应商 ' + form.id.trim());
      setForm({ id: '', api: 'openai-completions', baseUrl: '', models: '', apiKeyEnv: '' });
      setShowAdd(false);
      notifyRefresh('providers');
    } catch (cause) { setAddMsg(cause instanceof Error ? cause.message : '添加失败'); }
  };

  const providers = useMemo<ProviderGroup[]>(() => {
    const map = new Map<string, AvailableModelView[]>();
    for (const model of catalog?.models ?? []) {
      const list = map.get(model.providerId) ?? [];
      list.push(model);
      map.set(model.providerId, list);
    }
    const inventoryMap = new Map((inventory?.providers ?? []).map((provider) => [provider.id, provider]));
    const platformMap = new Map((platform?.providers ?? []).map((provider) => [provider.id, provider]));
    const ids = new Set([...map.keys(), ...inventoryMap.keys(), ...platformMap.keys()]);
    const known = (knownModels: readonly string[], model: string) =>
      knownModels.some((item) => item.toLowerCase().endsWith('/' + model.toLowerCase()) || item.toLowerCase() === model.toLowerCase());
    return [...ids].map((providerId) => {
      const models = map.get(providerId) ?? [];
      const magpie = inventoryMap.get(providerId);
      const configured = platformMap.get(providerId);
      const knownModels = models.map((model) => model.modelId);
      const platformModels = (configured?.models ?? []).filter((model) => !known(knownModels, model));
      const extraModels = (magpie?.models ?? []).filter((model) =>
        !known(knownModels, model) && !platformModels.some((item) => item.toLowerCase() === model.toLowerCase()));
      return {
        providerId, models,
        displayName: magpie?.name ?? providerId,
        kinds: models.length ? [...new Set(models.map((model) => model.sourceKind))] : configured ? ['api_key'] : [],
        dispatchable: models.filter((model) => model.dispatchable).length + platformModels.length,
        accountCount: magpie?.accountCount ?? 0,
        accountLabels: [...new Set(magpie?.accountLabels ?? [])],
        extraModels, platformModels
      };
    })
      // Hide providers that are only "registered" but unusable: no models and no
      // accounts means nothing can ever be dispatched from them.
      .filter((group) => group.models.length + group.extraModels.length + group.platformModels.length > 0 || group.accountCount > 0)
      .sort((a, b) => (b.models.length + b.extraModels.length + b.platformModels.length) - (a.models.length + a.extraModels.length + a.platformModels.length));
  }, [catalog, inventory, platform]);

  const totalModels = providers.reduce((sum, provider) => sum + provider.models.length + provider.extraModels.length + provider.platformModels.length, 0);
  const totalDispatch = providers.reduce((sum, provider) => sum + provider.dispatchable, 0);
  const failoverAccounts = providers.filter((provider) => provider.accountCount > 0);
  const recentCheckins = useMemo(
    () => [...(checkins ?? [])].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, 6),
    [checkins]
  );
  const canWrite = session.role === 'readwrite';

  return (
    <section className="page-stack providers-page" aria-label="供应商">
      <header className="page-head">
        <div>
          <p className="eyebrow">SUPPLIERS / REAL ACCOUNTS</p>
          <h2>供应商</h2>
          <p className="hint">供应商提供模型：Codex 账号、WorkBuddy 账号、API Key 或本地运行时。Agent 只是 Harness，模型永远来自这里。</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {canWrite && <button type="button" className="ghost-btn" onClick={() => { setAddMsg(''); setShowAdd((open) => !open); }}>＋ 添加供应商</button>}
          <button type="button" className="ghost-btn" onClick={() => void load()} disabled={busy}>{busy ? '检查中…' : '刷新供应商'}</button>
        </div>
      </header>

      {error && <div className="error-banner" role="alert">{error}</div>}

      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))' }}>
        <div className="kpi"><span className="label">供应商</span><div className="value">{providers.length}</div></div>
        <div className="kpi"><span className="label">模型</span><div className="value">{totalModels}</div></div>
        <div className="kpi accent"><span className="label">可派工</span><div className="value">{totalDispatch}</div></div>
      </div>

      {showAdd && (
        <div className="status-card" style={{ padding: 16 }}>
          <div className="card-title"><h3>添加供应商（配置即插，不写代码）</h3><span className="hint">密钥只填环境变量名，不存明文</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 8 }}>
            <label>ID<input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="如 deepseek / zcode" /></label>
            <label>协议
              <select value={form.api} onChange={(e) => setForm({ ...form, api: e.target.value })}>
                <option value="openai-completions">openai-completions</option>
                <option value="openai-responses">openai-responses</option>
                <option value="anthropic-messages">anthropic-messages</option>
              </select>
            </label>
            <label>Base URL<input value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://api.xxx.com" /></label>
            <label>模型（逗号分隔）<input value={form.models} onChange={(e) => setForm({ ...form, models: e.target.value })} placeholder="model-a, model-b" /></label>
            <label>Key 环境变量名（可选）<input value={form.apiKeyEnv} onChange={(e) => setForm({ ...form, apiKeyEnv: e.target.value })} placeholder="DEEPSEEK_API_KEY" /></label>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button type="button" className="primary-btn" onClick={() => void addProvider()} disabled={!form.id.trim() || !form.baseUrl.trim() || !form.models.trim()}>保存供应商</button>
            <button type="button" className="link-btn" onClick={() => setShowAdd(false)}>取消</button>
            {addMsg && <span className="hint">{addMsg}</span>}
          </div>
        </div>
      )}

      {!loaded && !providers.length && !error && (
        <p className="hint" role="status">正在读取供应商、模型与账号…</p>
      )}

      {loaded && !providers.length && (
        <div className="empty-card">
          <div className="empty-art" aria-hidden="true"><span className="empty-orb" /><span className="empty-ring" /></div>
          <h3>还没有接入供应商</h3>
          <p>{canWrite
            ? '点右上「＋ 添加供应商」，或在平台状态里连接 Daming 网关后，账号会自动出现在这里。'
            : '当前为只读演示。实际版可点右上「＋ 添加供应商」，或在平台状态里连接 Daming 网关。'}</p>
        </div>
      )}

      <div className="provider-grid pv-list" role="list">
        {providers.map((provider) => {
          const modelCount = provider.models.length + provider.extraModels.length + provider.platformModels.length;
          const kinds = provider.kinds.map((kind) => KIND_LABEL[kind] ?? kind).join(' · ') || 'api-key';
          const logo = providerLogo(provider.providerId, provider.displayName, ...provider.accountLabels);
          return (
            <div className={'pv-item' + (openId === provider.providerId ? ' open' : '')} key={provider.providerId}>
              <article
                className="pv-row"
                role="button"
                tabIndex={0}
                aria-expanded={openId === provider.providerId}
                onClick={() => void openDetail(provider.providerId)}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void openDetail(provider.providerId); } }}
              >
                <span className={'pv-mark' + (logo ? ' has-logo' : '')} aria-hidden="true">
                  {logo ? <img src={logo} alt="" width={18} height={18} loading="lazy" /> : provider.providerId.slice(0, 1)}
                </span>
                <div className="pv-main">
                  <div className="pv-name"><strong title={provider.providerId}>{provider.displayName}</strong><span className="pv-kind">{kinds}</span></div>
                  <div className="pv-sub">
                    <span>{modelCount} 个模型</span>
                    <span className="pv-dot" aria-hidden="true" />
                    <span>{provider.accountCount} 个账号</span>
                    {provider.accountLabels.length > 0 && (
                      <>
                        <span className="pv-dot" aria-hidden="true" />
                        <span>{provider.accountLabels.slice(0, 2).join(' · ')}{provider.accountLabels.length > 2 ? ` +${provider.accountLabels.length - 2}` : ''}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="pv-models">
                  {provider.models.slice(0, 4).map((model) => (
                    <span className={model.dispatchable ? 'chip chip-ok' : 'chip'} key={model.modelId}>
                      {model.modelId}{model.quota.remainingPercent !== undefined ? ` · ${model.quota.remainingPercent}%` : ''}
                    </span>
                  ))}
                  {provider.models.length === 0 && provider.extraModels.slice(0, 4).map((model) => (
                    <span className="chip chip-ok" key={model}>{provider.providerId}/{model}</span>
                  ))}
                  {provider.platformModels.slice(0, 4).map((model) => (
                    <span className="chip chip-ok" key={model}>{provider.providerId}/{model}</span>
                  ))}
                  {modelCount > 4 && <span className="chip chip-more">+{modelCount - 4}</span>}
                </div>
                <div className="pv-state">
                  <span className={provider.dispatchable ? 'pv-pill ok' : 'pv-pill idle'}>
                    {provider.dispatchable ? `可派工 ${provider.dispatchable}` : '仅登记'}
                  </span>
                  <span className="pv-chev" aria-hidden="true">{openId === provider.providerId ? '⌄' : '›'}</span>
                </div>
              </article>
              {openId === provider.providerId && (
                <div className="pv-detail">
                  {(() => {
                    const accounts = (inventory?.accounts ?? []).filter((account) => account.provider === provider.providerId);
                    const providerQuotas = (quotas ?? []).filter((card) => card.provider === provider.providerId);
                    return (
                      <>
                        <div className="pv-detail-col">
                          <h4>账号（{accounts.length}）</h4>
                          {accounts.length === 0 && <p className="hint">该供应商暂无账号。</p>}
                          {accounts.map((account) => (
                            <div className="pv-account" key={account.id}>
                              <strong>{account.detail ?? account.accountId ?? account.id}</strong>
                              <span className="pv-dot" aria-hidden="true" />
                              <span>{account.type ?? 'oauth'}</span>
                              <span className="pv-dot" aria-hidden="true" />
                              <span className={(account.hasAccess || account.type === 'oauth') ? 'chip chip-ok' : 'chip'}>{account.type === 'oauth' ? '订阅账号' : (account.hasAccess ? '可用' : '无凭证')}</span>
                            </div>
                          ))}
                        </div>
                        <div className="pv-detail-col">
                          <h4>额度窗口</h4>
                          {providerQuotas.length === 0 && <p className="hint">暂无额度数据（本地运行时或 API Key 供应商通常无窗口）。</p>}
                          {providerQuotas.map((card) => (
                            <div className="pv-quota" key={card.user + card.name}>
                              <div className="pv-quota-head"><strong>{card.user}</strong><span className="pv-kind">{card.name} · {card.plan}</span></div>
                              {card.windows.map((window) => (
                                <div className="pv-quota-window" key={window.name}>
                                  <span>{window.display ?? window.name}</span>
                                  <span className={window.remainingPercent < 20 ? 'pv-pill warn' : 'pv-pill ok'}>剩余 {Math.round(window.remainingPercent)}%</span>
                                  {window.resetsAt && <span className="hint">{window.resetsAt} 重置</span>}
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="status-card" style={{ padding: 16 }}>
        <div className="card-title"><h3>账号自动化</h3><span className="hint">任务用哪个 Agent 由主 Agent 决定；这里只保证账号层不断供</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
          <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <strong>额度用完自动换下一个账号</strong>
              <span className={failoverAccounts.length ? 'dm-okpill' : 'dm-idlepill'} style={{ marginLeft: 'auto' }}>{failoverAccounts.length ? '已启用' : '待接入账号'}</span>
            </div>
            <p className="hint">同一供应商有多个账号时，按额度优先（快重置的先）自动切到下一个可用账号；全部账号都没额度才会报错。</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {failoverAccounts.length
                ? failoverAccounts.map((provider) => <span className="chip" key={provider.providerId}>{provider.providerId} · {provider.accountCount} 个账号</span>)
                : <span className="hint">还没有可切换的账号</span>}
            </div>
          </div>
          <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: '12px 14px', background: 'var(--surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <strong>每日自动签到</strong>
              <span className={recentCheckins.length ? 'dm-okpill' : 'dm-idlepill'} style={{ marginLeft: 'auto' }}>{checkins === null ? '不可用' : recentCheckins.length ? '运行中' : '暂无记录'}</span>
            </div>
            <p className="hint">已登录账号每天由网关自动签到领取额度；遇到验证码会在结果里标出，第二天再试。</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {checkins === null
                ? <span className="hint">当前网关版本未提供签到记录。</span>
                : recentCheckins.length
                  ? recentCheckins.map((item) => (
                    <span className="chip" key={item.provider + item.account + item.day} title={item.message ?? ''}>
                      {item.provider} · {CHECKIN_LABEL[item.outcome] ?? item.outcome}
                      {item.credit !== undefined ? ' +' + item.credit : ''}{item.streak !== undefined ? ' · 连续' + item.streak + ' 天' : ''}
                    </span>
                  ))
                  : <span className="hint">今天还没有签到记录</span>}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
