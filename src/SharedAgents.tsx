import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { CriteriaEditor, criteriaError, toDraft, toInput, type Criterion, type CriterionDraft } from './CriteriaEditor';
import { Icon } from './Icon';

type SharedAgent = {
  key: string;
  title: string;
  prompt: string;
  criteria: Criterion[];
  is_ready: boolean;
};

/** Super admin: the shared prompt and rubric that every company inherits. */
export function SharedAgentsPage() {
  const [agents, setAgents] = useState<SharedAgent[] | null>(null);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    apiFetch<SharedAgent[]>('/evaluation/agents', { signal: controller.signal })
      .then(setAgents)
      .catch(cause => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Ajanlar yüklenemedi.');
      });
    return () => controller.abort();
  }, [reloadKey]);

  if (error) return <div className="panel">
    <p className="message" role="alert">{error}</p>
    <button type="button" className="secondary" onClick={() => setReloadKey(count => count + 1)}>Yeniden dene</button>
  </div>;
  if (!agents) return <p className="empty">Ajanlar yükleniyor…</p>;

  const open = agents.find(agent => agent.key === openKey);
  if (open) return <SharedAgentForm key={open.key} agent={open} onBack={() => setOpenKey(null)}
    onSaved={saved => setAgents(agents.map(agent => agent.key === saved.key ? saved : agent))} />;

  return <section className="panel reveal">
    <div className="panel-top"><h2>Ajanlar</h2></div>
    <p className="hint">Buradaki prompt ve kriterler ortaktır. Şirketler bunları devralır ve kendi farklarını ekler.</p>
    <div className="agent-list">{agents.map(agent => <button type="button" className="agent-row" key={agent.key}
      onClick={() => setOpenKey(agent.key)}>
      <span>
        <strong>{agent.title}</strong>
        <small>{`${agent.criteria.length} kriter · ${agent.is_ready ? 'Hazır' : 'Hazır değil'}`}</small>
      </span>
      <Icon name="down" />
    </button>)}</div>
  </section>;
}

function SharedAgentForm({ agent, onBack, onSaved }: {
  agent: SharedAgent;
  onBack: () => void;
  onSaved: (agent: SharedAgent) => void;
}) {
  const [prompt, setPrompt] = useState(agent.prompt);
  const [drafts, setDrafts] = useState<CriterionDraft[]>(() => agent.criteria.map(toDraft));
  const [ready, setReady] = useState(agent.is_ready);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function save() {
    const problem = !prompt.trim() ? 'Prompt boş olamaz.'
      : criteriaError(drafts) || (ready && !drafts.length ? 'En az bir kriter gerekli.' : '');
    setNotice('');
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      const saved = await apiFetch<SharedAgent>(`/evaluation/agents/${agent.key}`, {
        method: 'PUT',
        body: JSON.stringify({ prompt: prompt.trim(), criteria: drafts.map(toInput), is_ready: ready }),
      });
      setPrompt(saved.prompt);
      setDrafts(saved.criteria.map(toDraft));
      setReady(saved.is_ready);
      onSaved(saved);
      setNotice('Ajan kaydedildi. Sonraki değerlendirmeler bu ayarları kullanır.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Kayıt başarısız.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="panel reveal">
    <div className="panel-top">
      <h2>{agent.title}</h2>
      <button type="button" className="secondary" onClick={onBack}><Icon name="arrowLeft" />Ajanlar</button>
    </div>
    <p className="hint">Bu değişiklik ajanı kullanan bütün şirketleri etkiler. Şirketin kendi değiştirdiği alanlar korunur.</p>

    <label className="prompt-field">Prompt
      <textarea rows={16} maxLength={20000} value={prompt} onChange={event => setPrompt(event.target.value)} />
    </label>
    <p className="hint">Kriter listesi, kanıt kuralları ve çıktı biçimi prompt’a otomatik eklenir; buraya yazma.</p>

    <h3 className="section-label">Kriterler</h3>
    <CriteriaEditor drafts={drafts} onChange={setDrafts} />

    <label className="check-label ready-field">
      <input type="checkbox" checked={ready} onChange={event => setReady(event.target.checked)} />
      Şirketler kullanabilir
    </label>

    {error ? <p className="message" role="alert">{error}</p> : null}
    {notice ? <p className="hint" role="status">{notice}</p> : null}
    <button type="button" className="primary" onClick={() => void save()} disabled={saving}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
  </section>;
}
