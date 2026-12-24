import { useEffect, useMemo, useState } from 'react';
import { ErrorBox } from './ErrorBox';
import { Icon } from './Icon';
import {
  evaluationPhaseLabels,
  fetchCallList,
  type CallListItem,
  type EvaluationPhase,
} from './calls';
import { callTypeLabel, displayScore, readableEvaluationError, scoreTone } from './evaluation';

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
  if (phase === 'failed') return 'failed';
  if (phase === 'evaluating') return 'evaluating';
  return 'transcribing';
}

function haystack(item: CallListItem): string {
  return [item.fileName, item.callId, item.representativeName, item.productId, item.callType]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('tr-TR');
}

export function ScorecardList() {
  const [items, setItems] = useState<CallListItem[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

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
  }, [reloadKey]);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('tr-TR');
    return (items ?? []).filter(item =>
      matches(item, filter) && (!needle || haystack(item).includes(needle)),
    );
  }, [items, filter, query]);

  const readyCount = (items ?? []).filter(item => item.scorecardReady).length;
  const pendingCount = (items ?? []).filter(item => !item.scorecardReady).length;
  const average = (() => {
    // A result the AI is not sure of counts only with the score a person published.
    const scores = (items ?? []).map(item => item.reviewRequired ? item.publishedScore : item.overallScore)
      .filter((score): score is number => score !== null);
    if (!scores.length) return null;
    return Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length);
  })();

  return <>
    <div className="heading reveal score-page-heading">
      <p className="score-kicker">Kalite incelemesi</p>
      <h1>Skor kartları</h1>
      <p>Çağrıları puana, ürüne ve temsilciye göre tarayın. Kart hazırsa puanlar, transkript, bilgi ve kayıt ayrı sekmelerde açılır.</p>
    </div>

    <section className="score-summary reveal" aria-label="Değerlendirme özeti">
      <article><span>Toplam çağrı</span><strong>{items?.length ?? '—'}</strong></article>
      <article><span>Hazır kart</span><strong>{items ? readyCount : '—'}</strong></article>
      <article><span>Bekleyen</span><strong>{items ? pendingCount : '—'}</strong></article>
      <article><span>Ortalama puan</span><strong>{average ?? '—'}</strong></article>
    </section>

    <section className="panel reveal score-board" aria-labelledby="scorecard-list-title">
      <div className="panel-top">
        <div>
          <h2 id="scorecard-list-title">Geçmiş değerlendirmeler {items ? <span className="directory-count">({visible.length})</span> : null}</h2>
          <p className="muted score-board-lead">Hazır kartı açın; işlem sürüyorsa durumu izleyin.</p>
        </div>
        <a className="primary compact-button" href="#/calls/new"><Icon name="upload" />Yeni çağrı</a>
      </div>
      <div className="score-toolbar">
        <input type="search" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Dosya, ürün kodu, temsilci veya çağrı ID ara" aria-label="Skor kartı ara" />
        <div className="score-filters" role="tablist" aria-label="Skor kartı durumuna göre filtrele">
          {([['all', 'Tümü'], ['ready', 'Tamamlanan'], ['pending', 'Bekleyen']] as const).map(([value, label]) => (
            <button key={value} type="button" role="tab" aria-selected={filter === value}
              className={filter === value ? 'primary compact-button' : 'secondary compact-button'}
              onClick={() => setFilter(value)}>{label}</button>
          ))}
        </div>
      </div>
      {error ? <ErrorBox title="Liste alınamadı" message={error} onRetry={() => setReloadKey(value => value + 1)} /> : !items ? <div aria-busy="true">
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
          const tone = scoreTone(item.overallScore);
          const failure = item.evaluationPhase === 'failed' ? readableEvaluationError(item.errorMessage) ?? 'Değerlendirme tamamlanamadı.' : null;
          return <article className={`score-card score-card-${tone}`} key={item.callId}>
            <div className={`score-orb score-orb-${tone}`}>
              <strong>{displayScore(item.overallScore)}</strong>
              <span>puan</span>
            </div>
            <div className="score-card-body">
              <div className="score-card-title">
                <h3>{item.fileName}</h3>
                {item.productId ? <span className="score-product">{item.productId}</span> : null}
              </div>
              <p>Temsilci · {item.representativeName ?? '—'} · {dates.format(new Date(item.uploadedAt))}</p>
              <div className="score-card-meta">
                {item.evaluationPhase === 'complete'
                  ? <span className={`score-flag score-flag-${item.publishedScore === null ? 'warn' : 'ok'}`}>
                    {item.publishedScore === null ? 'Taslak' : 'Yayında'}</span>
                  : <span className="stage-badge" data-stage={phaseStage(item.evaluationPhase)}>
                    {evaluationPhaseLabels[item.evaluationPhase]}</span>}
                {item.reviewRequired && item.publishedScore === null
                  ? <span className="score-flag score-flag-warn">Öncelikli inceleme</span> : null}
                <span className="score-type">{callTypeLabel(item.callType, item.scorecardReady)}</span>
              </div>
              {failure ? <p className="score-card-error">{failure}</p> : null}
            </div>
            <a className={item.scorecardReady ? 'primary compact-button' : 'secondary compact-button'} href={href}>
              {item.scorecardReady ? 'Skor kartı' : 'Durum'}
            </a>
          </article>;
        })}
      </div>}
    </section>
  </>;
}
