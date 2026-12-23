import { useState, type FormEvent } from 'react';
import { requestReset, resetPassword } from './auth';

export function PasswordRecovery({ token }: { token: string | null }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const resetting = token !== null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      if (token !== null) {
        const password = String(data.get('password'));
        if (password !== data.get('confirmation')) throw new Error('Parolalar eşleşmiyor.');
        if (new TextEncoder().encode(password).length > 72) throw new Error('Parola en fazla 72 bayt olabilir.');
        await resetPassword(token, password);
      } else {
        await requestReset(String(data.get('email')));
      }
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'İşlem tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-shell">
    <section className="panel login-panel reveal" aria-labelledby="recovery-title">
      <div className="login-intro">
        <p className="auth-eyebrow">Admin Service · Yönetim Platformu</p>
        <h1 id="recovery-title">{resetting ? 'Yeni parola belirle' : 'Parolamı unuttum'}</h1>
        {done ? <p role="status">{resetting
          ? 'Parolan güncellendi. Yeni parolanla giriş yapabilirsin.'
          : 'Bu e-posta adresi kayıtlıysa 15 dakika geçerli bir bağlantı göndereceğiz.'}</p>
          : <p>{resetting ? 'En az 8 karakter kullan.' : 'Hesabına bağlı e-posta adresini gir.'}</p>}
      </div>
      {!done && (token === '' ? <p role="alert">Bağlantı eksik. Yeni bağlantı isteyin.</p> :
        <form onSubmit={submit}>
          {resetting ? <>
            <label>Yeni parola<input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
            <label>Yeni parola tekrar<input type="password" name="confirmation" required minLength={8} autoComplete="new-password" /></label>
          </> : <label>E-posta<input type="email" name="email" required autoComplete="email" /></label>}
          {error && <p className="message" role="alert">{error}</p>}
          <button className="primary" disabled={busy} type="submit">
            {busy ? 'Lütfen bekleyin…' : resetting ? 'Parolayı güncelle' : 'Bağlantı gönder'}
          </button>
        </form>)}
      <div className="auth-switch">
        {resetting && !done && <a href="#/forgot-password">Yeni bağlantı iste</a>}
        <a className="secondary" href="#/login">Giriş ekranına dön</a>
      </div>
    </section>
  </main>;
}
