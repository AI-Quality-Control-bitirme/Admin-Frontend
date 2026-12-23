import { apiFetch } from './api';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Recording, type Playback } from './Recording';
import { Icon } from './Icon';
import {
  fetchCallStatus,
  rerunEvaluation,
  saveTranscriptEdits,
  statusPollMs,
  type SpeakerRole,
  type TranscriptSegment,
} from './calls';
import {
  agentTitles,
  loadDraftScorecard,
  saveDraftScorecard,
  toolsForCriterion,
  type CriterionEvaluation,
  type DraftScorecard,
  type ToolCallLog,
} from './evaluation';

const speakerLabels: Record<SpeakerRole, string> = {
  representative: 'Temsilci',
  customer: 'Müşteri',
};

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function cloneScorecard(data: DraftScorecard): DraftScorecard {
  return {
    ...data,
    agents: data.agents.map(agent => ({
      ...agent,
      criteria: agent.criteria.map(row => ({ ...row })),
    })),
    transcript: {
      ...data.transcript,
      segments: data.transcript.segments.map(segment => ({ ...segment })),
    },
    tool_calls: data.tool_calls.map(item => ({
      ...item,
      args: { ...item.args },
      data: item.data ? { ...item.data } : item.data,
    })),
    transcript_corrections: data.transcript_corrections.map(item => ({ ...item })),
  };
}

/** SoW: 100 × Σ(weight × score / 5) / Σ(assessed weights), the same as the backend. */
function overallFrom(data: DraftScorecard): number | null {
  let points = 0;
  let weights = 0;
  for (const { score, weight = 1 } of data.agents.flatMap(agent => agent.criteria)) {
    if (score === null) continue;
    points += weight * score;
    weights += weight;
  }
  return weights ? Math.round((100 * points) / (weights * 5)) : null;
}

function CriterionTools({ tools }: { tools: ToolCallLog[] }) {
  if (!tools.length) return null;
  return <div className="criterion-tools">
    <p className="muted tool-log-label">Kullanılan tool</p>
    <ul>{tools.map((item, index) => (
      <li key={item.audit_id ?? `${item.tool}-${index}`}>
        <strong>{item.tool}</strong>
        <span className="muted">{JSON.stringify(item.args)}</span>
        {typeof item.data?.hotel_name === 'string' ? <span>hotel_name: {item.data.hotel_name}</span> : null}
        {item.error ? <span>{item.error}</span> : null}
      </li>
    ))}</ul>
  </div>;
}

function EvidenceLinks({ ids, segments, onSelect }: {
  ids: string[]; segments: TranscriptSegment[]; onSelect: (id: string) => void;
}) {
  if (!ids.length) return null;
  return <ul className="evidence-links">{ids.map(id => {
    const segment = segments.find(item => item.segment_id === id);
    const label = segment
      ? `${formatTime(segment.start_ms)} · ${segment.text}`
      : id;
    return <li key={id}>
      <button type="button" className="link-button" onClick={() => onSelect(id)}>{label}</button>
    </li>;
  })}</ul>;
}

function FullText(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const fit = () => {
      el.style.height = 'auto';
      el.style.height = (el.scrollHeight + el.offsetHeight - el.clientHeight) + 'px';
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (width !== el.clientWidth) { width = el.clientWidth; fit(); }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [props.value]);
  return <textarea {...props} ref={ref} rows={1} />;
}

