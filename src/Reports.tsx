import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import { ErrorBox } from './ErrorBox';
import { agentTitles, criterionTitle, criterionTone, displayScore, scoreTone } from './evaluation';
import type { Team } from './users';

type Row = { call_id: string; file_name: string; representative_name: string; score: number; published_at: string };
type Card = { overall_score: number; agents?: {
  agent: string; criteria?: { criterion_id: string; criterion_name: string; score: number | null; reason: string }[];
}[] };

function useReport<T>(path?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    setError('');
    apiFetch<T>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [path, round]);
  return { data, error, retry: () => setRound(value => value + 1) };
}

function PublishedDetails({ id }: { id: string }) {
  const { data, error, retry } = useReport<Card>('/me/scorecards/' + encodeURIComponent(id));
  if (error) return <ErrorBox title="Skor kartı alınamadı" message={error} onRetry={retry} />;
  if (!data) return <p>Yükleniyor…</p>;
  return <section className="panel published-card reveal">
    <div className="published-card-top">
      <div className={`score-orb score-orb-lg score-orb-${scoreTone(data.overall_score)}`}>
        <strong>{displayScore(data.overall_score)}</strong>
        <span>genel puan</span>
      </div>
      <div>
        <h2>Yayınlanan skor kartı</h2>
        <p className="muted">Bu puanlar onaylandıktan sonra size açıldı.</p>
      </div>
    </div>
    {data.agents?.map(agent => <section className="agent-scorecard" key={agent.agent}>
      <h3>{agentTitles[agent.agent] ?? agent.agent}</h3>
      <div className="criterion-stack">{agent.criteria?.map(item => <article className="criterion-card" key={item.criterion_id}>
        <div className="criterion-card-top">
          <strong>{criterionTitle(item)}</strong>
          <span className="score-pill" data-tone={criterionTone(item.score)}>{item.score ?? '—'}</span>
        </div>
        <p>{item.reason}</p>
      </article>)}</div>
    </section>)}
  </section>;
}

function Results({ rows, personal = false }: { rows: Row[]; personal?: boolean }) {
  const [selected, setSelected] = useState('');
  if (!rows.length) return <p>Henüz yayınlanmış değerlendirme yok.</p>;
  return <>
    <div className="table-wrap"><table>
      <thead><tr><th>Çağrı</th><th>Temsilci</th><th>Yayın tarihi</th><th>Puan</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.call_id}>
        <td>{personal ? <button className="secondary" aria-pressed={selected === row.call_id}
          onClick={() => setSelected(row.call_id)}>{row.file_name}</button> : row.file_name}</td>
        <td>{row.representative_name}</td>
        <td>{new Date(row.published_at).toLocaleDateString('tr-TR')}</td>
        <td>{displayScore(row.score)}</td>
      </tr>)}</tbody>
    </table></div>
    {personal && selected && <PublishedDetails key={selected} id={selected} />}
  </>;
}

export function MyCards() {
  const { data, error, retry } = useReport<Row[]>('/me/scorecards');
  return <section className="panel reveal">
    <h2>Yayınlanan skor kartlarım</h2>
    {error ? <ErrorBox title="Skor kartları alınamadı" message={error} onRetry={retry} /> : data ? <Results rows={data} personal /> : <p>Yükleniyor…</p>}
  </section>;
}

export function TeamReport({ team }: { team?: Team }) {
  const { data, error, retry } = useReport<{ average_score: number | null; calls: Row[] }>(
    team ? '/teams/' + encodeURIComponent(team.id) + '/report' : undefined,
  );
  if (!team) return <p>Takım ataması bekleniyor.</p>;
  return <section className="panel reveal">
    <h2>{team.name} · Takım raporu</h2>
    {error ? <ErrorBox title="Takım raporu alınamadı" message={error} onRetry={retry} /> : data ? <>
      <p>{data.calls.length} çağrı · Ortalama puan {displayScore(data.average_score)}</p>
      <Results rows={data.calls} />
    </> : <p>Yükleniyor…</p>}
  </section>;
}
