import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from './api';
import { evaluationPhaseLabels, type EvaluationPhase } from './calls';
import { agentTitles, callTypeLabel } from './evaluation';
import { Icon } from './Icon';

const dates = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

type OpsListItem = {
  call_id: string;
  company_id: string;
  company_name: string;
  original_filename: string;
  product_id: string | null;
  representative_name: string | null;
  uploaded_at: string;
  evaluation_phase: EvaluationPhase;
  overall_score: number | null;
  call_type: string | null;
};

type ToolCall = {
  tool?: string;
  caller?: string;
  args?: Record<string, unknown>;
  ok?: boolean;
  data?: unknown;
  error?: string | null;
  duration_ms?: number;
};

type ConversationTurn = {
  role?: string;
  text?: string;
  name?: string;
  tool_calls?: { name?: string; args?: unknown }[];
  response?: unknown;
};

type AgentTrace = {
  agent: string;
  system_prompt?: string;
  user_prompt?: string;
  response?: string;
  provider?: string;
  model?: string;
  tool_calls?: ToolCall[];
  available_tools?: string[];
  conversation?: ConversationTurn[];
};

type OpsDetail = OpsListItem & {
  correlation_id: string;
  evaluation_error: string | null;
  agents: { agent: string; criteria?: { criterion_id: string; score: number | null }[] }[];
  tool_calls: ToolCall[];
  agent_traces: AgentTrace[];
  trace_recorded: boolean;
};

function formatDate(iso: string): string {
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? '—' : dates.format(parsed);
}

function agentLabel(key: string): string {
  if (key === 'precheck') return 'Ön kontrol';
  return agentTitles[key] ?? key;
}

