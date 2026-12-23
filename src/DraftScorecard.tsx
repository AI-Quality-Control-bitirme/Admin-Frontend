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
  callTypeLabel,
  criterionTitle,
  displayScore,
  hotelFromTools,
  loadDraftScorecard,
  productFromTools,
  saveDraftScorecard,
  scoreTone,
  toolsForCriterion,
  weightedScore,
  type CriterionEvaluation,
  type DraftScorecard,
  type ToolCallLog,
  type TranscriptCorrection,
} from './evaluation';

const speakerLabels: Record<SpeakerRole, string> = {
  representative: 'Temsilci',
  customer: 'Müşteri',
};

type DeskView = 'scores' | 'transcript' | 'info' | 'log';

const deskViews: { id: DeskView; label: string }[] = [
  { id: 'scores', label: 'Puanlar' },
  { id: 'transcript', label: 'Transkript' },
  { id: 'info', label: 'Bilgi' },
  { id: 'log', label: 'Kayıt' },
];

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
  return weightedScore(data.agents.flatMap(agent => agent.criteria));
}

function scoreLabel(row: CriterionEvaluation): string {
  if (row.score !== null) return `${row.score} / 5`;
  return row.customer_error_only ? 'Puana katılmadı' : 'Değerlendirilemedi';
}

function originalSegmentText(
  segment: TranscriptSegment,
  corrections: Map<string, TranscriptCorrection>,
): string {
  return segment.original_text ?? corrections.get(segment.segment_id)?.original ?? segment.text;
}

