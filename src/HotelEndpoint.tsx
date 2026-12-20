import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch } from './api';

type CompanySummary = { id: string; name: string };
type HotelEndpoint = { company_id: string; base_url: string | null; has_token: boolean };

export function HotelEndpointPage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [listError, setListError] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [token, setToken] = useState('');
  const [hasToken, setHasToken] = useState(false);
  const [formStatus, setFormStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setListStatus('loading');
    setListError('');
    apiFetch<CompanySummary[]>('/companies', { signal: controller.signal })
      .then(list => {
        setCompanies(list);
        setCompanyId(current => current || list[0]?.id || '');
        setListStatus('ready');
      })
      .catch(cause => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setListError(cause instanceof Error ? cause.message : 'Şirketler yüklenemedi.');
        setListStatus('error');
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    if (!companyId) return;
    const controller = new AbortController();
    setFormStatus('loading');
    setFormError('');
    setNotice('');
    setToken('');
    apiFetch<HotelEndpoint>(`/companies/${companyId}/hotel`, { signal: controller.signal })
      .then(endpoint => {
        setBaseUrl(endpoint.base_url ?? '');
        setHasToken(endpoint.has_token);
        setFormStatus('idle');
      })
      .catch(cause => {
        if (cause instanceof DOMException && cause.name === 'AbortError') return;
        setFormError(cause instanceof Error ? cause.message : 'Otel adresi yüklenemedi.');
        setFormStatus('error');
      });
    return () => controller.abort();
  }, [companyId, reloadKey]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!companyId) return;
    setSaving(true);
    setFormError('');
    setNotice('');
    const body: { base_url: string; api_token?: string } = { base_url: baseUrl.trim() };
    if (token.trim()) body.api_token = token.trim();
    try {
      const saved = await apiFetch<HotelEndpoint>(`/companies/${companyId}/hotel`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      setBaseUrl(saved.base_url ?? '');
      setHasToken(saved.has_token);
      setToken('');
      setNotice('Sözleşme adresi kaydedildi.');
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Kayıt başarısız.');
    } finally {
      setSaving(false);
    }
  }

  if (listStatus === 'loading') return <p className="empty">Şirketler yükleniyor…</p>;
  if (listStatus === 'error') return <div className="panel">
    <p className="message" role="alert">{listError}</p>
    <button type="button" className="secondary" onClick={() => setReloadKey(count => count + 1)}>Yeniden dene</button>
  </div>;
  if (!companies.length) return <p className="empty">Kayıtlı şirket yok.</p>;

  return <section className="panel reveal">
    <div className="panel-top"><h2>Şirket sözleşme adresi</h2></div>
    <form className="stack-form" onSubmit={save}>
      <label>Şirket
        <select aria-label="Şirket" value={companyId} onChange={event => setCompanyId(event.target.value)}>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select>
      </label>
      {formStatus === 'loading' ? <p className="empty">Adres yükleniyor…</p> : null}
      {formStatus === 'error' ? <p className="message" role="alert">{formError}</p> : null}
      <label>Sözleşme adresi
        <input name="base_url" type="url" required placeholder="https://otel.example" value={baseUrl}
          onChange={event => setBaseUrl(event.target.value)} />
      </label>
      <p className="hint">Adres yalnızca origin olmalıdır. /v1 yolu eklenmez. {hasToken ? 'Bu şirket için bir token kayıtlı.' : 'Kayıtlı token yok.'}</p>
      <label>API token
        <input name="api_token" type="password" autoComplete="off" value={token} placeholder="Boş bırakılırsa mevcut token korunur"
          onChange={event => setToken(event.target.value)} />
      </label>
      {formError && formStatus !== 'error' ? <p className="message" role="alert">{formError}</p> : null}
      {notice ? <p className="hint" role="status">{notice}</p> : null}
      <button type="submit" className="primary" disabled={saving || formStatus === 'loading'}>{saving ? 'Kaydediliyor…' : 'Kaydet'}</button>
    </form>
  </section>;
}