export function DraftScorecardPage({ callId, backHref, canEdit = false, canPublish = false }: {
  callId?: string; backHref: string; canEdit?: boolean; canPublish?: boolean;
}) {
  const [saved, setSaved] = useState<DraftScorecard | null>(null);
  const [draft, setDraft] = useState<DraftScorecard | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'save' | 'publish' | 'rerun' | null>(null);
  const [published, setPublished] = useState(false);
  async function publish() {
    if (!callId || !draft?.version || !window.confirm('Kaydedilen kart temsilci ve takım raporuna açılacak. Yayınlansın mı?')) return;
    setBusy('publish');
    setError('');
    try {
      await apiFetch('/calls/' + encodeURIComponent(callId) + '/evaluation/publish?version=' + encodeURIComponent(draft.version), { method: 'POST' });
      setPublished(true);
      setNotice('Skor kartı yayınlandı.');
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Yayınlanamadı.');
    } finally { setBusy(null); }
  }
  const player = useRef<Playback>(null);
  const [ready, setReady] = useState(false);
  const rows = useRef(new Map<string, HTMLLIElement>());
  function listen(id: string, fromEvidence: boolean) {
    const part = draft?.transcript.segments.find(s => s.segment_id === id);
    if (!part) return;
    setHighlighted(id);
    if (fromEvidence) rows.current.get(id)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    player.current?.playAt(part.start_ms);
  }
  const editable = Boolean(canEdit && callId);

  useEffect(() => {
    const controller = new AbortController();
    setHighlighted(null);
    setSaved(null);
    setDraft(null);
    setError('');
    setNotice('');
    void loadDraftScorecard(callId, controller.signal)
      .then(data => {
        setPublished(Boolean(data.published));
        setSaved(data);
        setDraft(cloneScorecard(data));
      })
      .catch(caught => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Skor kartı yüklenemedi.');
        }
      });
    return () => controller.abort();
  }, [callId]);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);

  function updateCriterion(agentName: string, criterionId: string, patch: Partial<CriterionEvaluation>) {
    setDraft(current => current && ({
      ...current,
      agents: current.agents.map(agent => agent.agent !== agentName ? agent : {
        ...agent,
        criteria: agent.criteria.map(row => row.criterion_id === criterionId ? { ...row, ...patch } : row),
      }),
      overall_score: null,
    }));
    setNotice('');
  }

  function updateSegment(segmentId: string, patch: { speaker?: SpeakerRole; text?: string }) {
    setDraft(current => current && ({
      ...current,
      transcript: {
        ...current.transcript,
        segments: current.transcript.segments.map(segment =>
          segment.segment_id === segmentId ? { ...segment, ...patch } : segment),
      },
    }));
    setNotice('');
  }

  async function persist(): Promise<DraftScorecard> {
    if (!callId || !draft) throw new Error('Çağrı kimliği gerekli.');
    await saveTranscriptEdits(
      callId,
      draft.transcript.transcriptionId,
      draft.transcript.segments.map(segment => ({
        segment_id: segment.segment_id,
        speaker: segment.speaker,
        text: segment.text,
      })),
    );
    return saveDraftScorecard(callId, { ...draft, overall_score: overallFrom(draft) });
  }

  async function save() {
    if (!editable || !dirty || busy) return;
    setBusy('save');
    setError('');
    try {
      const next = await persist();
      setSaved(next);
      setDraft(cloneScorecard(next));
      setNotice('Skor kartı kaydedildi.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Kayıt tamamlanamadı.');
    } finally {
      setBusy(null);
    }
  }

  async function rerun() {
    if (!editable || !callId || !draft || busy) return;
    setBusy('rerun');
    setError('');
    setNotice('Transkript kaydedildi, değerlendirme yeniden çalışıyor…');
    try {
      await saveTranscriptEdits(
        callId,
        draft.transcript.transcriptionId,
        draft.transcript.segments.map(segment => ({
          segment_id: segment.segment_id,
          speaker: segment.speaker,
          text: segment.text,
        })),
      );
      await rerunEvaluation(callId);
      for (let attempt = 0; attempt < 40; attempt += 1) {
        await new Promise(resolve => window.setTimeout(resolve, statusPollMs));
        const status = await fetchCallStatus(callId);
        if (status.stage === 'evaluation_complete') {
          if (status.errorMessage) throw new Error(status.errorMessage);
          const next = await loadDraftScorecard(callId);
          setSaved(next);
          setDraft(cloneScorecard(next));
          setNotice('Yeni değerlendirme raporu hazır.');
          return;
        }
        if (status.stage === 'failed') throw new Error(status.errorMessage || 'Değerlendirme tamamlanamadı.');
      }
      throw new Error('Değerlendirme zaman aşımına uğradı.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Yeniden değerlendirme başarısız.');
    } finally {
      setBusy(null);
    }
  }

  const ivr = new Set(draft?.ivr_segment_ids);
  const corrections = new Map((draft?.transcript_corrections ?? []).map(item => [item.segment_id, item]));
  const onlyIvr = Boolean(draft?.transcript.segments.length && draft.transcript.segments.every(s => ivr.has(s.segment_id)));
  const liveScore = draft ? (dirty ? overallFrom(draft) : draft.overall_score) : null;

  return <>
    <div className="heading reveal">
      <h1>Skor kartı</h1>
      <p>{editable
        ? 'Puanları doğrudan düzenleyin veya transkripti düzeltip raporu yeniden alın.'
        : 'Yapay zekanın ürettiği puanlar salt okunurdur.'}</p>
    </div>

    {error ? <section className="panel reveal">
      <div className="state-box state-error" role="alert"><p>{error}</p></div>
    </section> : null}

    {!draft ? <section className="panel reveal" aria-busy="true">
      <p className="muted">Skor kartı yükleniyor…</p>
    </section> : <>
      <section className="score-hero panel reveal">
        <a className="secondary compact-button" href={backHref}><Icon name="arrowLeft" />Geri</a>
        <div className="score-hero-main">
          <div className={`score-orb score-orb-lg ${liveScore === null ? 'score-orb-empty' : liveScore >= 85 ? 'score-orb-high' : liveScore >= 60 ? 'score-orb-mid' : 'score-orb-low'}`}>
            <strong>{liveScore ?? '—'}</strong>
            <span>genel puan</span>
          </div>
          <div>
            <p className="muted">Çağrı türü</p>
            <h2>{onlyIvr ? 'Telesekreter' : draft.call_type || 'enquiry'}</h2>
            <p className="muted">{draft.review_required ? 'İnceleme gerekli' : 'İnceleme gerekmiyor'}</p>
          </div>
        </div>
        {editable ? <div className="score-hero-actions">
          {canPublish && <button type="button" className="secondary" disabled={!draft.version || published || dirty || Boolean(busy)}
            onClick={() => void publish()}>{published ? 'Yayınlandı' : 'Onayla ve yayınla'}</button>}
          <button type="button" className="secondary" disabled={!dirty || Boolean(busy)} onClick={() => {
            if (saved) setDraft(cloneScorecard(saved));
            setNotice('');
          }}>Vazgeç</button>
          <button type="button" className="secondary" disabled={Boolean(busy)} onClick={() => void rerun()}>
            {busy === 'rerun' ? 'Değerlendiriliyor…' : 'Yeniden değerlendir'}
          </button>
          <button type="button" className="primary" disabled={!dirty || Boolean(busy)} onClick={() => void save()}>
            {busy === 'save' ? 'Kaydediliyor…' : 'Kaydet'}
          </button>
        </div> : <span className="draft-badge" role="status">AI taslağı — onaylanmadı</span>}
      </section>
      {callId && <Recording key={callId} ref={player} callId={callId} onReady={setReady} />}
      {notice ? <p className="score-notice" role="status">{notice}</p> : null}

      <div className="score-review">
        <section className="panel reveal" aria-label="Kriter puanları">
          {onlyIvr && <p>Yalnızca otomatik anons var. Puan hesaplanmadı.</p>}
          {draft.customer_errors.length ? <section className="agent-scorecard" aria-labelledby="customer-errors">
            <h3 id="customer-errors">Müşteri kaynaklı durumlar</h3>
            <p className="muted agent-meta">Bunlar müşterinin hatalarıdır; temsilcinin puanını düşürmez.</p>
            <div className="criterion-stack">{draft.customer_errors.map((item, index) => (
              <article className="criterion-card" key={index}>
                <p>{item.description}</p>
                <EvidenceLinks ids={item.evidence_segment_ids} segments={draft.transcript.segments} onSelect={id => listen(id, true)} />
              </article>
            ))}</div>
          </section> : null}
          <section className="agent-scorecard" aria-labelledby="tool-log-title">
            <h3 id="tool-log-title">Tool kayıtları</h3>
            <p className="muted agent-meta">Değerlendirme sırasında AIP’nin çağırdığı OTA tool’ları.</p>
            {draft.tool_calls.length ? <ol className="tool-log">{draft.tool_calls.map((item, index) => (
              <li key={item.audit_id ?? `${item.tool}-${index}`} className={item.ok ? 'tool-ok' : 'tool-fail'}>
                <div className="tool-log-top">
                  <strong>{item.tool}</strong>
                  <span className="muted">{item.caller}</span>
                  <span className="score-pill" data-null={item.ok ? 'false' : 'true'}>{item.ok ? 'Başarılı' : 'Hata'}</span>
                  <span className="muted">{Math.round(item.duration_ms)} ms</span>
                </div>
                <p className="muted tool-log-label">İstek</p>
                <pre>{JSON.stringify(item.args, null, 2)}</pre>
                {item.data ? <>
                  {typeof item.data.hotel_name === 'string'
                    ? <p className="tool-log-hotel">hotel_name: {item.data.hotel_name}</p>
                    : null}
                  <p className="muted tool-log-label">Yanıt</p>
                  <pre>{JSON.stringify(item.data, null, 2)}</pre>
                </> : null}
                {item.error ? <p>{item.error}</p> : null}
              </li>
            ))}</ol> : <p className="muted">Bu değerlendirmede kayıtlı tool çağrısı yok.</p>}
          </section>
          {draft.agents.map(agent => (
            <section className="agent-scorecard" key={agent.agent} aria-labelledby={`agent-${agent.agent}`}>
              <h3 id={`agent-${agent.agent}`}>{agentTitles[agent.agent] ?? agent.agent}</h3>
              <p className="muted agent-meta" title={agent.rubric_version}>{`Rubric ${agent.rubric_version.slice(0, 12)}`}</p>
              <div className="criterion-stack">
                {agent.criteria.map(row => (
                  <article className="criterion-card" key={row.criterion_id}>
                    <div className="criterion-card-top">
                      <div>
                        <strong>{row.criterion_name ?? row.criterion_id}</strong>
                        <span className="muted criterion-id">{row.criterion_id}</span>
                        {row.customer_error_only && row.score === null
                          ? <span className="customer-badge" title="Bu kriter puana katılmadı.">Müşteri kaynaklı</span> : null}
                      </div>
                      {editable
                        ? <label className="score-edit">Puan
                          <select aria-label={`${row.criterion_name ?? row.criterion_id} puanı`}
                            value={row.score ?? ''}
                            onChange={event => updateCriterion(agent.agent, row.criterion_id, {
                              score: event.target.value === '' ? null : Number(event.target.value),
                            })}>
                            <option value="">—</option>
                            {[0, 1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}</option>)}
                          </select>
                        </label>
                        : <span className="score-pill" data-null={row.score === null ? 'true' : 'false'}>
                          {row.score !== null ? `${row.score} / 5` : row.customer_error_only ? 'Puana katılmadı' : 'Değerlendirilemedi'}
                        </span>}
                    </div>
                    {editable
                      ? <FullText aria-label={`${row.criterion_name ?? row.criterion_id} gerekçesi`}
                        value={row.reason} rows={3}
                        onChange={event => updateCriterion(agent.agent, row.criterion_id, { reason: event.target.value })} />
                      : <p>{row.reason}</p>}
                    <EvidenceLinks ids={row.evidence_segment_ids} segments={draft.transcript.segments} onSelect={id => listen(id, true)} />
                    <CriterionTools tools={toolsForCriterion(row, draft.tool_calls)} />
                  </article>
                ))}
              </div>
            </section>
          ))}
        </section>

        <section className="panel reveal score-transcript" aria-labelledby="evidence-transcript-title">
          <h2 id="evidence-transcript-title">Transkript</h2>
          <p className="muted">{editable ? 'Konuşmacıyı ve metni düzeltin. Kaydet skorları da saklar; yeniden değerlendir yeni rapor üretir.' : 'Kanıt bağlantısına tıkladığınızda ilgili bölüm vurgulanır.'}</p>
          <ol className="speaker-segments">
            {draft.transcript.segments.map((segment, index) => (
              <li key={segment.segment_id} ref={node => {
                  if (node) rows.current.set(segment.segment_id, node);
                  else rows.current.delete(segment.segment_id);
                }} data-segment-id={segment.segment_id}
                className={`${ivr.has(segment.segment_id) ? 'ivr' : segment.speaker}${highlighted === segment.segment_id ? ' segment-highlight' : ''}`}>
                <div className="speaker-meta">
                  <span className="muted">{formatTime(segment.start_ms)} – {formatTime(segment.end_ms)}</span>
                  {ivr.has(segment.segment_id)
                    ? <strong className="ivr-label">Telesekreter · Puan dışı</strong>
                    : editable
                    ? <select aria-label={`${index + 1}. bölümün konuşmacısı`} value={segment.speaker}
                      onChange={event => updateSegment(segment.segment_id, { speaker: event.target.value as SpeakerRole })}>
                      <option value="representative">{speakerLabels.representative}</option>
                      <option value="customer">{speakerLabels.customer}</option>
                    </select>
                    : <strong>{speakerLabels[segment.speaker]}</strong>}
                  {callId && <button type="button" className="listen-part" disabled={!ready}
                    aria-label={formatTime(segment.start_ms) + ' bölümünü dinle'}
                    onClick={() => listen(segment.segment_id, false)}>
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true"><path d="M2 1L11 6L2 11Z"/></svg>Dinle
                  </button>}
                </div>
                {corrections.get(segment.segment_id)
                  ? <p className="stt-fix">STT düzeltmesi: {corrections.get(segment.segment_id)?.original} → {segment.text}</p>
                  : null}
                {editable
                  ? <FullText aria-label={`${index + 1}. bölüm metni`} value={segment.text}
                    rows={Math.min(10, Math.max(3, Math.ceil(segment.text.length / 38)))}
                    onChange={event => updateSegment(segment.segment_id, { text: event.target.value })} />
                  : <p>{segment.text}</p>}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>}
  </>;
}
