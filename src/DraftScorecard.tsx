import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { SpeakerTranscript } from './SpeakerTranscript';
import { agentTitles, loadDraftScorecard, type AgentEvaluation, type CriterionEvaluation, type DraftScorecard } from './evaluation';

function formatScore(score: number | null): string {
  if (score === null) return 'Değerlendirilemedi';
  return `${score} / 5`;
}

function formatTime(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function segmentLabel(transcript: DraftScorecard['transcript'], segmentId: string): string {
  const segment = transcript.segments.find(item => item.segment_id === segmentId);
  if (!segment) return segmentId;
  return `${formatTime(segment.start_ms)} · ${segment.text.slice(0, 42)}${segment.text.length > 42 ? '…' : ''}`;
}

function CriterionRow({ row, transcript, onEvidence }: {
  row: CriterionEvaluation;
  transcript: DraftScorecard['transcript'];
  onEvidence: (segmentId: string) => void;
}) {
  const title = row.criterion_name ?? row.criterion_id;
  return <tr>
    <th scope="row">
      <span className="criterion-title">{title}</span>
      <span className="muted criterion-id">{row.criterion_id}</span>
    </th>
    <td><span className="score-pill" data-null={row.score === null ? 'true' : 'false'}>{formatScore(row.score)}</span></td>
    <td>{row.reason}</td>
    <td className="evidence-cell">
      {row.evidence_segment_ids.length
        ? <ul className="evidence-links">{row.evidence_segment_ids.map(id => (
            <li key={id}>
              <button type="button" className="link-button" onClick={() => onEvidence(id)}>
                {segmentLabel(transcript, id)}
              </button>
            </li>
          ))}</ul>
        : <span className="muted">—</span>}
    </td>
  </tr>;
}

function AgentBlock({ block, transcript, onEvidence }: {
  block: AgentEvaluation;
  transcript: DraftScorecard['transcript'];
  onEvidence: (segmentId: string) => void;
}) {
  const title = agentTitles[block.agent] ?? block.agent;
  return <section className="agent-scorecard" aria-labelledby={`agent-${block.agent}`}>
    <h3 id={`agent-${block.agent}`}>{title}</h3>
    <p className="muted agent-meta">Rubric {block.rubric_version} · {block.model}</p>
    <div className="table-wrap" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th scope="col">Kriter</th>
            <th scope="col">Puan</th>
            <th scope="col">Gerekçe</th>
            <th scope="col">Kanıt</th>
          </tr>
        </thead>
        <tbody>
          {block.criteria.map(row => (
            <CriterionRow key={row.criterion_id} row={row} transcript={transcript} onEvidence={onEvidence} />
          ))}
        </tbody>
      </table>
    </div>
  </section>;
}

export function DraftScorecardPage({ callId, backHref }: { callId?: string; backHref: string }) {
  const [data, setData] = useState<DraftScorecard | null>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
  void loadDraftScorecard(callId, controller.signal)
      .then(setData)
      .catch(caught => {
        if (!controller.signal.aborted) {
          setError(caught instanceof Error ? caught.message : 'Skor kartı yüklenemedi.');
        }
      });
    return () => controller.abort();
  }, [callId]);

  return <>
    <div className="heading reveal">
      <h1>AI taslak skor kartı</h1>
      <p>Yapay zekanın ürettiği puanlar salt okunurdur; analist onayı ve yayınlama bu sprint kapsamı dışındadır.</p>
    </div>
    <div className="back-bar">
      <a className="secondary compact-button" href={backHref}><Icon name="arrowLeft" />Geri</a>
    </div>

    {error ? <section className="panel reveal">
      <div className="state-box state-error" role="alert"><p>{error}</p></div>
    </section> : !data ? <section className="panel reveal" aria-busy="true">
      <p className="muted">Skor kartı yükleniyor…</p>
    </section> : <>
      <section className="panel reveal scorecard-header" aria-labelledby="scorecard-summary">
        <div className="panel-top">
          <h2 id="scorecard-summary">Özet</h2>
          <span className="draft-badge" role="status">AI taslağı — onaylanmadı</span>
        </div>
        <dl className="id-list scorecard-summary">
          <div><dt>Çağrı ID</dt><dd><code>{data.call_id}</code></dd></div>
          {data.call_type ? <div><dt>Çağrı türü</dt><dd>{data.call_type}</dd></div> : null}
          <div><dt>Genel puan (0–100)</dt><dd>{data.overall_score ?? '—'}</dd></div>
          <div><dt>İnceleme gerekli</dt><dd>{data.review_required ? 'Evet' : 'Hayır'}</dd></div>
        </dl>
      </section>

      <div className="scorecard-review columns">
        <section className="panel reveal" aria-label="Kriter puanları">
          {data.agents.map(agent => (
            <AgentBlock key={agent.agent} block={agent} transcript={data.transcript} onEvidence={setHighlighted} />
          ))}
        </section>
        <section className="panel reveal" aria-labelledby="evidence-transcript-title">
          <h2 id="evidence-transcript-title">Transkript</h2>
          <p className="muted">Kanıt bağlantısına tıkladığınızda ilgili bölüm vurgulanır.</p>
          <SpeakerTranscript callId={data.call_id} transcript={data.transcript} canEdit={false}
            highlightedSegmentId={highlighted} />
        </section>
      </div>
    </>}
  </>;
}