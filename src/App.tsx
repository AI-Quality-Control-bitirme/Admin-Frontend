import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Brand, Icon, type IconName } from './Icon';
import { UserEditor } from './UserEditor';
import { SignIn } from './SignIn';
import { SuperAdminCompanyDetail, SuperAdminCompanyList } from './SuperAdminCompanies';
import { SuperAdminEvaluationDetail, SuperAdminEvaluationList } from './SuperAdminEvaluations';
import { apiFetch } from './api';
import { ErrorBoundary } from './ErrorBoundary';
import { PerformanceReport } from './PerformanceReport';
import { MyCards, TeamReport } from './Reports';
import { PasswordRecovery } from './PasswordRecovery';
import { authToken, endSession, expiresAt, protectedFetch, restoreSession, sessionEnded, signOut, type Session } from './auth';
import { CallUpload } from './CallUpload';
import { CallStatusPage } from './CallStatus';
import { DraftScorecardPage } from './DraftScorecard';
import { forgetRecentCalls } from './calls';
import { EvaluationSettings } from './EvaluationSettings';
import { SharedAgentsPage } from './SharedAgents';
import { ScorecardList } from './ScorecardList';
import { assignableRoles, companyUsers, type Team, type Role, type User, type UserFields } from './users';

const pages = [
  { path: '/admin', icon: 'home', label: 'Genel Bakış' },
  { path: '/admin/users', icon: 'users', label: 'Kullanıcılar' },
  { path: '/admin/teams', icon: 'team', label: 'Takımlar' },
  { path: '/admin/evaluation', icon: 'slidersHorizontal', label: 'Değerlendirme' },
] as const;

const superAdminPages = [
  { path: '/super-admin/companies', icon: 'building', label: 'Şirketler' },
  { path: '/super-admin/agents', icon: 'list', label: 'Ajanlar' },
  { path: '/super-admin/evaluations', icon: 'clipboardCheck', label: 'AIP işlemleri' },
] as const;

const callUploadPage = { path: '/calls/new', icon: 'upload', label: 'Çağrı yükle' } as const;
const reportPage = { path: '/admin/reports', icon: 'report', label: 'Rapor' } as const;
const scorecardListPage = { path: '/calls', icon: 'clipboardCheck', label: 'Skor kartları' } as const;

