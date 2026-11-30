import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import {
  fetchCompanies,
  fetchCompanyDetail,
  type CompanyDetail,
  type CompanySummary,
  type DemoOverride,
} from './companies';
import { Icon } from './Icon';

const dateTimeFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateOnlyFormat = new Intl.DateTimeFormat('tr-TR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;

function formatDate(iso: string, withTime = false): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return (withTime ? dateTimeFormat : dateOnlyFormat).format(parsed);
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="state-box" role="status" aria-live="polite" aria-busy="true">
      <div className="skeleton-list" aria-hidden="true">
        <div className="skeleton-row" />
        <div className="skeleton-row" />
        <div className="skeleton-row" />
      </div>
      <p className="muted">{label}</p>
    </div>
  );
}

function ErrorState({
  title,
  message,
  onRetry,
  backHref,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  backHref?: string;
}) {
  return (
    <div className="state-box state-error" role="alert">
      <div className="state-icon">
        <Icon name="alert" />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      <div className="state-actions">
        <button type="button" className="primary" onClick={onRetry}>
          <Icon name="refresh" />
          Tekrar dene
        </button>
        {backHref ? (
          <a className="secondary" href={backHref}>
            <Icon name="arrowLeft" />
            Şirket listesine dön
          </a>
        ) : null}
      </div>
    </div>
  );
}

