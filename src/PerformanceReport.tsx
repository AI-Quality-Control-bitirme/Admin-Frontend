import { useEffect, useState, type CSSProperties } from 'react';
import { fetchCallList, type CallListItem } from './calls';
import { scoreTone } from './evaluation';
import type { Team, User } from './users';
import './reports.css';
const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;
const dateTime = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
const number = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const score = (n: number | null) => n === null ? '—' : number.format(n);
const types: Record<string, string> = {
  enquiry: 'Bilgi talebi', booking: 'Rezervasyon', cancellation: 'İptal',
  date_change: 'Tarih değişikliği', complaint: 'Şikâyet',
};

function stats(cards: CallListItem[]) {
  let count = 0, sum = 0, min = Infinity, max = -Infinity;
  for (const { overallScore: value } of cards) {
    if (value === null || !Number.isFinite(value)) continue;
    count++;
    sum += value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return { count, average: count ? sum / count : null, min: count ? min : null, max: count ? max : null };
}

function localDay(timestamp: string) {
  const d = new Date(timestamp);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

type Props = { users: User[]; teams: Team[]; params: URLSearchParams };
export function PerformanceReport({users, teams, params}: Props) {
  const [cards, setCards] = useState<CallListItem[]>();
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const [filters, setFilters] = useState({
    team: params.get('team') || '', person: params.get('person') || '',
    from: params.get('from') || '', to: params.get('to') || '', sort: params.get('sort') || 'recent',
  });
  const { team, person, from, to, sort } = filters;
  const invalid = Boolean(from && to && from > to);
  const query = new URLSearchParams({ ...filters, report: '1' });
  function change(values: Partial<typeof filters>) {
    const next = { ...filters, ...values };
    setFilters(next);
    history.replaceState(history.state, '', '#/admin/reports?' + new URLSearchParams(next));
  }
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    fetchCallList(controller.signal).then(items => {
      if (!controller.signal.aborted) setCards(items.filter(c => c.publishedScore !== null || c.scorecardReady));
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [revision]);

  const operators = users.filter(u => u.role === 'Operator');
  const byId = new Map(operators.map(u => [u.id, u]));
  const members = operators.filter(u => !team || (u.teamId || 'none') === team)
    .sort((a,b) => a.name.localeCompare(b.name,'tr'));
  const selected = members.find(u => u.id === person);
  const inPeriod = (cards ?? []).filter(c => {
    const day = localDay(c.uploadedAt);
    return (!from || day >= from) && (!to || day <= to);
  });
  const groups = new Map<string, CallListItem[]>();
  const inTeam = inPeriod.filter(c => {
    const employee = byId.get(c.representativeId ?? '');
    return !team || Boolean(employee && (employee.teamId || 'none') === team);
  });
  // A report shows what was published, not a draft or a correction that waits for approval.
  const waiting = inTeam.filter(c => c.publishedScore === null && c.overallScore !== null
    && (!person || (c.representativeId || 'unassigned') === person)).length;
  const published = inTeam.filter(c => c.publishedScore !== null).map(c => ({ ...c, overallScore: c.publishedScore }));
  const scope = published.filter(c => {
    const key = c.representativeId || 'unassigned';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
    return !person || key === person;
  });
  scope.sort((a,b) => {
    if (sort === 'recent') return Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt);
    if (a.overallScore === null || b.overallScore === null) return Number(a.overallScore === null) - Number(b.overallScore === null);
    return (sort === 'high' ? -1 : 1) * (a.overallScore - b.overallScore);
  });
  const summary = stats(scope);
  const ranked = members.map(u => ({ u, ...stats(groups.get(u.id) || []) }))
    .sort((a,b) => (b.average ?? -1) - (a.average ?? -1));
  const title = selected?.name || (person === 'unassigned' ? 'Atanmamış' : teams.find(t => t.id === team)?.name || (team === 'none' ? 'Takımsız çalışanlar' : 'Tüm takımlar'));

  return <div className="reports">
    <div className="heading reveal">
      <h1>Rapor</h1>
      <p>Takım ve çalışan performansını yayınlanan skor kartları üzerinden inceleyin.</p>
    </div>
    <section className="panel report-controls reveal" style={delay(65)} aria-label="Rapor filtreleri">
      <label>Takım<select value={team} onChange={e => change({team:e.target.value, person:''})}>
        <option value="">Tüm takımlar</option>
        {teams.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}
        <option value="none">Takımsız çalışanlar</option>
      </select></label>
      <label>Çalışan<select value={person} onChange={e => change({person:e.target.value})}>
        <option value="">Tüm çalışanlar</option>
        {members.map(u => <option key={u.id} value={u.id}>{u.name} · {u.email}{u.active ? '' : ' (pasif)'}</option>)}
        {!team && <option value="unassigned">Atanmamış</option>}
      </select></label>
      <label>Başlangıç<input type="date" value={from} onChange={e => change({from:e.target.value})}/></label>
      <label>Bitiş<input type="date" value={to} onChange={e => change({to:e.target.value})}/></label>
      <button className="secondary compact-button" onClick={() => change({team:'',person:'',from:'',to:'',sort:'recent'})}>Sıfırla</button>
    </section>
    {invalid ? <p role="alert">Başlangıç tarihi bitişten sonra olamaz.</p> : error ?
      <p role="alert">{error} <button className="secondary" onClick={() => refresh(r=>r+1)}>Tekrar dene</button></p> :
      !cards ? <p aria-busy="true">Skor kartları yükleniyor…</p> : <>
      <section className="panel report-summary reveal" style={delay(130)} aria-label="Performans özeti">
        <div><span>Ortalama puan</span><strong>{score(summary.average)} <small>/ 100</small></strong>
          <progress aria-label="Ortalama puan" max={100} value={summary.average ?? 0}/></div>
        <div><span>Skor kartı</span><strong>{scope.length}</strong><small>{summary.count} puanlı kart</small></div>
        <div><span>En yüksek</span><strong>{score(summary.max)}</strong></div>
        <div><span>En düşük</span><strong>{score(summary.min)}</strong></div>
      </section>
      <div className="panel report-layout reveal" style={delay(195)}>
        <section className="report-people">
          <h2>Çalışanlar <small>({members.length})</small></h2>
          {ranked.map(({u,average,count}) => <button type="button" key={u.id} title={u.email} aria-pressed={person===u.id}
            onClick={()=>change({person:person===u.id?'':u.id})}>
            <span className="report-initials">{u.name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span>
            <span><b>{u.name}</b><small>{u.team || 'Takımsız'} · {count} kart</small></span>
            <strong>{score(average)}</strong>
          </button>)}
          {!members.length && <p className="muted">{team ? 'Bu takımda çalışan bulunamadı.' : 'Henüz operatör yok.'} <a href="#/admin/users">Kullanıcıları yönet</a></p>}
          {!team && groups.has('unassigned') && <button type="button" aria-pressed={person==='unassigned'}
            onClick={()=>change({person:person==='unassigned'?'':'unassigned'})}><span><b>Atanmamış</b><small>Çalışan bilgisi olmayan kartlar</small></span>
            <strong>{groups.get('unassigned')!.length} kart</strong></button>}
        </section>
        <section className="report-list">
          <div className="panel-top"><h2>{title} · Skor kartları</h2>
            <select aria-label="Sıralama" value={sort} onChange={e=>change({sort:e.target.value})}>
              <option value="recent">En yeni</option><option value="high">En yüksek puan</option><option value="low">En düşük puan</option>
            </select>
          </div>
          {!scope.length ? <p className="empty">Bu seçim için yayınlanmış skor kartı yok.</p> :
          <div className="report-rows" key={team+person+sort}>{scope.map(c => <a className="report-row" key={c.callId}
            href={'#/calls/'+encodeURIComponent(c.callId)+'/scorecard?'+query}>
            <span className="report-score" data-tone={scoreTone(c.overallScore)}>{score(c.overallScore)}</span>
            <span><b>{c.fileName}</b><small>{byId.get(c.representativeId || '')?.name || c.representativeName || 'Atanmamış'} · {types[c.callType || ''] || c.callType || 'Tür belirtilmedi'}</small>
              <small>{dateTime.format(new Date(c.uploadedAt))}{c.productId ? ' · '+c.productId : ''}</small></span>
            <span className="report-open"><span>Dinle</span> ›</span>
          </a>)}</div>}
          {waiting > 0 && <p className="muted report-note"><a href="#/calls">{waiting} kart yayınlanmayı bekliyor</a>, yayınlanınca burada sayılır.</p>}
          <p className="muted report-note">Yükleme tarihine göre filtrelenir. Yalnızca yayınlanan kartlar sayılır.</p>
        </section>
      </div>
    </>}
  </div>;
}
