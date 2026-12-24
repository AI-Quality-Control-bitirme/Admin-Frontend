import { apiFetch } from './api';
import { useLayoutEffect, useEffect, useMemo, useRef, useState } from 'react';
import { Recording, type Playback } from './Recording';
import { MissingCallType, ReviewReasonList } from './Review';
import { Dialog } from './Dialog';
import { EvaluationVersions, OldVersionBar } from './EvaluationVersions';
import { ErrorBox } from './ErrorBox';
import { Icon } from './Icon';
import { useLeaveGuard } from './useLeaveGuard';
import {
  fetchCallStatus,
  leavePageMessage,
  llmWaitMessage,
  rerunEvaluation,
  saveTranscriptEdits,
  statusPollMs,
  type SpeakerRole,
  type TranscriptSegment,
} from './calls';
import {
  agentTitles,
  callTypeLabel,
  coverageOf,
  criterionTitle,
  criterionTone,
  displayScore,
  hotelFromTools,
  loadDraftScorecard,
  loadVersion,
  loadVersions,
  makeVersionCurrent,
  productFromTools,
  readableEvaluationError,
  saveDraftScorecard,
  scoreTone,
  toolsForCriterion,
  weightedScore,
  type CriterionEvaluation,
  type DraftScorecard,
  type EvaluationVersion,
  type ToolCallLog,
  type TranscriptCorrection,
} from './evaluation';