const dates = new Intl.DateTimeFormat('tr-TR', { day:'numeric', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;
const userUrl = (params: Record<string, string> = {}) => {
  const query = new URLSearchParams(params).toString();
  return '#/admin/users' + (query ? '?' + query : '');
};

function Heading({ title, description }: { title: string; description: string }) {
  return <div className="heading reveal"><h1>{title}</h1><p>{description}</p></div>;
}

function NewUser({ onClick }: { onClick: () => void }) {
  return <button type="button" className="primary" onClick={onClick}><Icon name="plus" />Yeni kullanıcı</button>;
}

/** A Company Admin works for the whole company, so this account never waits for a team. */
const waitsForTeam = (user: User) => !user.team && user.role !== 'Company Admin';

function UserTable({ users, onEdit, full = false }: { users: User[]; onEdit: (user: User) => void; full?: boolean }) {
  if (!users.length) return <p className="empty">Filtrelere uygun kullanıcı bulunamadı.</p>;
  return <div className="table-wrap" tabIndex={0} aria-label="Kullanıcı tablosu">
    <table>
      <thead><tr>
        <th scope="col">Kullanıcı</th><th scope="col">Rol</th><th scope="col">Takım</th>
        {full ? <th scope="col">Durum</th> : null}
        <th scope="col">Eklenme tarihi</th><th scope="col" className="actions"><span className="sr">İşlemler</span></th>
      </tr></thead>
      <tbody>{users.map(user => <tr key={user.id}>
        <td><span className="person"><span className="avatar"><Icon name="user" /></span>
          <span>{user.name}{full ? <small className="account-email">{user.email}</small> : null}</span>
        </span></td>
        <td><span className="role" data-role={user.role}>{user.role}</span></td>
        <td>{user.team || (waitsForTeam(user) ? 'Atama bekliyor' : '—')}</td>
        {full ? <td>{user.active ? 'Aktif' : 'Pasif'}</td> : null}
        <td>{dates.format(new Date(user.date))}</td>
        <td className="actions">{user.role === 'Company Admin' ? null : <button type="button"
          className="icon-button" onClick={() => onEdit(user)} aria-label={user.name + ' düzenle'}><Icon name="dots" /></button>}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

function Counter({ value }: { value: number }) {
  const text = useRef<HTMLElement>(null);
  const current = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      current.current = value;
      if (text.current) text.current.textContent = String(value);
      return;
    }
    const start = current.current;
    const began = performance.now();
    let frame = 0;
    function count(now: number) {
      const progress = Math.max(0, Math.min(1, (now - began) / 640));
      current.current = Math.round(start + (value - start) * (1 - (1 - progress) ** 3));
      if (text.current) text.current.textContent = String(current.current);
      if (progress < 1) frame = requestAnimationFrame(count);
    }
    frame = requestAnimationFrame(count);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <strong ref={text} aria-label={String(value)}>{value}</strong>;
}

function Metric({ icon, label, value, target, index }: {
  icon: IconName; label: string; value: number; target: string; index: number;
}) {
  return <a className="metric reveal" style={delay(index * 65)} href={target}>
    <span className="tile"><Icon name={icon} /></span>
    <span><span className="metric-label">{label}</span><Counter value={value} /></span>
    <span className="mini" aria-hidden="true">{[29, 49, 73, 100].map((height, i) =>
      <i key={height} style={{ ...delay(130 + i * 85 + index * 50), '--h': height + '%',
        '--c': ['#d4e4fd','#abc8ff','#86b0fd','#4775fa'][i] } as CSSProperties} />)}</span>
  </a>;
}

type UserViewProps = { teams: string[]; users: User[]; onNew: () => void; onEdit: (user: User) => void };
function Overview({ teams, users, onNew, onEdit }: UserViewProps) {
  const activeUsers = users.filter(user => user.active);
  const assigned = activeUsers.filter(user => user.team);
  return <>
    <Heading title="Yönetici Paneli" description="Çağrı kalitesi uygulamasını yönetin." />
    <section className="metrics" aria-label="Kullanıcı ve takım özeti">
      <Metric icon="users" label="Aktif kullanıcı" value={activeUsers.length} target={userUrl({ state: 'active' })} index={0} />
      <Metric icon="team" label="Takım" value={teams.length} target="#/admin/teams" index={1} />
      <Metric icon="clock" label="Atama bekleyen" value={users.filter(waitsForTeam).length} target={userUrl({ team: 'unassigned' })} index={2} />
    </section>
    <div className="columns">
      <section className="panel reveal" style={delay(125)}>
        <div className="panel-top"><h2>Son eklenen kullanıcılar</h2><NewUser onClick={onNew} /></div>
        <UserTable users={users.slice(0, 4)} onEdit={onEdit} />
      </section>
      <section className="panel reveal" style={delay(190)}>
        <h2>Takım dağılımı</h2>
        <div className="distribution">{teams.map((team, i) => {
          const count = assigned.filter(user => user.team === team).length;
          const percentage = assigned.length ? Math.round(100 * count / assigned.length) : 0;
          return <a className="team-line" key={team} href={userUrl({ team, state: 'active' })}>
            <span className="team-name">{team} <span className="share"><b>{count}</b> (%{percentage})</span></span>
            <div className="track" aria-hidden="true"><div className="fill" style={{ ...delay(180 + i * 90), '--w': percentage + '%' } as CSSProperties} /></div>
          </a>;
        })}</div>
      </section>
    </div>
  </>;
}

function Directory({ teams, users, onNew, onEdit, params }: UserViewProps & { params: URLSearchParams }) {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [team, setTeam] = useState(params.get('team') ?? '');
  const [state, setState] = useState(params.get('state') ?? '');
  const search = useRef<HTMLInputElement>(null);
  const focusSearch = params.has('search');
  useEffect(() => { if (focusSearch) search.current?.focus(); }, [focusSearch]);
  const needle = query.trim().toLocaleLowerCase('tr-TR');
  const filtered = users.filter(user =>
    (!needle || (user.name + ' ' + user.email).toLocaleLowerCase('tr-TR').includes(needle)) &&
    (!role || user.role === role) && (!team || (team === 'unassigned' ? waitsForTeam(user) : user.team === team)) &&
    (!state || state === (user.active ? 'active' : 'inactive')));
  return <>
    <Heading title="Kullanıcılar" description="Şirket kullanıcılarını, rollerini ve takım atamalarını yönetin." />
    <section className="panel reveal">
      <div className="panel-top"><h2>Kullanıcı listesi <span className="directory-count">({filtered.length})</span></h2><NewUser onClick={onNew} /></div>
      <div className="filterbar">
        <input ref={search} id="user-search" type="search" placeholder="Ad veya e-posta ara" aria-label="Kullanıcı ara" value={query} onChange={event => setQuery(event.target.value)} />
        <select aria-label="Role göre filtrele" value={role} onChange={event => setRole(event.target.value)}>
          <option value="">Tüm roller</option>{assignableRoles.map(value => <option key={value}>{value}</option>)}
        </select>
        <select aria-label="Takıma göre filtrele" value={team} onChange={event => setTeam(event.target.value)}>
          <option value="">Tüm takımlar</option><option value="unassigned">Atama bekleyen</option>
          {teams.map(value => <option key={value}>{value}</option>)}
        </select>
        <select aria-label="Hesap durumuna göre filtrele" value={state} onChange={event => setState(event.target.value)}>
          <option value="">Tüm durumlar</option><option value="active">Aktif</option><option value="inactive">Pasif</option>
        </select>
      </div>
      <UserTable users={filtered} onEdit={onEdit} full />
    </section>
  </>;
}

function TeamPage({ users, teams, refresh }: { users: User[]; teams: string[]; refresh: () => void }) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  return <>
    <Heading title="Takımlar" description="Şirket takımlarını ve üyelerini görüntüleyin." />
    <form className="panel upload-form" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      setError('');
      setSaving(true);
      try {
        await apiFetch('/teams', { method: 'POST', body: JSON.stringify({ name: new FormData(form).get('name') }) });
        form.reset();
        refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Takım oluşturulamadı.');
      } finally { setSaving(false); }
    }}>
      <label>Takım adı<input name="name" required maxLength={100} /></label>
      <button className="primary" disabled={saving}>Takım oluştur</button>
      <p className="hint">Takıma üye eklemek için <a href={userUrl()}>Kullanıcılar</a> sayfasında kişiyi düzenleyin.</p>
      {error && <p role="alert">{error}</p>}
    </form>
    <div className="team-grid">{teams.map((team, i) => {
      const members = users.filter(user => user.team === team);
      const activeCount = members.filter(user => user.active).length;
      return <section className="panel reveal" key={team} style={delay(i * 65)}>
        <h2>{team}</h2><p>{members.length} üye · {activeCount} aktif</p>
        <a className="secondary" href={userUrl({ team })}>Üyeleri görüntüle</a>
      </section>;
    })}</div>
  </>;
}

function Toolbar({ waiting, session, onSignOut }: { waiting: number; session: Session; onSignOut: () => void }) {
  const [open, setOpen] = useState<'alerts' | 'profile' | null>(null);
  const [seen, setSeen] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const admin = session.role === 'Company Admin';
  const scopeLabel = session.role === 'Super Admin' ? 'Platform' : (session.companyName || '—');
  useEffect(() => {
    function close() { setOpen(null); }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !area.current?.contains(event.target)) close();
    }
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') close(); }
    window.addEventListener('hashchange', close);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('hashchange', close);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return <div ref={area} className="toolbar">
    <div className="tools" role="group" aria-label="Üst araç çubuğu">
      {admin ? <>
        <button type="button" className="tool" aria-label="Kullanıcı ara" onClick={() => {
          setOpen(null);
          const input = document.getElementById('user-search');
          if (input) input.focus();
          else location.hash = userUrl({ search: '1' });
        }}><Icon name="search" /></button>
        <button type="button" className={'tool' + (waiting && !seen ? ' unread' : '')} aria-label="Bildirimler" aria-expanded={open === 'alerts'}
          onClick={() => { setSeen(true); setOpen(open === 'alerts' ? null : 'alerts'); }}><Icon name="bell" /></button>
      </> : null}
      <button type="button" className="tool profile" aria-label="Hesap menüsü" aria-expanded={open === 'profile'}
        onClick={() => setOpen(open === 'profile' ? null : 'profile')}><Icon name="user" /><Icon name="down" /></button>
    </div>
    {open === 'alerts' ? <div className="popover"><h2>Bildirimler</h2>
      <p>{waiting ? `${waiting} kullanıcı takım ataması bekliyor.` : 'Bekleyen takım ataması yok.'}</p>
      {waiting ? <a className="secondary" href={userUrl({ team: 'unassigned' })} onClick={() => setOpen(null)}>Kullanıcıları görüntüle</a> : null}
    </div> : null}
    {open === 'profile' ? <div className="popover"><h2>{session.name}</h2><p>{session.role} · {scopeLabel}<br />{session.email}</p>
      <button type="button" className="secondary" onClick={onSignOut}>Çıkış yap</button>
    </div> : null}
  </div>;
}

function AccessDenied({ home }: { home: string }) {
  return <>
    <Heading title="Sayfa bulunamadı" description="Bu adres yok ya da hesabının bu ekrana yetkisi bulunmuyor." />
    <a className="secondary" href={'#' + home}>Çalışma alanına dön</a>
  </>;
}

/** The id in an address, or null when the address is broken. */
function idFrom(part: string): string | null {
  try {
    return decodeURIComponent(part);
  } catch {
    return null;
  }
}

function OperatorPage({ team, session }: { team: string; session: Session }) {
  return <>
    <Heading title="Hesabım" description="Kendi hesap ve takım bilgilerini görüntüle." />
    <section className="panel profile-panel reveal">
      <h2>{session.name}</h2>
      <dl>
        <div><dt>E-posta</dt><dd>{session.email}</dd></div>
        <div><dt>Rol</dt><dd>{session.role}</dd></div>
        <div><dt>Takım</dt><dd>{team}</dd></div>
        <div><dt>Şirket</dt><dd>{session.companyName || '—'}</dd></div>
      </dl>
    </section>
    <MyCards />
  </>;
}

const roleHome: Record<Role, string> = {
  'Super Admin': '/super-admin/companies',
  'Company Admin': '/admin',
  'Kalite Analisti': '/hr',
  Temsilci: '/operator',
};

function Workspace({ session, onSignOut }: { session: Session; onSignOut: () => void }) {
  const [hash, setHash] = useState(() => location.hash);
  const [users, setUsers] = useState<User[]>([]);
  const [groups, setGroups] = useState<Team[]>([]);
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState('');
  // The first answer of the directory arrived. Until then nobody knows who has a team.
  const [loaded, setLoaded] = useState(false);
  const teams = groups.map(team => team.name);
  const refresh = () => setRevision(value => value + 1);
  const [editor, setEditor] = useState<User | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const home = roleHome[session.role];
  const admin = session.role === 'Company Admin';
  const superAdmin = session.role === 'Super Admin';
  useEffect(() => {
    if (superAdmin) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadError('');
    const request = admin ? companyUsers.list(signal)
      : apiFetch<Team[]>('/teams', { signal }).then(teams => ({ teams, users: [] }));
    request.then(result => {
      if (!signal.aborted) {
        setGroups(result.teams);
        setUsers(result.users);
        setLoaded(true);
      }
    }).catch(error => { if (!signal.aborted) setLoadError(error.message); });
    return () => controller.abort();
  }, [admin, superAdmin, revision, hash]);

  const canManageCalls = admin || session.role === 'Kalite Analisti';

  useEffect(() => {
    function change() {
      setHash(location.hash);
      setEditor(null);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3800);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const [rawPath, query] = hash.slice(1).split('?');
  const path = !rawPath || rawPath === '/login' || rawPath === '/register' ? home : rawPath;
  const searchParams = new URLSearchParams(query);
  const isSuperAdminRoute =
    path === '/super-admin' ||
    path === '/super-admin/companies' ||
    path.startsWith('/super-admin/companies/') ||
    path === '/super-admin/agents' ||
    path === '/super-admin/evaluations' ||
    path.startsWith('/super-admin/evaluations/');

  useEffect(() => {
    if (isSuperAdminRoute && !superAdmin) {
      location.replace('#' + home);
      setHash('#' + home);
      setNotice('Bu sayfa yalnızca Super Admin kullanıcılarına açıktır.');
    } else if (superAdmin && path === '/super-admin') {
      location.replace('#/super-admin/companies');
      setHash('#/super-admin/companies');
    }
  }, [isSuperAdminRoute, superAdmin, home, path]);

  const allowedPages: ReadonlyArray<{ path: string; icon: IconName; label: string }> = superAdmin
    ? superAdminPages
    : admin
      ? [...pages, scorecardListPage, reportPage, callUploadPage]
      : session.role === 'Kalite Analisti'
        ? [{ path: home, icon: 'home', label: 'Takımlar' }, scorecardListPage, callUploadPage]
        : [{ path: home, icon: 'home', label: 'Hesabım' }];

  const superAdminCompanyId =
    superAdmin && path.startsWith('/super-admin/companies/')
      ? idFrom(path.slice('/super-admin/companies/'.length))
      : null;
  const superAdminEvaluationId =
    superAdmin && path.startsWith('/super-admin/evaluations/')
      ? idFrom(path.slice('/super-admin/evaluations/'.length))
      : null;

  const callScorecardMatch = canManageCalls && path.startsWith('/calls/') && path.endsWith('/scorecard');
  const callScorecardId = callScorecardMatch
    ? idFrom(path.slice('/calls/'.length).replace(/\/scorecard$/, ''))
    : null;
  const callId =
    canManageCalls && path.startsWith('/calls/') && path !== callUploadPage.path && !callScorecardMatch
      ? idFrom(path.slice('/calls/'.length))
      : null;

  const allowed =
    allowedPages.some(page => page.path === path) ||
    Boolean(superAdmin && (path === '/super-admin' || superAdminCompanyId || superAdminEvaluationId)) ||
    Boolean(callId) ||
    Boolean(callScorecardId) ||
    (canManageCalls && path === scorecardListPage.path);

  const viewProps: UserViewProps = { teams, users, onNew: () => setEditor('new'), onEdit: setEditor };
  async function save(fields: UserFields, id?: string) {
    if (!admin) return;
    await companyUsers.save(fields, groups, id);
    refresh();
    setEditor(null);
    setNotice(id ? 'Kullanıcı güncellendi.' : 'Yeni kullanıcı eklendi.');
  }

  let content;
  if (isSuperAdminRoute && !superAdmin) content = <AccessDenied home={home} />;
  else if (!allowed) content = <AccessDenied home={home} />;
  else if (path === '/super-admin/agents') content = <>
    <Heading title="Değerlendirme ajanları" description="Bütün şirketlerin kullandığı prompt ve kriterleri yönetin." />
    <SharedAgentsPage />
  </>;
  else if (path === '/super-admin/evaluations') content = <SuperAdminEvaluationList />;
  else if (superAdmin && superAdminEvaluationId) {
    content = <SuperAdminEvaluationDetail callId={superAdminEvaluationId} />;
  } else if (path === '/admin/evaluation') content = <>
    <Heading title="Değerlendirme" description="Şirketinin ajanlarını, kriterlerini ve kurallarını yönetin." />
    <EvaluationSettings />
  </>;
  else if (superAdmin && superAdminCompanyId) {
    content = <SuperAdminCompanyDetail companyId={superAdminCompanyId} />;
  } else if (superAdmin) content = <SuperAdminCompanyList />;
  else if (path === callUploadPage.path) content = <CallUpload />;
  else if (loaded && admin && path === reportPage.path) content = <PerformanceReport users={users} teams={groups} params={searchParams} />;
  else if (path === scorecardListPage.path) content = <ScorecardList />;
  else if (callScorecardId) content = <DraftScorecardPage key={callScorecardId} callId={callScorecardId} backHref={admin && searchParams.has('report') ? '#/admin/reports?' + searchParams.toString() : '#/calls'} canEdit={canManageCalls} canPublish={canManageCalls} />;
  else if (callId) content = <CallStatusPage key={callId} callId={callId} canEditSpeakers={canManageCalls} />;
  else if (path === '/operator') {
    content = <OperatorPage team={loaded ? teams[0] || 'Atama bekliyor' : '—'} session={session} />;
  } else if (!loaded) content = loadError ? null : <p className="empty">Yükleniyor…</p>;
  else if (path === '/hr') content = <>
    <Heading title="Takımlar" description="Takımının yayınlanan çağrılarını ve ortalama puanını görüntüle." />
    <TeamReport key={groups[0]?.id} team={groups[0]} />
  </>;
  else if (path === '/admin/users') content = <Directory key={hash} params={searchParams} {...viewProps} />;
  else if (path === '/admin/teams') content = <TeamPage teams={teams} users={users} refresh={refresh} />;
  else content = <Overview {...viewProps} />;

  return <>
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Çalışma alanı menüsü">
        {allowedPages.map(page => {
          const isCurrent =
            path === page.path ||
            (page.path === '/super-admin/companies' && (path === '/super-admin/companies' || Boolean(superAdminCompanyId))) ||
            (page.path === '/super-admin/evaluations' && (path === '/super-admin/evaluations' || Boolean(superAdminEvaluationId))) ||
            (page.path === scorecardListPage.path && Boolean(callScorecardId)) ||
            (page.path === callUploadPage.path && Boolean(callId));
          return (
            <a key={page.path} href={'#' + page.path} aria-current={isCurrent ? 'page' : undefined}>
              <Icon name={page.icon} />
              {page.label}
            </a>
          );
        })}
      </nav>
    </aside>
    <main className="workspace">
      <Toolbar waiting={users.filter(waitsForTeam).length} session={session} onSignOut={onSignOut} />
      <div className="route-content">{loadError && <p role="alert">{loadError} <button onClick={refresh}>Tekrar dene</button></p>}<ErrorBoundary key={path}>{content}</ErrorBoundary></div>
    </main>
    {admin && editor ? <UserEditor teams={teams} user={editor === 'new' ? null : editor} onClose={() => setEditor(null)} onSave={save} /> : null}
    <div className="toast" role="status" aria-live="polite">{notice}</div>
  </>;
}

function recoveryRoute() {
  const [path, query] = location.hash.split('?');
  if (path === '#/forgot-password') return { token: null };
  if (path === '#/reset-password') return { token: new URLSearchParams(query).get('token') ?? '' };
  return null;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);
  const [recovery, setRecovery] = useState(recoveryRoute);
  // The page on which the session ended, but not on a logout.
  const [endedOn, setEndedOn] = useState<string | null>(null);
  const lastAccount = useRef('');

  useEffect(() => {
    let pending: AbortController | undefined;
    function close() {
      pending?.abort();
      forgetRecentCalls();
      setSession(null);
      setChecking(false);
      setRecovery(null);
      if (location.hash !== '#/login') setEndedOn(location.hash);
      location.replace('#/login');
    }
    function check() {
      pending?.abort();
      const route = recoveryRoute();
      if (route) {
        signOut();
        forgetRecentCalls();
        setSession(null);
        setRecovery(route);
        setChecking(false);
        if (route.token !== null) history.replaceState(null, '', '#/reset-password');
        return;
      }
      setRecovery(null);
      if (!authToken() || expiresAt() <= Date.now()) {
        if (authToken()) setEndedOn(location.hash);
        signOut();
        forgetRecentCalls();
        setSession(null);
        setChecking(false);
        if (location.hash !== '#/register' && location.hash !== '#/login') location.replace('#/login');
        return;
      }
      const controller = new AbortController();
      pending = controller;
      setChecking(true);
      restoreSession(controller.signal).then(account => {
        if (controller.signal.aborted) return;
        setSession(account);
        setChecking(false);
      }).catch(() => {
        if (!controller.signal.aborted) endSession();
      });
    }
    function navigate() {
      if (recoveryRoute() || !authToken()) check();
      else if (expiresAt() <= Date.now()) endSession();
    }
    function resume(event: PageTransitionEvent) {
      if (event.persisted) check();
    }
    window.addEventListener(sessionEnded, close);
    window.addEventListener('hashchange', navigate);
    window.addEventListener('pageshow', resume);
    check();
    return () => {
      pending?.abort();
      window.removeEventListener(sessionEnded, close);
      window.removeEventListener('hashchange', navigate);
      window.removeEventListener('pageshow', resume);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    lastAccount.current = session.id;
    function checkExpiry() {
      if (expiresAt() <= Date.now()) {
        endSession();
        return;
      }
      // A reset in a different tab revokes this token before its local expiry.
      // A network outage alone is not evidence of revocation.
      void protectedFetch('/auth/session', { cache: 'no-store' }).catch(() => undefined);
    }
    const timer = window.setTimeout(endSession, Math.max(0, expiresAt() - Date.now()));
    window.addEventListener('focus', checkExpiry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', checkExpiry);
    };
  }, [session]);

  if (checking) return <main className="login-shell" role="status">Oturum doğrulanıyor…</main>;
  if (recovery) return <PasswordRecovery key={recovery.token ?? 'request'} token={recovery.token} />;
  if (!session) return <SignIn sessionEnded={endedOn !== null} onSuccess={account => {
    // Another person must not land on the page of the last one.
    location.replace(endedOn && account.id === lastAccount.current ? endedOn : '#' + roleHome[account.role]);
    setEndedOn(null);
    setSession(account);
  }} />;
  return <Workspace session={session} onSignOut={() => { endSession(); setEndedOn(null); }} />;
}
