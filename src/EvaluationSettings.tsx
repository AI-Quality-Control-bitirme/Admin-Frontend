import { useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import { Icon } from './Icon';

type CatalogItem = { key: string; title: string };
type Catalog = { agents: CatalogItem[]; tools: CatalogItem[] };
type ToolSetting = { tool: string; endpoint: string };
type AgentSetting = { agent: string; rules: string[]; tools: ToolSetting[] };

function normalize(agent: AgentSetting): AgentSetting {
  return {
    agent: agent.agent,
    rules: agent.rules ?? [],
    tools: agent.tools ?? [],
  };
}

function AgentPicker({ agents, usedKeys, adding, error, onAdd, onClose }: {
  agents: CatalogItem[];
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
      if (usedKeys.has(agent.key)) return <div className="agent-row" key={agent.key}>
        <span>
          <strong>{agent.title}</strong>
          <small>Kullanılıyor</small>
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
  const [reloadKey, setReloadKey] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    Promise.all([
      apiFetch<Catalog>('/evaluation/catalog', { signal: controller.signal }),
      apiFetch<{ agents: AgentSetting[] }>('/companies/me/evaluation', { signal: controller.signal }),
    ]).then(([nextCatalog, evaluation]) => {
      setCatalog(nextCatalog);
      setSaved(evaluation.agents.map(normalize));
      setStatus('ready');
    }).catch(cause => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return;
      setError(cause instanceof Error ? cause.message : 'Ayarlar yüklenemedi.');
      setStatus('error');
    });
    return () => controller.abort();
  }, [reloadKey]);

  function openAgent(key: string) {
    const current = saved.find(item => item.agent === key);
    setRules(current?.rules.length ? [...current.rules] : ['']);
    setToolsOn(Object.fromEntries(catalog.tools.map(tool => [
      tool.key,
      Boolean(current?.tools.some(item => item.tool === tool.key)),
    ])));
    setEndpoints(Object.fromEntries(catalog.tools.map(tool => [
      tool.key,
      current?.tools.find(item => item.tool === tool.key)?.endpoint ?? '',
    ])));
    setNotice('');
    setError('');
    setPickerOpen(false);
    setOpenKey(key);
  }

  async function store(agents: AgentSetting[]) {
    const stored = await apiFetch<{ agents: AgentSetting[] }>('/companies/me/evaluation', {
      method: 'PUT',
      body: JSON.stringify({ agents }),
    });
    const next = stored.agents.map(normalize);
    setSaved(next);
    return next;
  }

  async function save() {
    if (!openKey) return;
    setSaving(true);
    setNotice('');
    setError('');
    const current: AgentSetting = {
      agent: openKey,
      rules: rules.map(rule => rule.trim()).filter(Boolean),
      tools: catalog.tools.filter(tool => toolsOn[tool.key]).map(tool => ({
        tool: tool.key,
        endpoint: endpoints[tool.key]?.trim() ?? '',
      })),
    };
    const agents = [...saved.filter(item => item.agent !== openKey), current];
    try {
      const next = await store(agents);
      setRules(next.find(item => item.agent === openKey)?.rules ?? []);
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
      await store([...saved, { agent: key, rules: [], tools: [] }]);
      setPickerOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Ajan eklenemedi.');
    } finally {
      setAdding(false);
    }
  }

  if (status === 'loading') return <p className="empty">Ajan kataloğu yükleniyor…</p>;
  if (status === 'error' && !openKey) return <div className="panel">
    <p className="message" role="alert">{error}</p>
    <button type="button" className="secondary" onClick={() => setReloadKey(count => count + 1)}>Yeniden dene</button>
  </div>;
  if (!catalog.agents.length) return <p className="empty">Hazır ajan yok.</p>;

  const open = catalog.agents.find(agent => agent.key === openKey);
  if (open) return <section className="panel reveal">
    <div className="panel-top">
      <h2>{open.title}</h2>
      <button type="button" className="secondary" onClick={() => { setOpenKey(null); setNotice(''); setError(''); }}>
        <Icon name="arrowLeft" />Ajanlar
      </button>
    </div>
    <p className="hint">Bu ayarlar yalnızca senin şirketin için geçerlidir.</p>

    <h3 className="section-label">Ek kurallar</h3>
    <div className="rule-list">{rules.map((rule, index) => <div className="rule-row" key={index}>
      <input aria-label={`Kural ${index + 1}`} value={rule} maxLength={500}
        onChange={event => setRules(current => current.map((item, i) => i === index ? event.target.value : item))} />
      <button type="button" className="secondary" aria-label={`Kural ${index + 1} sil`}
        onClick={() => setRules(current => current.filter((_, i) => i !== index))}>Sil</button>
    </div>)}</div>
    <button type="button" className="secondary" onClick={() => setRules(current => [...current, ''])}>Kural ekle</button>

    <h3 className="section-label">Toollar</h3>
    <div className="choice-list">{catalog.tools.map(tool => <div className="choice" key={tool.key}>
      <label>
        <input type="checkbox" checked={Boolean(toolsOn[tool.key])} onChange={() => setToolsOn(current => ({ ...current, [tool.key]: !current[tool.key] }))} />
        {tool.title}
      </label>
      {toolsOn[tool.key] ? <label>Endpoint
        <input type="url" required placeholder="https://otel.example/v1/..." value={endpoints[tool.key] ?? ''}
          onChange={event => setEndpoints(current => ({ ...current, [tool.key]: event.target.value }))} />
      </label> : null}
    </div>)}</div>

    {error ? <p className="message" role="alert">{error}</p> : null}
    {notice ? <p className="hint" role="status">{notice}</p> : null}
    <button type="button" className="primary" onClick={save} disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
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
    <p className="hint">Bir ajana tıklayınca o şirketin kuralları ve tool adresleri açılır.</p>
    {used.length ? <div className="agent-list">{used.map(agent => {
      const setting = saved.find(item => item.agent === agent.key);
      return <button type="button" className="agent-row" key={agent.key} onClick={() => openAgent(agent.key)}>
        <span>
          <strong>{agent.title}</strong>
          <small>{`${setting?.rules.length ?? 0} kural · ${setting?.tools.length ?? 0} tool`}</small>
        </span>
        <Icon name="down" />
      </button>;
    })}</div> : <p className="empty">Henüz kullanılan ajan yok.</p>}
    {pickerOpen ? <AgentPicker agents={catalog.agents} usedKeys={usedKeys} adding={adding} error={error}
      onAdd={key => { void addAgent(key); }} onClose={() => { setPickerOpen(false); setError(''); }} /> : null}
  </section>;
}