// Longest run on the server: three attempts of up to 180 seconds, with the waits between them.
const maxRerunMs = 12 * 60 * 1000;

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
  const [notice, showNotice] = useState('');
  // The version the notice offers to go back to.
  const [previous, setPrevious] = useState<number | null>(null);
  function setNotice(text: string, before: number | null = null) {
    showNotice(text);
    setPrevious(before);
  }
  const [busy, setBusy] = useState<'save' | 'publish' | 'rerun' | 'version' | null>(null);
  // The answer of the server replaces the card, so an edit made meanwhile would be lost.
  const locked = Boolean(busy);
  const [reloadKey, setReloadKey] = useState(0);
  const [versions, setVersions] = useState<EvaluationVersion[]>([]);
  // An older version is on the screen. It cannot be edited.
  const [viewing, setViewing] = useState(false);
  // Runs once the person decided what happens to the unsaved edits.
  const [leaving, setLeaving] = useState<number | null>(null);
  const [confirmingPublish, setConfirmingPublish] = useState(false);
  async function publish() {
    setConfirmingPublish(false);
    if (!callId || !draft?.version) return;
    setBusy('publish');
    setError('');
    try {
      await apiFetch('/calls/' + encodeURIComponent(callId) + '/evaluation/publish?version=' + encodeURIComponent(draft.version)
        + (draft.review_required ? '&confirm_review=true' : ''), { method: 'POST' });
      show({
        ...draft, published: true, unpublished_changes: false,
        published_version: draft.version_number, published_score: draft.overall_score,
      }, false);
      setNotice('Skor kartı yayınlandı.');
    } catch (cause) {
      setNotice('');
      setError(cause instanceof Error ? cause.message : 'Yayınlanamadı.');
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
  const editable = Boolean(canEdit && callId && !viewing);

  useEffect(() => {
    const controller = new AbortController();
    setHighlighted(null);
    setSelectedAgent(null);
    setView('scores');
    setSaved(null);
    setDraft(null);
    setVersions([]);
    setViewing(false);
    setLeaving(null);
    setError('');
    setNotice('');
    void loadDraftScorecard(callId, controller.signal)
      .then(data => {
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
  }, [callId, reloadKey]);

  useEffect(() => {
    if (typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    if (view !== 'transcript' || !highlighted) return;
    rows.current.get(highlighted)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [view, highlighted]);

  // Every save, rerun and change of version replaces the saved card, so the list follows it.
  const versionNumber = saved?.version_number;
  useEffect(() => {
    if (!callId || versionNumber === undefined) return;
    const controller = new AbortController();
    // Without the list the card itself still works.
    loadVersions(callId, controller.signal).then(setVersions).catch(() => {});
    return () => controller.abort();
  }, [callId, versionNumber, saved]);

  function show(data: DraftScorecard, old: boolean) {
    setSaved(data);
    setDraft(cloneScorecard(data));
    setHighlighted(null);
    setViewing(old);
  }

  async function changeVersion(load: () => Promise<DraftScorecard>, old: boolean, done?: (data: DraftScorecard) => string) {
    setLeaving(null);
    setBusy('version');
    setError('');
    setNotice('');
    try {
      const data = await load();
      show(data, old);
      if (done) setNotice(done(data));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Versiyon açılamadı.');
    } finally {
      setBusy(null);
    }
  }

  function openVersion(number: number, saveFirst = false) {
    if (!callId) return;
    if (versions.find(version => version.number === number)?.current) {
      void changeVersion(() => loadDraftScorecard(callId), false);
      return;
    }
    void changeVersion(async () => {
      if (saveFirst) await persist();
      return loadVersion(callId, number);
    }, true);
  }

  function useAsCurrent(number: number) {
    if (!callId) return;
    void changeVersion(() => makeVersionCurrent(callId, number), false, data => `V${data.version_number} artık güncel.`);
  }

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const guard = useLeaveGuard(dirty);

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
      draft.version_number,
    );
    // A card without agents has no score to save.
    if (!draft.agents.length) return loadDraftScorecard(callId);
    return saveDraftScorecard(callId, { ...draft, overall_score: overallFrom(draft) });
  }

  async function save(thenLeave = false) {
    if (!editable || !dirty || busy) return;
    setBusy('save');
    setError('');
    try {
      const next = await persist();
      setSaved(next);
      setDraft(cloneScorecard(next));
      setNotice('Skor kartı kaydedildi.');
      if (thenLeave) guard.leave();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Kayıt tamamlanamadı.');
    } finally {
      setBusy(null);
    }
  }

  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => { left.current = true; };
  }, []);

  async function rerun(callType?: string) {
    if (!editable || !callId || !draft || busy) return;
    const before = versions.find(version => version.current);
    let scoreBefore = saved?.overall_score ?? null;
    setBusy('rerun');
    setError('');
    const running = `${dirty ? 'Değişiklikler kaydedildi, değerlendirme' : 'Değerlendirme'} yeniden çalışıyor… ${leavePageMessage}`;
    setNotice(running);
    try {
      if (dirty) {
        const kept = await persist();
        show(kept, false);
        scoreBefore = kept.overall_score;
      }
      await rerunEvaluation(callId, callType);
      const deadline = Date.now() + maxRerunMs;
      while (Date.now() < deadline) {
        await new Promise(resolve => window.setTimeout(resolve, statusPollMs));
        if (left.current) return;
        const status = await fetchCallStatus(callId);
        setNotice(status.waitingForLlmLimit ? llmWaitMessage : running);
        if (status.stage === 'evaluation_complete') {
          if (status.errorMessage) {
            const cause = readableEvaluationError(status.errorMessage);
            throw new Error(`Yeniden değerlendirme başarısız, önceki sonuç duruyor.${cause ? ` ${cause}` : ''}`);
          }
          const next = await loadDraftScorecard(callId);
          show(next, false);
          setSelectedAgent(next.agents[0]?.agent ?? null);
          if (before && next.version_number !== undefined) {
            setNotice(`V${next.version_number} hazır: ${displayScore(next.overall_score)} (önceki ${displayScore(scoreBefore)}).`, before.number);
          } else setNotice('Yeni değerlendirme raporu hazır.');
          return;
        }
        if (status.stage === 'failed') throw new Error(readableEvaluationError(status.errorMessage) ?? 'Değerlendirme tamamlanamadı.');
      }
      throw new Error('Değerlendirme hâlâ sürüyor. Sonucu çağrı durumu ekranından izleyebilirsiniz.');
    } catch (caught) {
      setNotice('');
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
  const liveCoverage = draft ? (dirty ? coverageOf(draft.agents.flatMap(agent => agent.criteria)) : draft.coverage) : null;
  const untyped = Boolean(draft && !draft.agents.length && !onlyIvr);
  const typeSelected = draft?.detected_call_type !== undefined && draft.detected_call_type !== draft.call_type;
  const activeAgent = draft?.agents.find(agent => agent.agent === selectedAgent) ?? draft?.agents[0];
  const published = Boolean(draft?.published);
  const edited = versions.some(version => version.number === draft?.version_number && version.edited);
  // The draft was corrected, or another version became current, after the publication.
  const changed = published && Boolean(draft?.unpublished_changes);
  const otherVersion = draft?.published_version && draft.published_version !== draft.version_number
    ? `V${draft.published_version} yayında` : 'Yayında';
  const productId = draft ? productFromTools(draft.tool_calls) : null;
  const hotelName = draft ? hotelFromTools(draft.tool_calls) : null;

  return <div className="score-desk">
    {error ? <section className="panel reveal">
      {draft ? <div className="state-box state-error" role="alert"><p>{error}</p></div>
        : <ErrorBox title="Skor kartı alınamadı" message={error} onRetry={() => setReloadKey(value => value + 1)} backHref={backHref} />}
    </section> : null}

    {!draft ? error ? null : <section className="panel reveal" aria-busy="true">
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
            {onlyIvr ? 'Telesekreter' : callTypeLabel(draft.call_type, true)}
            {productId ? ` · ${productId}` : ''}
            {hotelName ? ` · ${hotelName}` : ''}
          </p>
        </div>
        <div className="score-desk-side">
          <div className="score-desk-flags">
            {liveCoverage !== null ? <span className="score-flag" title="Puanlanan kriterlerin toplam ağırlıktaki payı">
              Kapsam %{Math.round(liveCoverage)}</span> : null}
            {draft.review_required ? <span className="score-flag score-flag-warn">Öncelikli inceleme</span> : null}
            {published ? <span className="score-flag score-flag-ok">
              {changed ? `${otherVersion}: ${displayScore(draft.published_score ?? null)}` : 'Yayınlandı'}
            </span> : null}
            {changed && !viewing ? <span className="score-flag score-flag-warn">Taslak onay bekliyor</span> : null}
            {!published && !viewing ? <span className="draft-badge" role="status">
              {edited ? 'Taslak, düzenlendi, onaylanmadı' : 'AI taslağı, onaylanmadı'}</span> : null}
          </div>
          {editable ? <div className="score-desk-actions">
            {canPublish && <button type="button" className="secondary" disabled={!draft.version || draft.overall_score === null || (published && !changed) || dirty || Boolean(busy)}
              onClick={() => setConfirmingPublish(true)}>{changed ? 'Değişikliği yayınla' : published ? 'Yayınlandı' : 'Onayla ve yayınla'}</button>}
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

      <EvaluationVersions versions={versions} shown={draft.version_number} disabled={Boolean(busy)}
        onOpen={number => { if (dirty) setLeaving(number); else openVersion(number); }} />
      {viewing && draft.version_number !== undefined ? <OldVersionBar version={draft.version_number} disabled={Boolean(busy)}
        canUse={canEdit} onUse={() => useAsCurrent(draft.version_number!)}
        onBack={() => { if (callId) void changeVersion(() => loadDraftScorecard(callId), false); }} /> : null}

      {confirmingPublish ? <Dialog title={changed ? 'Değişikliği yayınla' : 'Skor kartını yayınla'} onClose={() => setConfirmingPublish(false)}
        actions={<button type="button" className="primary" onClick={() => void publish()}>
          {draft.review_required ? 'İnceledim, yayınla' : 'Yayınla'}</button>}>
        {draft.review_required ? <ReviewReasonList reasons={draft.review_reasons} /> : null}
        <p>{changed
          ? `Temsilci ve raporlar ${displayScore(draft.published_score ?? null)} yerine ${displayScore(draft.overall_score)} puanlı bu kartı görecek. Yayınlansın mı?`
          : 'Kaydedilen kart temsilci ve takım raporuna açılacak. Yayınlansın mı?'}</p>
      </Dialog> : null}
      {leaving !== null ? <Dialog title="Kaydedilmemiş değişiklikler" onClose={() => setLeaving(null)} actions={<>
        <button type="button" className="secondary" onClick={() => openVersion(leaving)}>Kaydetmeden geç</button>
        <button type="button" className="primary" onClick={() => openVersion(leaving, true)}>Kaydet ve geç</button>
      </>}>
        <p>V{leaving} açılmadan önce bu versiyondaki değişiklikler kaydedilsin mi?</p>
      </Dialog> : null}
      {guard.asking ? <Dialog title="Kaydedilmemiş değişiklikler" onClose={guard.stay} actions={<>
        <button type="button" className="secondary" onClick={guard.leave}>Kaydetmeden çık</button>
        <button type="button" className="primary" disabled={Boolean(busy)} onClick={() => { guard.stay(); void save(true); }}>Kaydet ve çık</button>
      </>}>
        <p>Sayfadan çıkmadan önce değişiklikler kaydedilsin mi?</p>
      </Dialog> : null}
      {callId && <Recording key={callId} ref={player} callId={callId} onReady={setReady} />}
      {notice ? <div className="score-notice">
        <p role="status">{notice}</p>
        {previous !== null ? <button type="button" className="secondary compact-button" disabled={Boolean(busy)}
          onClick={() => useAsCurrent(previous)}>Öncekine dön</button> : null}
      </div> : null}
      {draft.agents.length && draft.review_reasons?.length ? <section className="panel score-desk-panel" aria-labelledby="review-reasons">
        <h2 id="review-reasons">İnceleme nedenleri</h2>
        <ReviewReasonList reasons={draft.review_reasons} />
      </section> : null}
      {draft.review_reasons === null && draft.failed_agents.length ? <section className="panel score-desk-panel"><p className="message" role="status">
        AI şu bölümler için sonuç veremedi: {draft.failed_agents.map(key => agentTitles[key] ?? key).join(', ')}.
        {' '}Genel puan bu bölümler olmadan hesaplandı. Çağrıyı yeniden değerlendirebilirsiniz.</p></section> : null}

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
        {untyped ? <MissingCallType disabled={locked} onEvaluate={editable ? type => void rerun(type) : undefined} /> : null}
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

        {draft.agents.length ? <div className="agent-tabs" role="tablist" aria-label="Değerlendirme ajanları">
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
        </div> : null}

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
              <article className={`criterion-card criterion-card-${criterionTone(row.score)}`} key={row.criterion_id}>
                <div className="criterion-card-top">
                  <div>
                    <strong>{criterionTitle(row)}</strong>
                    <span className="muted criterion-id">{row.criterion_id}{row.weight && row.weight !== 1 ? ` · ağırlık ${row.weight}` : ''}</span>
                    {row.customer_error_only && row.score === null
                      ? <span className="customer-badge" title="Bu kriter puana katılmadı.">Müşteri kaynaklı</span> : null}
                  </div>
                  {editable
                    ? <label className="score-edit">Puan
                      <select aria-label={`${criterionTitle(row)} puanı`} disabled={locked}
                        value={row.score ?? ''}
                        onChange={event => updateCriterion(activeAgent.agent, row.criterion_id, {
                          score: event.target.value === '' ? null : Number(event.target.value),
                        })}>
                        <option value="">—</option>
                        {[0, 1, 2, 3, 4, 5].map(score => <option key={score} value={score}>{score}</option>)}
                      </select>
                    </label>
                    : <span className="score-pill" data-tone={criterionTone(row.score)}>
                      {scoreLabel(row)}
                    </span>}
                </div>
                {editable
                  ? <FullText aria-label={`${criterionTitle(row)} gerekçesi`}
                    value={row.reason} rows={3} disabled={locked}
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
            ? <button type="button" className="revert-original" disabled={locked} onClick={() => {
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
                  ? <select aria-label={`${index + 1}. bölümün konuşmacısı`} value={segment.speaker} disabled={locked}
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
                ? <FullText aria-label={`${index + 1}. bölüm metni`} value={segment.text} disabled={locked}
                  rows={Math.min(10, Math.max(3, Math.ceil(segment.text.length / 38)))}
                  onChange={event => updateSegment(segment.segment_id, { text: event.target.value })} />
                : <p>{segment.text}</p>}
              {editable && segment.text !== originalSegmentText(segment, corrections)
                ? <button type="button" className="revert-original" disabled={locked}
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
          <div><dt>Çağrı türü</dt><dd>{onlyIvr ? 'Telesekreter' : callTypeLabel(draft.call_type, true)}{typeSelected ? ' (elle seçildi)' : ''}</dd></div>
          <div><dt>Ürün</dt><dd>{productId ?? '—'}</dd></div>
          <div><dt>Otel</dt><dd>{hotelName ?? '—'}</dd></div>
          <div><dt>İnceleme</dt><dd>{draft.review_required ? 'Öncelikli' : 'Normal'}</dd></div>
          <div><dt>Yayın</dt><dd>{published ? 'Yayınlandı' : 'Taslak'}</dd></div>
          <div><dt>Bölüm sayısı</dt><dd>{draft.transcript.segments.length}</dd></div>
        </dl>
        {draft.customer_errors.length ? <div className="score-info-block">
          <h3>Müşteri kaynaklı durumlar</h3>
          <ul>{draft.customer_errors.map((item, index) => <li key={index}>{item.description}</li>)}</ul>
        </div> : null}
        {draft.agents.length ? <div className="score-info-block">
          <h3>Ajanlar</h3>
          <ul className="score-info-agents">{draft.agents.map(agent => (
            <li key={agent.agent}>
              <strong>{agentTitles[agent.agent] ?? agent.agent}</strong>
              <span>{displayScore(weightedScore(agent.criteria))}</span>
              <span className="muted" title={agent.rubric_version}>Rubric {agent.rubric_version.slice(0, 12)}</span>
              <span className="muted">{agent.model}</span>
            </li>
          ))}</ul>
        </div> : null}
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
