import { useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import { CriteriaEditor, criteriaError, toDraft, toInput, type CompanyCriterion, type Criterion, type CriterionDraft, type CriterionInput } from './CriteriaEditor';
import { ErrorBox } from './ErrorBox';
import { Icon } from './Icon';

type CatalogItem = { key: string; title: string };
type CatalogAgent = CatalogItem & { is_ready: boolean };
type Catalog = { agents: CatalogAgent[]; tools: CatalogItem[] };
type ToolSetting = { tool: string; endpoint: string };
type AgentSetting = {
  agent: string;
  rules: string[];
  tools: ToolSetting[];
  call_types: string[];
  criteria: CompanyCriterion[];
  removed_criteria: Criterion[];
};
/** Left-out fields keep their stored values. */
type AgentWrite = Pick<AgentSetting, 'agent' | 'rules' | 'tools'> & {
  call_types?: string[];
  criteria?: CriterionInput[];
  removed_criteria?: string[];
};

const callTypes = [
  { key: 'enquiry', title: 'Bilgi alma' },
  { key: 'booking', title: 'Rezervasyon' },
  { key: 'date_change', title: 'Tarih değişikliği' },
  { key: 'cancellation', title: 'İptal' },
  { key: 'complaint', title: 'Şikâyet' },
];

const addressExamples: Record<string, string> = {
  get_product: 'https://acente.example/v1/products/{product_id}',
  get_availability: 'https://acente.example/v1/products/{product_id}/availability',
  get_hotel: 'https://acente.example/v1/hotels/{hotel_id}',
  get_procedure: 'https://acente.example/v1/procedures/{call_type}',
};
/** One path part in braces: the place of the product ID, the hotel ID or the call type. */
const addressPattern = /^https?:\/\/[^/{}?#@\s]+(\/[^/{}?#\s]+)*\/\{[a-z_]+\}(\/[^/{}?#\s]+)*$/;

const unchanged = ({ agent, rules, tools }: AgentSetting): AgentWrite => ({ agent, rules, tools });

function AgentDelete({ agent, removing, error, onConfirm, onClose }: {
  agent: CatalogAgent;
  removing: boolean;
  error: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby="agent-delete-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-top">
      <h2 id="agent-delete-title">{agent.title} silinsin mi?</h2>
      <button type="button" className="icon-button" aria-label="Kapat" onClick={onClose}><Icon name="close" /></button>
    </div>
    <p className="hint">Bu ajan şirketten çıkarılır. Kriter, kural ve tool ayarları silinir.</p>
    {error ? <p className="message" role="alert">{error}</p> : null}
    <div className="form-actions">
      <button type="button" className="secondary" onClick={onClose} disabled={removing}>Vazgeç</button>
      <button type="button" className="primary" onClick={onConfirm} disabled={removing}>
        {removing ? 'Siliniyor…' : 'Sil'}
      </button>
    </div>
  </dialog>;
}

function AgentPicker({ agents, usedKeys, adding, error, onAdd, onClose }: {
  agents: CatalogAgent[];
  usedKeys: ReadonlySet<string>;
  adding: boolean;
  error: string;
  onAdd: (key: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  return <dialog ref={dialog} aria-labelledby="agent-picker-title" onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className="dialog-top">
      <h2 id="agent-picker-title">Hazır ajanlar</h2>
      <button type="button" className="icon-button" aria-label="Kapat" onClick={onClose}><Icon name="close" /></button>
    </div>
    <p className="hint">Eklemek istediğin ajana tıkla.</p>
    {agents.length ? <div className="agent-list">{agents.map(agent => {
      if (usedKeys.has(agent.key) || !agent.is_ready) return <div className="agent-row" key={agent.key}>
        <span>
          <strong>{agent.title}</strong>
          <small>{usedKeys.has(agent.key) ? 'Kullanılıyor' : 'Henüz hazır değil'}</small>
        </span>
      </div>;
      return <button type="button" className="agent-row agent-pick" key={agent.key} disabled={adding}
        aria-label={`${agent.title} ekle`} onClick={() => onAdd(agent.key)}>
        <span>
          <strong>{agent.title}</strong>
          <small>Ekle</small>
        </span>
        <Icon name="plus" />
      </button>;
    })}</div> : <p className="empty">Hazır ajan yok.</p>}
    {error ? <p className="message" role="alert">{error}</p> : null}
  </dialog>;
}

export function EvaluationSettings() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [catalog, setCatalog] = useState<Catalog>({ agents: [], tools: [] });
  const [saved, setSaved] = useState<AgentSetting[]>([]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [rules, setRules] = useState<string[]>([]);
  const [toolsOn, setToolsOn] = useState<Record<string, boolean>>({});
  const [endpoints, setEndpoints] = useState<Record<string, string>>({});
  const [criteria, setCriteria] = useState<CriterionDraft[]>([]);
  const [shared, setShared] = useState<Criterion[]>([]);
  const [selectedCallTypes, setSelectedCallTypes] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CatalogAgent | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    Promise.all([
      apiFetch<Catalog>('/evaluation/catalog', { signal: controller.signal }),
      apiFetch<{ agents: AgentSetting[] }>('/companies/me/evaluation', { signal: controller.signal }),
    ]).then(([nextCatalog, evaluation]) => {
      setCatalog(nextCatalog);
      setSaved(evaluation.agents);
      setStatus('ready');
    }).catch(cause => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Ayarlar yüklenemedi.');
      setStatus('error');
    });
    return () => controller.abort();
  }, [reloadKey]);

  function showRubric(current: AgentSetting | undefined) {
    const items = current?.criteria ?? [];
    setCriteria(items.map(toDraft));
    setShared([...items.flatMap(item => item.shared ? [item.shared] : []), ...current?.removed_criteria ?? []]);
    setSelectedCallTypes(current?.call_types ?? []);
  }

  function openAgent(key: string) {
    const current = saved.find(item => item.agent === key);
    showRubric(current);
    setRules(current?.rules.length ? [...current.rules] : ['']);
    setToolsOn(Object.fromEntries(catalog.tools.map(tool => [
      tool.key,
      Boolean(current?.tools.some(item => item.tool === tool.key)),
    ])));
    setEndpoints(Object.fromEntries(catalog.tools.map(tool => [
      tool.key,
      // A tool has one address in the company, so another agent's address is the starting value.
      [...current?.tools ?? [], ...saved.flatMap(item => item.tools)].find(item => item.tool === tool.key)?.endpoint ?? '',
    ])));
    setNotice('');
    setError('');
    setPickerOpen(false);
    setPendingDelete(null);
    setOpenKey(key);
  }

  async function store(agents: AgentWrite[]) {
    const stored = await apiFetch<{ agents: AgentSetting[] }>('/companies/me/evaluation', {
      method: 'PUT',
      body: JSON.stringify({ agents }),
    });
    setSaved(stored.agents);
    return stored.agents;
  }

  const open = catalog.agents.find(agent => agent.key === openKey);
  // Shared criteria that are not in the form: the company does not use them.
  const removed = shared.filter(item => !criteria.some(draft => draft.criterion_id === item.criterion_id));

  async function save() {
    if (!openKey) return;
    const tools = catalog.tools.filter(tool => toolsOn[tool.key]).map(tool => ({
      tool: tool.key,
      endpoint: endpoints[tool.key]?.trim() ?? '',
    }));
    const badTool = tools.find(tool => !addressPattern.test(tool.endpoint));
    const problem = criteriaError(criteria)
      || (open?.is_ready && !criteria.length ? 'En az bir kriter gerekli.' : !selectedCallTypes.length ? 'En az bir çağrı türü seç.' : '')
      || (badTool ? `${catalog.tools.find(tool => tool.key === badTool.tool)?.title}: API adresini örnekteki gibi yaz, örneğin ${addressExamples[badTool.tool] ?? ''}` : '');
    setNotice('');
    setError(problem);
    if (problem) return;
    setSaving(true);
    const current: AgentWrite = {
      agent: openKey,
      rules: rules.map(rule => rule.trim()).filter(Boolean),
      tools,
      call_types: callTypes.map(item => item.key).filter(key => selectedCallTypes.includes(key)),
      criteria: criteria.map(toInput),
      removed_criteria: removed.map(item => item.criterion_id),
    };
    const others = saved.filter(item => item.agent !== openKey).map(unchanged).map(item => ({
      ...item,
      tools: item.tools.map(tool => tools.find(changed => changed.tool === tool.tool) ?? tool),
    }));
    const agents = [...others, current];
    try {
      const next = await store(agents);
      const stored = next.find(item => item.agent === openKey);
      setRules(stored?.rules ?? []);
      showRubric(stored);
      setNotice('Ajan ayarları kaydedildi.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kayıt başarısız.');
    } finally {
      setSaving(false);
    }
  }

  async function addAgent(key: string) {
    setAdding(true);
    setNotice('');
    setError('');
    try {
      await store([...saved.map(unchanged), { agent: key, rules: [], tools: [] }]);
      setPickerOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ajan eklenemedi.');
    } finally {
      setAdding(false);
    }
  }

  async function removeAgent(key: string) {
    setRemoving(true);
    setNotice('');
    setError('');
    try {
      await store(saved.filter(item => item.agent !== key).map(unchanged));
      setPendingDelete(null);
      if (openKey === key) setOpenKey(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ajan silinemedi.');
    } finally {
      setRemoving(false);
    }
  }

  if (status === 'loading') return <p className="empty">Ajan kataloğu yükleniyor…</p>;
  if (status === 'error' && !openKey) return <div className="panel">
    <ErrorBox title="Ayarlar alınamadı" message={error} onRetry={() => setReloadKey(count => count + 1)} />
  </div>;
  if (!catalog.agents.length) return <p className="empty">Hazır ajan yok.</p>;

  if (open) return <section className="panel reveal">
    <div className="panel-top">
      <h2>{open.title}</h2>
      <div className="panel-actions">
        <button type="button" className="secondary" onClick={() => { setPendingDelete(open); setNotice(''); setError(''); }}>
          Sil
        </button>
        <button type="button" className="secondary" onClick={() => { setOpenKey(null); setNotice(''); setError(''); }}>
          <Icon name="arrowLeft" />Ajanlar
        </button>
      </div>
    </div>
    <p className="hint">Bu ayarlar yalnızca senin şirketin için geçerlidir.</p>
    {open.is_ready ? null : <p className="hint">Bu ajan henüz hazır değil ve değerlendirmede çalışmaz. Ayarların saklanır.</p>}

    <h3 className="section-label">Kriterler</h3>
    <CriteriaEditor company drafts={criteria} onChange={setCriteria} />
    {removed.length ? <div className="removed-criteria">
      <p className="hint">Şirketinin kullanmadığı ortak kriterler</p>
      {removed.map(item => <button type="button" className="secondary compact-button" key={item.criterion_id}
        aria-label={`${item.name} kriterini geri al`}
        onClick={() => setCriteria(current => [...current, toDraft({ ...item, shared: item })])}>
        <Icon name="plus" />{item.name}
      </button>)}
    </div> : null}

    <h3 className="section-label">Çağrı türleri</h3>
    <p className="hint">Ajan yalnızca seçtiğin türdeki çağrıları değerlendirir.</p>
    <div className="call-types">{callTypes.map(type => <label className="check-label" key={type.key}>
      <input type="checkbox" checked={selectedCallTypes.includes(type.key)}
        onChange={() => setSelectedCallTypes(current => current.includes(type.key)
          ? current.filter(key => key !== type.key) : [...current, type.key])} />
      {type.title}
    </label>)}</div>

    <h3 className="section-label">Ek kurallar</h3>
    <div className="rule-list">{rules.map((rule, index) => <div className="rule-row" key={index}>
      <input aria-label={`Kural ${index + 1}`} value={rule} maxLength={500}
        onChange={event => setRules(current => current.map((item, i) => i === index ? event.target.value : item))} />
      <button type="button" className="secondary" aria-label={`Kural ${index + 1} sil`}
        onClick={() => setRules(current => current.filter((_, i) => i !== index))}>Sil</button>
    </div>)}</div>
    <button type="button" className="secondary" onClick={() => setRules(current => [...current, ''])}>Kural ekle</button>

    <h3 className="section-label">Toollar</h3>
    <p className="hint">Ajan yalnızca seçtiğin toolların verisini görür. Ürün ve fiyat ajanı tool seçilmeden puan veremez.</p>
    <p className="hint">API adresinde ürün kodunun ya da çağrı türünün yerini süslü parantezle göster. Bir toolun adresi bütün ajanlarda aynıdır.</p>
    <div className="choice-list">{catalog.tools.map(tool => <div className="choice" key={tool.key}>
      <label>
        <input type="checkbox" checked={Boolean(toolsOn[tool.key])} onChange={() => setToolsOn(current => ({ ...current, [tool.key]: !current[tool.key] }))} />
        {tool.title}
      </label>
      {toolsOn[tool.key] ? <label>API adresi
        <input type="url" required placeholder={addressExamples[tool.key]} value={endpoints[tool.key] ?? ''}
          onChange={event => setEndpoints(current => ({ ...current, [tool.key]: event.target.value }))} />
      </label> : null}
    </div>)}</div>

    {error ? <p className="message" role="alert">{error}</p> : null}
    {notice ? <p className="hint" role="status">{notice}</p> : null}
    <button type="button" className="primary" onClick={save} disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
    {pendingDelete ? <AgentDelete agent={pendingDelete} removing={removing} error={error}
      onConfirm={() => { void removeAgent(pendingDelete.key); }}
      onClose={() => { if (!removing) { setPendingDelete(null); setError(''); } }} /> : null}
  </section>;

  const usedKeys = new Set(saved.map(item => item.agent));
  const used = catalog.agents.filter(agent => usedKeys.has(agent.key));
  return <section className="panel reveal">
    <div className="panel-top">
      <h2>Kullanılan ajanlar</h2>
      <button type="button" className="primary" onClick={() => { setError(''); setNotice(''); setPickerOpen(true); }}>
        <Icon name="plus" />Ajan ekle
      </button>
    </div>
    <p className="hint">Bir ajana tıklayınca şirketinin kriterleri, kuralları ve tool ayarları açılır.</p>
    {used.length ? <div className="agent-list">{used.map(agent => {
      const setting = saved.find(item => item.agent === agent.key);
      return <div className="agent-used" key={agent.key}>
        <button type="button" className="agent-row" onClick={() => openAgent(agent.key)}>
          <span>
            <strong>{agent.title}</strong>
            <small>{`${setting?.criteria.length ?? 0} kriter · ${setting?.rules.length ?? 0} kural · ${setting?.tools.length ?? 0} tool${agent.is_ready ? '' : ' · Henüz hazır değil'}`}</small>
          </span>
          <Icon name="down" />
        </button>
        <button type="button" className="secondary compact-button" aria-label={`${agent.title} ajanını sil`}
          disabled={removing} onClick={() => { setError(''); setNotice(''); setPendingDelete(agent); }}>
          Sil
        </button>
      </div>;
    })}</div> : <p className="empty">Henüz kullanılan ajan yok.</p>}
    {pickerOpen ? <AgentPicker agents={catalog.agents} usedKeys={usedKeys} adding={adding} error={error}
      onAdd={key => { void addAgent(key); }} onClose={() => { setPickerOpen(false); setError(''); }} /> : null}
    {pendingDelete ? <AgentDelete agent={pendingDelete} removing={removing} error={error}
      onConfirm={() => { void removeAgent(pendingDelete.key); }}
      onClose={() => { if (!removing) { setPendingDelete(null); setError(''); } }} /> : null}
  </section>;
}
