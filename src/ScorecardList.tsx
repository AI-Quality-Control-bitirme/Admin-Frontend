import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon';
import {
  evaluationPhaseLabels,
  fetchCallList,
  type CallListItem,
  type EvaluationPhase,
} from './calls';

const dates = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

type Filter = 'all' | 'ready' | 'pending';

function matches(item: CallListItem, filter: Filter): boolean {
  if (filter === 'ready') return item.scorecardReady;
  if (filter === 'pending') return !item.scorecardReady;
  return true;
}

function phaseStage(phase: EvaluationPhase): string {
  if (phase === 'complete') return 'evaluation_complete';
  if (phase === 'failed') return 'failed';
  if (phase === 'evaluating') return 'evaluating';
  return 'transcribing';
}

function scoreTone(score: number | null): string {
  if (score === null) return 'empty';
  if (score >= 85) return 'high';
  if (score >= 60) return 'mid';
  return 'low';
}

export function ScorecardList() {
  const [items, setItems] = useState<CallListItem[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setItems(null);
    setError('');
    fetchCallList(controller.signal)
      .then(setItems)
      .catch(caught => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Skor kartları alınamadı.');
        }
      });
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    return (items ?? []).filter(item =>
      matches(item, filter) &&
      (!needle || item.fileName.toLocaleLowerCase('tr-TR').includes(needle) || item.callId.includes(needle)),
    );
  }, [items, filter, query]);

  const readyCount = (items ?? []).filter(item => item.scorecardReady).length;
  const average = (() => {
    const scores = (items ?? []).map(item => item.overallScore).filter((score): score is number => score !== null);
    if (!scores.length) return null;
    return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
  })();

  return <>
    <div className="heading reveal">
      <h1>Skor kartları</h1>
      <p>Geçmiş çağrıları inceleyin, transkripti düzeltin ve puanları kaydedin.</p>
    </div>

    <section className="score-summary reveal" aria-label="Değerlendirme özeti">
      <article><span>Toplam çağrı</span><strong>{items?.length ?? '—'}</strong></article>
      <article><span>Hazır kart</span><strong>{items ? readyCount : '—'}</strong></article>
      <article><span>Ortalama puan</span><strong>{average ?? '—'}</strong></article>
    </section>

    <section className="panel reveal score-board" aria-labelledby="scorecard-list-title">
      <div className="panel-top">
        <h2 id="scorecard-list-title">Geçmiş değerlendirmeler {items ? <span className="directory-count">({visible.length})</span> : null}</h2>
        <a className="primary compact-button" href="#/calls/new"><Icon name="upload" />Yeni çağrı</a>
      </div>
      <div className="score-toolbar">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Dosya adı veya çağrı ID ara" aria-label="Skor kartı ara" />
        <div className="score-filters" role="tablist" aria-label="Skor kartı durumuna göre filtrele">
          {([['all', 'Tümü'], ['ready', 'Tamamlanan'], ['pending', 'Bekleyen']] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={filter === value}
              className={filter === value ? 'primary compact-button' : 'secondary compact-button'}
              onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>
      </div>
      {error ? <div className="state-box state-error" role="alert">
        <span className="state-icon"><Icon name="alert" /></span>
        <h3>Liste alınamadı</h3>
        <p>{error}</p>
      </div> : !items ? <div aria-busy="true">
        <div className="skeleton-list"><div className="skeleton-row" /><div className="skeleton-row" /></div>
        <p className="muted">Skor kartları yükleniyor…</p>
      </div> : !visible.length ? <p className="empty">
        {filter === 'ready' ? 'Tamamlanmış skor kartı yok.' : 'Gösterilecek çağrı kaydı yok.'}
        {' '}<a href="#/calls/new">Çağrı yükle</a>
      </p> : <div className="score-grid" aria-label="Skor kartı tablosu">
        {visible.map(item => {
          const href = item.scorecardReady
            ? `#/calls/${encodeURIComponent(item.callId)}/scorecard`
            : `#/calls/${encodeURIComponent(item.callId)}`;
          return <article className="score-card" key={item.callId}>
            <div className={`score-orb score-orb-${scoreTone(item.overallScore)}`}>
              <strong>{item.overallScore ?? '—'}</strong>
              <span>puan</span>
            </div>
            <div className="score-card-body">
              <h3>{item.fileName}</h3>
              <p>Temsilci · {item.representativeName ?? "—"}</p>
              <p>{dates.format(new Date(item.uploadedAt))}</p>
              <div className="score-card-meta">
                <span className="stage-badge" data-stage={phaseStage(item.evaluationPhase)}>
                  {evaluationPhaseLabels[item.evaluationPhase]}
                </span>
                <span className="muted">{item.callType || 'Tür bekleniyor'}</span>
              </div>
            </div>
            <a className="secondary compact-button" href={href}>
              {item.scorecardReady ? 'Skor kartı' : 'Durum'}
            </a>
          </article>;
        })}
      </div>}
    </section>
  </>;
}
