import { apiFetch } from './api';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon } from './Icon';
import {
  maxUploadMb,
  recentCalls,
  rememberCall,
  productIdPattern,
  uploadCall,
  validateAudioFile,
  type CallMetadata,
  type CallStatus,
  type RecentCall,
} from './calls';

const dates = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Today in the time zone of the user, as a date input wants it. */
function today(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

function emptyMetadata(): CallMetadata {
  return { representativeId: '', productId: '', callDate: today(), externalCallId: '', callerNumber: '', calleeNumber: '' };
}

export function statusUrl(callId: string): string {
  return `#/calls/${encodeURIComponent(callId)}`;
}

export function CallUpload() {
  const [reps, setReps] = useState<{ id: string; full_name: string }[]>([]);
  const [repError, setRepError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<typeof reps>('/representatives', { signal: controller.signal })
      .then(rows => {
        setReps(rows);
        if (!rows.length) setRepError('Aktif temsilci bulunamadı.');
      }).catch(error => { if (!controller.signal.aborted) setRepError(error.message); });
    return () => controller.abort();
  }, []);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [metadata, setMetadata] = useState(emptyMetadata);
  const [submitError, setSubmitError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<CallStatus | null>(null);
  const [recent, setRecent] = useState<RecentCall[]>(recentCalls);
  const input = useRef<HTMLInputElement>(null);

  function choose(next: File | null) {
    setFile(next);
    setSubmitError('');
    setFileError(next ? validateAudioFile(next) ?? '' : '');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = validateAudioFile(file);
    if (problem || !file) {
      setFileError(problem ?? '');
      input.current?.focus();
      return;
    }
    if (!metadata.representativeId) {
      setSubmitError('Temsilci seçin.');
      return;
    }
    const productId = metadata.productId.trim().toUpperCase();
    if (!productIdPattern.test(productId)) {
      setSubmitError('Ürün kodunu yazın. Örnek: IST-NYE veya KAZ-SUP.');
      return;
    }
    setUploading(true);
    setSubmitError('');
    try {
      const status = await uploadCall(file, metadata);
      setRecent(rememberCall(status));
      setUploaded(status);
      setFile(null);
      setMetadata(emptyMetadata());
      if (input.current) input.current.value = '';
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Yükleme tamamlanamadı.');
    } finally {
      setUploading(false);
    }
  }

  const field = (key: keyof CallMetadata) => ({
    value: metadata[key],
    onChange: (event: { target: { value: string } }) => setMetadata(current => ({ ...current, [key]: event.target.value })),
  });

  return <>
    <div className="heading reveal">
      <h1>Çağrı yükle</h1>
      <p>Çağrı kaydını yükleyin ve transkript işlemini buradan izleyin.</p>
    </div>
    <div className="call-layout">
      <section className="panel reveal" aria-labelledby="upload-title">
        <h2 id="upload-title">Ses kaydı</h2>
        <form className="upload-form" onSubmit={submit} noValidate>
          <label>Temsilci
            <select required disabled={uploading} {...field('representativeId')}>
              <option value="">Temsilci seçin</option>
              {reps.map(rep => <option key={rep.id} value={rep.id}>{rep.full_name}</option>)}
            </select>
          </label>
          {repError && <p role="alert">{repError}</p>}
          <label>Ürün kodu
            <input
              required
              maxLength={32}
              placeholder="IST-NYE"
              autoCapitalize="characters"
              spellCheck={false}
              disabled={uploading}
              {...field('productId')}
            />
          </label>
          <label>
            Ses dosyası
            <input
              ref={input}
              type="file"
              accept=".mp3,.wav"
              aria-invalid={fileError ? true : undefined}
              aria-describedby={fileError ? 'audio-error' : 'audio-hint'}
              onChange={event => choose(event.target.files?.[0] ?? null)}
            />
          </label>
          {fileError
            ? <p id="audio-error" className="message" role="alert">{fileError}</p>
            : <p id="audio-hint" className="hint">MP3 veya WAV, en fazla {maxUploadMb} MB.</p>}
          <label>Çağrı tarihi
            <input type="date" max={today()} disabled={uploading} aria-describedby="call-date-hint" {...field('callDate')} />
          </label>
          <p id="call-date-hint" className="hint">Kaydın yapıldığı gün. Bilmiyorsanız boş bırakın.</p>
          <div className="metadata-grid">
            <label>Harici çağrı no <input maxLength={255} placeholder="pbx-42" {...field('externalCallId')} /></label>
            <label>Arayan numara <input maxLength={64} inputMode="tel" placeholder="+90 555 123 45 67" {...field('callerNumber')} /></label>
            <label>Aranan numara <input maxLength={64} inputMode="tel" placeholder="+90 232 123 45 67" {...field('calleeNumber')} /></label>
          </div>
          {submitError ? <p className="message" role="alert">{submitError}</p> : null}
          <div className="form-actions">
            <button type="submit" className="primary" disabled={uploading || Boolean(fileError)}>
              <Icon name="upload" />{uploading ? 'Yükleniyor…' : 'Yükle'}
            </button>
          </div>
        </form>
      </section>
      {uploaded ? <section className="panel reveal upload-result" aria-labelledby="result-title" role="status">
        <div className="result-top"><span className="state-icon"><Icon name="check" /></span>
          <h2 id="result-title">Kayıt yüklendi</h2></div>
        <p className="muted">{uploaded.fileName} transkript işlemi için sıraya alındı.</p>
        <dl className="id-list">
          <div><dt>Temsilci</dt><dd>{uploaded.representativeName}</dd></div>
          <div><dt>Ürün kodu</dt><dd><code>{uploaded.productId}</code></dd></div>
          <div><dt>Çağrı ID</dt><dd><code>{uploaded.callId}</code></dd></div>
          <div><dt>Correlation ID</dt><dd><code>{uploaded.correlationId}</code></dd></div>
        </dl>
        <a className="primary" href={statusUrl(uploaded.callId)}>İşlem durumunu izle</a>
      </section> : null}
    </div>
    {recent.length ? <section className="panel reveal recent-calls" aria-labelledby="recent-title">
      <h2 id="recent-title">Bu oturumdaki yüklemeler</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">Dosya</th><th scope="col">Yüklenme</th><th scope="col">Correlation ID</th><th scope="col" className="actions"><span className="sr">Durum</span></th></tr></thead>
          <tbody>{recent.map(item => <tr key={item.callId}>
            <td>{item.fileName} · {item.representativeName ?? "—"}</td>
            <td>{dates.format(new Date(item.uploadedAt))}</td>
            <td><code>{item.correlationId}</code></td>
            <td className="actions"><a className="secondary compact-button" href={statusUrl(item.callId)}>Durum</a></td>
          </tr>)}</tbody>
        </table>
      </div>
    </section> : null}
  </>;
}
