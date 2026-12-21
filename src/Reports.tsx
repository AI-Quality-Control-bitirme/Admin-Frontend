import { useEffect, useState } from 'react';
import { apiFetch } from './api';
import type { Team } from './users';

type Row = { call_id: string; file_name: string; representative_name: string; score: number; published_at: string };
type Card = { overall_score: number; agents?: {
  agent: string; criteria?: { criterion_id: string; criterion_name: string; score: number | null; reason: string }[];
}[] };

function useReport<T>(path?: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    apiFetch<T>(path, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [path]);
  return { data, error };
}

function PublishedDetails({ id }: { id: string }) {
  const { data, error } = useReport<Card>('/me/scorecards/' + encodeURIComponent(id));
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>Yükleniyor…</p>;
  return <section className="panel">
    <h2>Genel puan · {data.overall_score}</h2>
    {data.agents?.map(agent => <section key={agent.agent}>
      <h3>{agent.agent}</h3>
      {agent.criteria?.map(item => <p key={item.criterion_id}>
        <strong>{item.criterion_name || item.criterion_id} · {item.score ?? '—'}</strong> {item.reason}
      </p>)}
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
        <td>{row.score}</td>
      </tr>)}</tbody>
    </table></div>
    {personal && selected && <PublishedDetails key={selected} id={selected} />}
  </>;
}

export function MyCards() {
  const { data, error } = useReport<Row[]>('/me/scorecards');
  return <section className="panel">
    <h2>Yayınlanan skor kartlarım</h2>
    {error ? <p role="alert">{error}</p> : data ? <Results rows={data} personal /> : <p>Yükleniyor…</p>}
  </section>;
}

export function TeamReport({ team }: { team?: Team }) {
  const { data, error } = useReport<{ average_score: number | null; calls: Row[] }>(
    team ? '/teams/' + encodeURIComponent(team.id) + '/report' : undefined,
  );
  if (!team) return <p>Takım ataması bekleniyor.</p>;
  return <section className="panel">
    <h2>{team.name} · Takım raporu</h2>
    {error ? <p role="alert">{error}</p> : data ? <>
      <p>{data.calls.length} çağrı · Ortalama puan {data.average_score?.toLocaleString('tr-TR', { maximumFractionDigits: 2 }) ?? '—'}</p>
      <Results rows={data.calls} />
    </> : <p>Yükleniyor…</p>}
  </section>;
}