function pretty(value: unknown): string {
  if (value == null) return '—';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function phaseLabel(phase: string): string {
  return evaluationPhaseLabels[phase as EvaluationPhase] ?? phase;
}

function Loading({ label }: { label: string }) {
  return <div className="state-box" role="status" aria-busy="true"><p className="muted">{label}</p></div>;
}

function ErrorBox({ title, message, onRetry, backHref }: {
  title: string; message: string; onRetry: () => void; backHref?: string;
}) {
  return (
    <div className="state-box state-error" role="alert">
      <h3>{title}</h3>
      <p>{message}</p>
      <div className="state-actions">
        <button type="button" className="primary" onClick={onRetry}><Icon name="refresh" />Tekrar dene</button>
        {backHref ? <a className="secondary" href={backHref}><Icon name="arrowLeft" />Listeye dön</a> : null}
      </div>
    </div>
  );
}

export function SuperAdminEvaluationList() {
  const [items, setItems] = useState<OpsListItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    apiFetch<OpsListItem[]>('/super-admin/evaluations', { signal: controller.signal })
      .then(list => {
        setItems(list);
        setStatus('ready');
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Yüklemeler alınamadı.');
        setStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  const needle = query.trim().toLocaleLowerCase('tr-TR');
  const filtered = useMemo(() => items.filter(item => {
    if (!needle) return true;
    return [item.company_name, item.original_filename, item.product_id, item.representative_name, item.call_id]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr-TR')
      .includes(needle);
  }), [items, needle]);

  return <>
    <div className="heading reveal">
      <h1>AIP işlemleri</h1>
      <p>Tüm şirketlerin yüklemelerini açın; hangi ajana hangi prompt gittiğini, hangi tool çağrıldığını ve dönen yanıtı görün.</p>
    </div>
    <section className="panel reveal">
      <div className="panel-top">
        <h2>Yüklemeler {status === 'ready' ? <span className="directory-count">({filtered.length})</span> : null}</h2>
      </div>
      <div className="filterbar">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Şirket, dosya, ürün veya çağrı ara" aria-label="AIP işlemi ara" />
      </div>
      {status === 'loading' ? <Loading label="Yüklemeler alınıyor…" /> : null}
      {status === 'error' ? <ErrorBox title="Liste alınamadı" message={error} onRetry={() => setReloadKey(value => value + 1)} /> : null}
      {status === 'ready' && filtered.length === 0 ? <p className="empty">Gösterilecek yükleme yok.</p> : null}
      {status === 'ready' && filtered.length > 0 ? (
        <div className="table-wrap" tabIndex={0} aria-label="Tüm şirket yüklemeleri">
          <table>
            <thead>
              <tr>
                <th scope="col">Şirket</th>
                <th scope="col">Dosya</th>
                <th scope="col">Ürün</th>
                <th scope="col">Durum</th>
                <th scope="col">Puan</th>
                <th scope="col">Yüklenme</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.call_id} className="clickable-row" onClick={() => {
                  location.hash = `/super-admin/evaluations/${encodeURIComponent(item.call_id)}`;
                }}>
                  <td>{item.company_name}</td>
                  <td>
                    <a className="company-link" href={`#/super-admin/evaluations/${encodeURIComponent(item.call_id)}`}
                      onClick={event => event.stopPropagation()}>
                      {item.original_filename}
                    </a>
                  </td>
                  <td>{item.product_id || '—'}</td>
                  <td>{phaseLabel(item.evaluation_phase)}</td>
                  <td>{item.overall_score ?? '—'}</td>
                  <td>{formatDate(item.uploaded_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  </>;
}

export function SuperAdminEvaluationDetail({ callId }: { callId: string }) {
  const [detail, setDetail] = useState<OpsDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState('precheck');

  const load = useCallback(() => setReloadKey(value => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    apiFetch<OpsDetail>(`/super-admin/evaluations/${encodeURIComponent(callId)}`, { signal: controller.signal })
      .then(body => {
        setDetail(body);
        setSelected(body.agent_traces[0]?.agent ?? 'precheck');
        setStatus('ready');
      })
      .catch(cause => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'İşlem detayı alınamadı.');
        setStatus('error');
      });
    return () => controller.abort();
  }, [callId, reloadKey]);

  if (status === 'loading') return <Loading label="İşlem detayı alınıyor…" />;
  if (status === 'error' || !detail) {
    return <ErrorBox title="Detay alınamadı" message={error} onRetry={load} backHref="#/super-admin/evaluations" />;
  }

  const traces = detail.agent_traces;
  const current = traces.find(item => item.agent === selected) ?? traces[0];

  return <>
    <div className="back-bar">
      <a className="secondary" href="#/super-admin/evaluations"><Icon name="arrowLeft" />AIP işlemleri</a>
    </div>
    <div className="heading reveal">
      <h1>{detail.original_filename}</h1>
      <p>{detail.company_name} · {detail.product_id || 'ürün yok'} · {phaseLabel(detail.evaluation_phase)}
        {detail.overall_score != null ? ` · ${detail.overall_score}` : ''}</p>
    </div>
    <section className="panel reveal">
      <dl className="ops-facts">
        <div><dt>Şirket</dt><dd>{detail.company_name}</dd></div>
        <div><dt>Çağrı tipi</dt><dd>{callTypeLabel(detail.call_type) || '—'}</dd></div>
        <div><dt>Temsilci</dt><dd>{detail.representative_name || '—'}</dd></div>
        <div><dt>Çağrı</dt><dd>{detail.call_id}</dd></div>
      </dl>
      {detail.evaluation_error ? <p className="message">{detail.evaluation_error}</p> : null}
    </section>

    {!detail.trace_recorded ? (
      <section className="panel reveal">
        <h2>Kayıtlı iz yok</h2>
        <p className="muted">Bu değerlendirme prompt kaydı tutulmadan yapıldı. Tool kayıtları ve puanlar aşağıda duruyor. Yeni bir değerlendirmeden sonra prompt ve yanıtlar burada görünür.</p>
        <ToolList tools={detail.tool_calls} empty="Bu çağrı için tool kaydı yok." />
      </section>
    ) : (
      <section className="panel reveal">
        <div className="agent-tabs" role="tablist" aria-label="Ajanlar">
          {traces.map(trace => (
            <button key={trace.agent} type="button" role="tab" aria-selected={trace.agent === current?.agent}
              className={'agent-tab' + (trace.agent === current?.agent ? ' is-selected' : '')}
              onClick={() => setSelected(trace.agent)}>
              <strong>{agentLabel(trace.agent)}</strong>
              <span>{trace.model || '—'}</span>
            </button>
          ))}
        </div>
        {current ? <AgentTraceView trace={current} /> : null}
      </section>
    )}
  </>;
}

function AgentTraceView({ trace }: { trace: AgentTrace }) {
  const tools = trace.tool_calls ?? [];
  const specialist = trace.agent !== 'precheck';
  return <div className="ops-trace">
    <p className="muted">{trace.provider || '—'} · {trace.model || '—'}</p>
    <TraceBlock title="Sistem promptu" text={trace.system_prompt} />
    <TraceBlock title="Kullanıcı promptu" text={trace.user_prompt} />
    <div>
      <h3>{specialist ? 'Bu ajanın kullandığı tool kayıtları' : 'Çağrılan toollar'}</h3>
      {specialist ? <p className="muted">Uzman ajan tool çağırmaz. Precheck’in aldığı şirket verisi promptun içinde ve aşağıdaki kayıtlarda durur.</p> : null}
      <ToolList tools={tools} empty={specialist ? 'Bu ajana bağlı tool kaydı yok.' : 'Bu ajan tool çağırmadı.'} />
    </div>
    {trace.conversation?.length ? (
      <div>
        <h3>Konuşma turları</h3>
        <ol className="ops-turns">
          {trace.conversation.map((turn, index) => (
            <li key={index}>
              <strong>{turn.role === 'tool' ? `Tool yanıtı · ${turn.name || 'tool'}` : 'Model'}</strong>
              {turn.text ? <pre>{turn.text}</pre> : null}
              {turn.tool_calls?.length ? <pre>{pretty(turn.tool_calls)}</pre> : null}
              {turn.response != null ? <pre>{pretty(turn.response)}</pre> : null}
            </li>
          ))}
        </ol>
      </div>
    ) : null}
    <TraceBlock title="Model yanıtı" text={trace.response} />
  </div>;
}

function TraceBlock({ title, text }: { title: string; text?: string }) {
  return <div>
    <h3>{title}</h3>
    <pre className="ops-pre">{text?.trim() ? text : 'Kayıt yok.'}</pre>
  </div>;
}

function ToolList({ tools, empty }: { tools: ToolCall[]; empty: string }) {
  if (!tools.length) return <p className="muted">{empty}</p>;
  return <ul className="tool-log">
    {tools.map((tool, index) => (
      <li key={`${tool.tool ?? 'tool'}-${index}`} className={tool.ok === false ? 'tool-fail' : undefined}>
        <div className="tool-log-top">
          <strong>{tool.tool || 'tool'}</strong>
          <span className="muted">{tool.caller || '—'}</span>
          <span>{tool.ok === false ? 'Başarısız' : 'Başarılı'}</span>
        </div>
        <p className="tool-log-label">İstek</p>
        <pre>{pretty(tool.args)}</pre>
        <p className="tool-log-label">Yanıt</p>
        <pre>{tool.error ? tool.error : pretty(tool.data)}</pre>
      </li>
    ))}
  </ul>;
}