function CriterionTools({ tools }: { tools: ToolCallLog[] }) {
  if (!tools.length) return null;
  return <details className="criterion-tools">
    <summary>Kullanılan tool</summary>
    <ul>{tools.map((item, index) => (
      <li key={item.audit_id ?? `${item.tool}-${index}`}>
        <strong>{item.tool}</strong>
        <span className="muted">{JSON.stringify(item.args)}</span>
        {typeof item.data?.hotel_name === 'string' ? <span>hotel_name: {item.data.hotel_name}</span> : null}
        {item.error ? <span>{item.error}</span> : null}
      </li>
    ))}</ul>
  </details>;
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
      <button type="button" className="link-button evidence-chip" onClick={() => onSelect(id)}>{label}</button>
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
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [view, setView] = useState<DeskView>('scores');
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
    if (fromEvidence) setView('transcript');
    player.current?.playAt(part.start_ms);
  }
  const editable = Boolean(canEdit && callId);

  useEffect(() => {
    const controller = new AbortController();
    setHighlighted(null);
    setSelectedAgent(null);
    setView('scores');
    setSaved(null);
    setDraft(null);
    setError('');
    setNotice('');
    void loadDraftScorecard(callId, controller.signal)
      .then(data => {
        setPublished(Boolean(data.published));
        setSaved(data);
        setDraft(cloneScorecard(data));
        setSelectedAgent(data.agents[0]?.agent ?? null);
      })
      .catch(caught => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Skor kartı yüklenemedi.');
        }
      });
    return () => controller.abort();
  }, [callId]);

  useEffect(() => {
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    if (view !== 'transcript' || !highlighted) return;
    rows.current.get(highlighted)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [view, highlighted]);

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
          setSelectedAgent(next.agents[0]?.agent ?? null);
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
  const changedSegments = draft?.transcript.segments.filter(segment =>
    segment.text !== originalSegmentText(segment, corrections)) ?? [];
  const onlyIvr = Boolean(draft?.transcript.segments.length && draft.transcript.segments.every(s => ivr.has(s.segment_id)));
  const liveScore = draft ? (dirty ? overallFrom(draft) : draft.overall_score) : null;
  const activeAgent = draft?.agents.find(agent => agent.agent === selectedAgent) ?? draft?.agents[0];
  const productId = draft ? productFromTools(draft.tool_calls) : null;
  const hotelName = draft ? hotelFromTools(draft.tool_calls) : null;

  return <div className="score-desk">
    {error ? <section className="panel reveal">
      <div className="state-box state-error" role="alert"><p>{error}</p></div>
    </section> : null}

    {!draft ? <section className="panel reveal" aria-busy="true">
      <p className="muted">Skor kartı yükleniyor…</p>
    </section> : <>
      <header className="score-desk-bar panel reveal">
        <a className="secondary compact-button" href={backHref}><Icon name="arrowLeft" />Geri</a>
        <div className={`score-desk-score score-orb-${scoreTone(liveScore)}`}>
          <strong>{displayScore(liveScore)}</strong>
          <span>genel puan</span>
        </div>
        <div className="score-desk-meta">
          <h1>Skor kartı</h1>
          <p>
            {onlyIvr ? 'Telesekreter' : callTypeLabel(draft.call_type)}
            {productId ? ` · ${productId}` : ''}
            {hotelName ? ` · ${hotelName}` : ''}
          </p>
        </div>
        <div className="score-desk-side">
          <div className="score-desk-flags">
            <span className={draft.review_required ? 'score-flag score-flag-warn' : 'score-flag'}>
              {draft.review_required ? 'İnceleme gerekli' : 'İnceleme gerekmiyor'}
            </span>
            {published ? <span className="score-flag score-flag-ok">Yayınlandı</span> : null}
            {!editable ? <span className="draft-badge" role="status">AI taslağı — onaylanmadı</span> : null}
          </div>
          {editable ? <div className="score-desk-actions">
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
          </div> : null}
        </div>
      </header>

      {callId && <Recording key={callId} ref={player} callId={callId} onReady={setReady} />}
      {notice ? <p className="score-notice" role="status">{notice}</p> : null}

      <div className="score-desk-nav" role="tablist" aria-label="Skor kartı bölümleri">
        {deskViews.map(item => (
          <button key={item.id} type="button" role="tab" aria-selected={view === item.id}
            className={view === item.id ? 'score-desk-tab is-selected' : 'score-desk-tab'}
            onClick={() => setView(item.id)}>
            {item.label}
          </button>
        ))}
      </div>

      {view === 'scores' ? <section className="panel score-desk-panel" aria-label="Kriter puanları">
        {onlyIvr && <p>Yalnızca otomatik anons var. Puan hesaplanmadı.</p>}
        {draft.customer_errors.length ? <section className="agent-scorecard" aria-labelledby="customer-errors">
          <h2 id="customer-errors">Müşteri kaynaklı durumlar</h2>
          <p className="muted agent-meta">Bunlar müşterinin hatalarıdır; temsilcinin puanını düşürmez.</p>
          <div className="criterion-stack">{draft.customer_errors.map((item, index) => (
            <article className="criterion-card" key={index}>
              <p>{item.description}</p>
              <EvidenceLinks ids={item.evidence_segment_ids} segments={draft.transcript.segments} onSelect={id => listen(id, true)} />
            </article>
          ))}</div>
        </section> : null}

        <div className="agent-tabs" role="tablist" aria-label="Değerlendirme ajanları">
          {draft.agents.map(agent => {
            const score = weightedScore(agent.criteria);
            const selected = activeAgent?.agent === agent.agent;
            return <button key={agent.agent} type="button" role="tab" aria-selected={selected}
              className={selected ? 'agent-tab is-selected' : 'agent-tab'}
              onClick={() => setSelectedAgent(agent.agent)}>
              <strong>{agentTitles[agent.agent] ?? agent.agent}</strong>
              <span>{score ?? '—'}</span>
            </button>;
          })}
        </div>

        {activeAgent ? <section className="agent-scorecard" aria-labelledby={`agent-${activeAgent.agent}`}>
          <div className="agent-scorecard-top">
            <div>
              <h2 id={`agent-${activeAgent.agent}`}>{agentTitles[activeAgent.agent] ?? activeAgent.agent}</h2>
              <p className="muted agent-meta" title={activeAgent.rubric_version}>{`Rubric ${activeAgent.rubric_version.slice(0, 12)}`}</p>
            </div>
            <strong className="score-desk-agent-score">{displayScore(weightedScore(activeAgent.criteria))}</strong>
          </div>
          <div className="criterion-stack">
            {activeAgent.criteria.map(row => (
              <article className={`criterion-card criterion-card-${row.score === null ? 'empty' : row.score <= 2 ? 'low' : row.score >= 4 ? 'high' : 'mid'}`} key={row.criterion_id}>
                <div className="criterion-card-top">
                  <div>
                    <strong>{criterionTitle(row)}</strong>
                    <span className="muted criterion-id">{row.criterion_id}{row.weight && row.weight !== 1 ? ` · ağırlık ${row.weight}` : ''}</span>
                    {row.customer_error_only && row.score === null
                      ? <span className="customer-badge" title="Bu kriter puana katılmadı.">Müşteri kaynaklı</span> : null}
                  </div>
                  {editable
                    ? <label className="score-edit">Puan
                      <select aria-label={`${criterionTitle(row)} puanı`}
                        value={row.score ?? ''}
                        onChange={event => updateCriterion(activeAgent.agent, row.criterion_id, {
                          score: event.target.value === '' ? null : Number(event.target.value),
                        })}>
                        <option value="">—</option>
                        {[0, 1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}</option>)}
                      </select>
                    </label>
                    : <span className="score-pill" data-null={row.score === null ? 'true' : 'false'}>
                      {scoreLabel(row)}
                    </span>}
                </div>
                {editable
                  ? <FullText aria-label={`${criterionTitle(row)} gerekçesi`}
                    value={row.reason} rows={3}
                    onChange={event => updateCriterion(activeAgent.agent, row.criterion_id, { reason: event.target.value })} />
                  : <p>{row.reason}</p>}
                <EvidenceLinks ids={row.evidence_segment_ids} segments={draft.transcript.segments} onSelect={id => listen(id, true)} />
                <CriterionTools tools={toolsForCriterion(row, draft.tool_calls)} />
              </article>
            ))}
          </div>
        </section> : null}
      </section> : null}

      {view === 'transcript' ? <section className="panel score-desk-panel score-transcript" aria-labelledby="evidence-transcript-title">
        <div className="transcript-head">
          <div>
            <h2 id="evidence-transcript-title">Transkript</h2>
            <p className="muted">{editable ? 'Konuşmacıyı ve metni düzeltin. Kaydet skorları da saklar.' : 'Kanıt seçilince ilgili bölüm açılır.'}</p>
          </div>
          {editable && changedSegments.length
            ? <button type="button" className="revert-original" onClick={() => {
              setDraft(current => current && ({
                ...current,
                transcript: {
                  ...current.transcript,
                  segments: current.transcript.segments.map(segment => ({
                    ...segment,
                    text: originalSegmentText(segment, corrections),
                  })),
                },
              }));
              setNotice('');
            }}>Tümünü orijinale döndür</button>
            : null}
        </div>
        <ol className="speaker-segments conversation">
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
                  Dinle
                </button>}
              </div>
              {segment.text !== originalSegmentText(segment, corrections)
                ? <p className="stt-fix">{corrections.get(segment.segment_id) && segment.text === corrections.get(segment.segment_id)?.text
                  ? `STT düzeltmesi: ${originalSegmentText(segment, corrections)} → ${segment.text}`
                  : `Orijinal: ${originalSegmentText(segment, corrections)}`}</p>
                : null}
              {editable
                ? <FullText aria-label={`${index + 1}. bölüm metni`} value={segment.text}
                  rows={Math.min(10, Math.max(3, Math.ceil(segment.text.length / 38)))}
                  onChange={event => updateSegment(segment.segment_id, { text: event.target.value })} />
                : <p>{segment.text}</p>}
              {editable && segment.text !== originalSegmentText(segment, corrections)
                ? <button type="button" className="revert-original"
                  aria-label={`${index + 1}. bölümü orijinale döndür`}
                  onClick={() => updateSegment(segment.segment_id, { text: originalSegmentText(segment, corrections) })}>
                  Orijinale dön
                </button>
                : null}
            </li>
          ))}
        </ol>
      </section> : null}

      {view === 'info' ? <section className="panel score-desk-panel" aria-label="Çağrı bilgisi">
        <h2>Çağrı bilgisi</h2>
        <dl className="score-info-grid">
          <div><dt>Çağrı türü</dt><dd>{onlyIvr ? 'Telesekreter' : callTypeLabel(draft.call_type)}</dd></div>
          <div><dt>Ürün</dt><dd>{productId ?? '—'}</dd></div>
          <div><dt>Otel</dt><dd>{hotelName ?? '—'}</dd></div>
          <div><dt>İnceleme</dt><dd>{draft.review_required ? 'Gerekli' : 'Gerekmiyor'}</dd></div>
          <div><dt>Yayın</dt><dd>{published ? 'Yayınlandı' : 'Taslak'}</dd></div>
          <div><dt>Bölüm sayısı</dt><dd>{draft.transcript.segments.length}</dd></div>
        </dl>
        {draft.customer_errors.length ? <div className="score-info-block">
          <h3>Müşteri kaynaklı durumlar</h3>
          <ul>{draft.customer_errors.map((item, index) => <li key={index}>{item.description}</li>)}</ul>
        </div> : null}
        <div className="score-info-block">
          <h3>Ajanlar</h3>
          <ul className="score-info-agents">{draft.agents.map(agent => (
            <li key={agent.agent}>
              <strong>{agentTitles[agent.agent] ?? agent.agent}</strong>
              <span>{displayScore(weightedScore(agent.criteria))}</span>
              <span className="muted" title={agent.rubric_version}>Rubric {agent.rubric_version.slice(0, 12)}</span>
              <span className="muted">{agent.model}</span>
            </li>
          ))}</ul>
        </div>
      </section> : null}

      {view === 'log' ? <section className="panel score-desk-panel" aria-label="Değerlendirme kaydı">
        <h2>Kayıt</h2>
        <section aria-labelledby="change-log-title">
          <h3 id="change-log-title">Yapılan değişiklikler</h3>
          {changedSegments.length || draft.transcript_corrections.length
            ? <ol className="change-log">{(changedSegments.length ? changedSegments : draft.transcript.segments.filter(segment =>
              draft.transcript_corrections.some(item => item.segment_id === segment.segment_id))).map(segment => (
              <li key={segment.segment_id}>
                <strong>{formatTime(segment.start_ms)}</strong>
                <span className="muted">{originalSegmentText(segment, corrections)}</span>
                <span>→ {segment.text}</span>
              </li>
            ))}</ol>
            : <p className="muted">Bu kartta transkript değişikliği yok.</p>}
        </section>
        <section className="tool-audit" aria-labelledby="tool-log-title">
          <h3 id="tool-log-title">Tool kayıtları</h3>
          {draft.tool_calls.length ? <ol className="tool-log">{draft.tool_calls.map((item, index) => (
            <li key={item.audit_id ?? `${item.tool}-${index}`} className={item.ok ? 'tool-ok' : 'tool-fail'}>
              <details>
                <summary>
                  <strong>{item.tool}</strong>
                  <span className="muted">{item.caller}</span>
                  <span className="score-pill" data-null={item.ok ? 'false' : 'true'}>{item.ok ? 'Başarılı' : 'Hata'}</span>
                  <span className="muted">{Math.round(item.duration_ms)} ms</span>
                </summary>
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
              </details>
            </li>
          ))}</ol> : <p className="muted">Bu değerlendirmede kayıtlı tool çağrısı yok.</p>}
        </section>
      </section> : null}
    </>}
  </div>;
}