export function SuperAdminCompanyList({
  initialOverride = null,
  onClearOverride,
}: {
  initialOverride?: DemoOverride;
  onClearOverride?: () => void;
}) {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [override, setOverride] = useState<DemoOverride>(initialOverride);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setOverride(initialOverride);
  }, [initialOverride]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    fetchCompanies({ signal: controller.signal, demoOverride: override })
      .then(list => {
        setCompanies(list);
        setStatus('ready');
      })
      .catch(cause => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Şirketler yüklenemedi.');
        setStatus('error');
      });
    return () => controller.abort();
  }, [override, reloadKey]);

  const handleRetry = useCallback(() => {
    if (override) {
      setOverride(null);
      onClearOverride?.();
    } else {
      setReloadKey(count => count + 1);
    }
  }, [override, onClearOverride]);

  const needle = query.trim().toLocaleLowerCase('tr-TR');
  const filtered = companies.filter(item => {
    if (!needle) return true;
    const haystack = [
      item.name,
      item.admin?.fullName ?? '',
      item.admin?.email ?? '',
    ]
      .join(' ')
      .toLocaleLowerCase('tr-TR');
    return haystack.includes(needle);
  });

  const totalUsers = companies.reduce((sum, item) => sum + item.userCount, 0);
  const activeAdmins = companies.filter(item => item.admin !== null).length;

  return (
    <>
      <div className="heading reveal">
        <h1>Kayıtlı Şirketler</h1>
        <p>Platforma kayıtlı şirketleri, şirket yöneticilerini ve hesap özetlerini görüntüleyin.</p>
      </div>

      <section className="metrics" aria-label="Platform şirket özeti">
        <div className="metric metric-static reveal" style={delay(0)}>
          <span className="tile"><Icon name="building" /></span>
          <span>
            <span className="metric-label">Kayıtlı şirket</span>
            <strong>{status === 'loading' ? '—' : companies.length}</strong>
          </span>
        </div>
        <div className="metric metric-static reveal" style={delay(65)}>
          <span className="tile"><Icon name="users" /></span>
          <span>
            <span className="metric-label">Toplam kullanıcı</span>
            <strong>{status === 'loading' ? '—' : totalUsers}</strong>
          </span>
        </div>
        <div className="metric metric-static reveal" style={delay(130)}>
          <span className="tile"><Icon name="user" /></span>
          <span>
            <span className="metric-label">Şirket yöneticisi</span>
            <strong>{status === 'loading' ? '—' : activeAdmins}</strong>
          </span>
        </div>
      </section>

      <section className="panel reveal" style={delay(160)}>
        <div className="panel-top">
          <h2>
            Şirket listesi{' '}
            {status === 'ready' ? <span className="directory-count">({filtered.length})</span> : null}
          </h2>
          <button
            type="button"
            className="secondary"
            onClick={handleRetry}
            disabled={status === 'loading'}
          >
            <Icon name="refresh" />
            Yenile
          </button>
        </div>

        <div className="filterbar">
          <input
            id="company-search"
            type="search"
            placeholder="Şirket adı, yönetici adı veya e-posta ara"
            aria-label="Şirket ara"
            value={query}
            onChange={event => setQuery(event.target.value)}
            disabled={status === 'loading'}
          />
        </div>

        {status === 'loading' ? (
          <LoadingState label="Kayıtlı şirketler yükleniyor..." />
        ) : status === 'error' ? (
          <ErrorState
            title="Şirketler yüklenemedi"
            message={error}
            onRetry={handleRetry}
          />
        ) : companies.length === 0 ? (
          <div className="state-box" role="status">
            <div className="state-icon">
              <Icon name="building" />
            </div>
            <h3>Henüz kayıtlı şirket yok</h3>
            <p className="muted">
              Yeni bir şirket kaydı tamamlandığında burada listelenecektir.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="state-box" role="status">
            <h3>Eşleşen şirket bulunamadı</h3>
            <p className="muted">“{query}” aramasına uygun şirket kaydı yok.</p>
            <div className="state-actions">
              <button type="button" className="secondary" onClick={() => setQuery('')}>
                Aramayı temizle
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="table-wrap company-table-desktop" tabIndex={0} aria-label="Kayıtlı şirketler tablosu">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Şirket adı</th>
                    <th scope="col">Şirket yöneticisi</th>
                    <th scope="col">Yönetici e-postası</th>
                    <th scope="col">Kullanıcı</th>
                    <th scope="col">Oluşturulma tarihi</th>
                    <th scope="col" className="actions"><span className="sr">İşlemler</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(item => (
                    <tr
                      key={item.id}
                      className="clickable-row"
                      onClick={() => {
                        location.hash = `/super-admin/companies/${encodeURIComponent(item.id)}`;
                      }}
                    >
                      <td>
                        <span className="person">
                          <span className="avatar"><Icon name="building" /></span>
                          <a
                            className="company-link"
                            href={`#/super-admin/companies/${encodeURIComponent(item.id)}`}
                            onClick={event => event.stopPropagation()}
                          >
                            {item.name}
                          </a>
                        </span>
                      </td>
                      <td>{item.admin?.fullName ?? 'Atanmamış'}</td>
                      <td className="muted">{item.admin?.email ?? '—'}</td>
                      <td>{item.userCount}</td>
                      <td>{formatDate(item.createdAt)}</td>
                      <td className="actions">
                        <a
                          className="secondary compact-button"
                          href={`#/super-admin/companies/${encodeURIComponent(item.id)}`}
                          onClick={event => event.stopPropagation()}
                        >
                          Detay
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="company-cards-mobile" aria-label="Kayıtlı şirket kartları">
              {filtered.map(item => (
                <article key={item.id} className="company-card">
                  <div className="company-card-top">
                    <span className="person">
                      <span className="avatar"><Icon name="building" /></span>
                      <span>
                        <strong>{item.name}</strong>
                        <small className="account-email">{formatDate(item.createdAt)}</small>
                      </span>
                    </span>
                    <span className="role" data-role="Company Admin">{item.userCount} kullanıcı</span>
                  </div>
                  <dl className="company-card-meta">
                    <div>
                      <dt>Şirket yöneticisi</dt>
                      <dd>{item.admin?.fullName ?? 'Atanmamış'}</dd>
                    </div>
                    <div>
                      <dt>Yönetici e-postası</dt>
                      <dd>{item.admin?.email ?? '—'}</dd>
                    </div>
                  </dl>
                  <a
                    className="secondary company-card-action"
                    href={`#/super-admin/companies/${encodeURIComponent(item.id)}`}
                  >
                    Şirket detaylarını görüntüle
                  </a>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

export function SuperAdminCompanyDetail({
  companyId,
  initialOverride = null,
  onClearOverride,
}: {
  companyId: string;
  initialOverride?: DemoOverride;
  onClearOverride?: () => void;
}) {
  const [detail, setDetail] = useState<CompanyDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [override, setOverride] = useState<DemoOverride>(initialOverride);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setOverride(initialOverride);
  }, [initialOverride, companyId]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus('loading');
    setError('');
    setDetail(null);
    fetchCompanyDetail(companyId, { signal: controller.signal, demoOverride: override })
      .then(record => {
        setDetail(record);
        setStatus('ready');
      })
      .catch(cause => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setError(cause instanceof Error ? cause.message : 'Şirket detayları yüklenemedi.');
        setStatus('error');
      });
    return () => controller.abort();
  }, [companyId, override, reloadKey]);

  const handleRetry = useCallback(() => {
    if (override) {
      setOverride(null);
      onClearOverride?.();
    } else {
      setReloadKey(count => count + 1);
    }
  }, [override, onClearOverride]);

  if (status === 'loading') {
    return (
      <>
        <div className="back-bar">
          <a className="secondary" href="#/super-admin/companies">
            <Icon name="arrowLeft" />
            Şirket listesine dön
          </a>
        </div>
        <section className="panel reveal">
          <LoadingState label="Şirket detayları yükleniyor..." />
        </section>
      </>
    );
  }

  if (status === 'error' || !detail) {
    return (
      <>
        <div className="back-bar">
          <a className="secondary" href="#/super-admin/companies">
            <Icon name="arrowLeft" />
            Şirket listesine dön
          </a>
        </div>
        <section className="panel reveal">
          <ErrorState
            title="Şirket bilgisi açılamadı"
            message={error || 'Şirket bulunamadı.'}
            onRetry={handleRetry}
            backHref="#/super-admin/companies"
          />
        </section>
      </>
    );
  }

  const activeUsers = detail.users.filter(user => user.isActive).length;
  const hrCount = detail.users.filter(user => user.role === 'HR').length;
  const operatorCount = detail.users.filter(user => user.role === 'Operator').length;

  return (
    <>
      <div className="back-bar">
        <a className="secondary" href="#/super-admin/companies">
          <Icon name="arrowLeft" />
          Şirket listesine dön
        </a>
      </div>

      <div className="heading reveal">
        <h1>{detail.name}</h1>
        <p>Şirket kaydı, yönetici bilgileri ve hesap dağılımı.</p>
      </div>

      <div className="detail-grid">
        <section className="panel detail-card reveal" style={delay(0)}>
          <h2>Şirket bilgileri</h2>
          <dl>
            <div>
              <dt>Şirket adı</dt>
              <dd>{detail.name}</dd>
            </div>
            <div>
              <dt>Şirket kimliği</dt>
              <dd><code>{detail.id}</code></dd>
            </div>
            <div>
              <dt>Oluşturulma tarihi</dt>
              <dd>{formatDate(detail.createdAt, true)}</dd>
            </div>
            <div>
              <dt>Son güncelleme</dt>
              <dd>{formatDate(detail.updatedAt, true)}</dd>
            </div>
            <div>
              <dt>Kullanıcı özeti</dt>
              <dd>
                {detail.userCount} toplam · {activeUsers} aktif ({hrCount} HR, {operatorCount} Operator)
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel detail-card reveal" style={delay(80)}>
          <h2>Şirket yöneticisi</h2>
          {detail.admin ? (
            <dl>
              <div>
                <dt>Ad soyad</dt>
                <dd>{detail.admin.fullName}</dd>
              </div>
              <div>
                <dt>E-posta</dt>
                <dd>{detail.admin.email}</dd>
              </div>
              <div>
                <dt>Rol</dt>
                <dd><span className="role" data-role="Company Admin">Company Admin</span></dd>
              </div>
              <div>
                <dt>Hesap açılış tarihi</dt>
                <dd>{formatDate(detail.admin.createdAt, true)}</dd>
              </div>
            </dl>
          ) : (
            <p className="empty">Bu şirkete atanmış bir Company Admin bulunmuyor.</p>
          )}
        </section>
      </div>

      <section className="panel reveal" style={delay(140)}>
        <div className="panel-top">
          <h2>
            Şirket hesapları <span className="directory-count">({detail.users.length})</span>
          </h2>
        </div>

        {detail.users.length === 0 ? (
          <p className="empty">Bu şirkete ait kayıtlı kullanıcı bulunmuyor.</p>
        ) : (
          <div className="table-wrap" tabIndex={0} aria-label="Şirket hesapları tablosu">
            <table>
              <thead>
                <tr>
                  <th scope="col">Kullanıcı</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Durum</th>
                  <th scope="col">Eklenme tarihi</th>
                </tr>
              </thead>
              <tbody>
                {detail.users.map(user => (
                  <tr key={user.id}>
                    <td>
                      <span className="person">
                        <span className="avatar"><Icon name="user" /></span>
                        <span>
                          {user.fullName}
                          <small className="account-email">{user.email}</small>
                        </span>
                      </span>
                    </td>
                    <td><span className="role" data-role={user.role}>{user.role}</span></td>
                    <td>{user.isActive ? 'Aktif' : 'Pasif'}</td>
                    <td>{formatDate(user.createdAt, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
