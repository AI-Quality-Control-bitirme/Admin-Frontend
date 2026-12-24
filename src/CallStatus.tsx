import { loadDraftScorecard } from './evaluation';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { SpeakerTranscript } from './SpeakerTranscript';
import {
  fetchCallStatus,
  fetchTranscript,
  isTransient,
  llmWaitMessage,
  stageLabels,
  stageOrder,
  statusPollMs,
  type CallStatus,
  type CallTranscript,
} from './calls';

const dates = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const days = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const maxRetryMs = 15000;

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Çağrı durumu alınamadı.';
}

function Steps({ status, hasTranscript }: { status: CallStatus; hasTranscript: boolean }) {
  const failed = status.stage === 'failed';
  const reached = stageOrder.indexOf(failed ? (hasTranscript ? 'evaluating' : 'transcribing') : status.stage);
  return <ol className="stage-steps">
    {stageOrder.map((stage, index) => {
      const state = failed && index === reached
        ? 'failed'
        : index < reached || (index === reached && status.isTerminal) ? 'done' : index === reached ? 'current' : 'pending';
      return <li key={stage} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
        <span className="step-dot" aria-hidden="true" />
        <span>{failed && index === reached ? stageLabels.failed : stageLabels[stage]}</span>
      </li>;
    })}
  </ol>;
}

export function CallStatusPage({ callId, pollMs = statusPollMs, canEditSpeakers = false }: {
  callId: string; pollMs?: number; canEditSpeakers?: boolean;
}) {
  const [status, setStatus] = useState<CallStatus | null>(null);
  const [transcript, setTranscript] = useState<CallTranscript | null>(null);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    let delay = pollMs;
    let transcriptLoaded = false;
    setStatus(null);
    setTranscript(null);
    setError('');
    setWarning('');

    async function tick() {
      try {
        const next = await fetchCallStatus(callId, controller.signal);
        setStatus(next);
        setWarning('');
        delay = pollMs;
        const transcriptMayExist = next.stage !== 'uploaded' && next.stage !== 'transcribing';
        if (transcriptMayExist && !transcriptLoaded) {
          const result = await fetchTranscript(callId, controller.signal);
          if (result.state === 'ready') {
            setTranscript(result.transcript);
            transcriptLoaded = true;
          }
        }
        // A completed transcription may briefly return 409 while its transcript is being saved.
        if (next.isTerminal && (transcriptLoaded || next.stage === 'failed')) {
          return;
        }
      } catch (caught) {
        if (controller.signal.aborted) return;
        if (!isTransient(caught)) {
          setError(message(caught));
          return;
        }
        setWarning(`${message(caught)} Yeniden deneniyor…`);
        delay = Math.min(delay * 2, maxRetryMs);
      }
      if (!controller.signal.aborted) timer = window.setTimeout(tick, delay);
    }

    void tick();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [callId, pollMs]);

  // Set only when this call has a usable draft.
  const [ready, setReady] = useState<{ callId: string; ivrSegmentIds: string[] } | null>(null);
  const [draftSettled, setDraftSettled] = useState(false);
  const completed = status?.stage === 'evaluation_complete' && status.callId === callId;
  useEffect(() => {
    setReady(null);
    setDraftSettled(false);
    if (!completed) return;
    const controller = new AbortController();
    void loadDraftScorecard(callId, controller.signal).then(draft => {
      if (!controller.signal.aborted) setReady({ callId, ivrSegmentIds: draft.ivr_segment_ids ?? [] });
    }).catch(() => { /* The transcript remains available without a usable draft. */ })
      .finally(() => { if (!controller.signal.aborted) setDraftSettled(true); });
    return () => controller.abort();
  }, [callId, completed]);

  const scorecard = completed && ready?.callId === callId ? ready : null;
  const checkingSpeakers = status?.stage === 'evaluating' || (completed && !draftSettled);
  const live = status && !status.isTerminal;

  return <>
    <div className="heading reveal">
      <h1>Çağrı durumu</h1>
      <p>Ses kaydının işlem aşamalarını takip edin. Sayfa otomatik olarak güncellenir.</p>
    </div>
    <div className="back-bar">
      <a className="secondary compact-button" href="#/calls/new"><Icon name="arrowLeft" />Yeni yükleme</a>
    </div>

    {error ? <section className="panel reveal">
      <div className="state-box state-error" role="alert">
        <span className="state-icon"><Icon name="alert" /></span>
        <h3>Durum alınamadı</h3>
        <p>{error}</p>
      </div>
    </section> : !status ? <section className="panel reveal" aria-busy="true">
      <div className="skeleton-list"><div className="skeleton-row" /><div className="skeleton-row" /></div>
      <p className="muted">Çağrı durumu yükleniyor…</p>
    </section> : <>
      <section className="panel reveal" aria-labelledby="status-title">
        <div className="panel-top call-top">
          <h2 id="status-title">{status.fileName}</h2>
          <p>Temsilci · {status.representativeName ?? "—"}</p>
          <span className="stage-badge" data-stage={status.stage} role="status" aria-live="polite">{stageLabels[status.stage]}</span>
        </div>
        <Steps status={status} hasTranscript={Boolean(transcript)} />
        {status.waitingForLlmLimit ? <p className="in-progress llm-wait"><span className="spinner" aria-hidden="true" />
          {llmWaitMessage}</p> : null}
        {scorecard ? <a className="primary scorecard-link" href={`#/calls/${encodeURIComponent(callId)}/scorecard`}>
          <Icon name="clipboardCheck" />Skor kartına git</a> : null}
        {warning ? <p className="message" role="alert">{warning}</p> : null}
        {status.stage === 'failed' ? <p className="message" role="alert">
          {transcript ? 'Değerlendirme tamamlanamadı' : 'Transkript oluşturulamadı'}
          {status.errorMessage ? `: ${status.errorMessage}` : '.'}
        </p> : null}
        <dl className="id-list">
          <div><dt>Çağrı ID</dt><dd><code>{status.callId}</code></dd></div>
          <div><dt>Correlation ID</dt><dd><code>{status.correlationId}</code></dd></div>
          {status.callDate ? <div><dt>Çağrı tarihi</dt><dd>{days.format(new Date(status.callDate))}</dd></div> : null}
          <div><dt>Yüklenme</dt><dd>{dates.format(new Date(status.uploadedAt))}</dd></div>
          {status.updatedAt ? <div><dt>Son güncelleme</dt><dd>{dates.format(new Date(status.updatedAt))}</dd></div> : null}
        </dl>
      </section>
      <section className="panel reveal" aria-labelledby="transcript-title">
        <h2 id="transcript-title">Transkript</h2>
        {transcript
          ? <>
            {transcript.language ? <p className="muted">Dil: {transcript.language}</p> : null}
            <SpeakerTranscript key={transcript.transcriptionId} callId={callId}
              transcript={transcript} canEdit={canEditSpeakers} ivrSegmentIds={scorecard?.ivrSegmentIds}
              checking={checkingSpeakers} />
          </>
          : status.stage === 'failed'
            ? <p className="muted">Bu çağrı için transkript yok.</p>
            : <p className="in-progress"><span className="spinner" aria-hidden="true" />
              Transkript işleniyor. Hazır olduğunda burada görünecek.</p>}
        {live ? <p className="hint">Durum her {Math.round(pollMs / 1000) || 1} saniyede bir yenileniyor.</p> : null}
      </section>
    </>}
  </>;
}
