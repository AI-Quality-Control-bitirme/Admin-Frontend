import { useEffect, useState, type FormEvent } from 'react';
import { registerCompany, signIn, type Session } from './auth';

export function SignIn({ onSuccess, sessionEnded }: { onSuccess: (session: Session) => void; sessionEnded: boolean }) {
  const [registering, setRegistering] = useState(() => location.hash === '#/register');
  const [companyName, setCompanyName] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordAgain, setPasswordAgain] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    function routeChanged() {
      setRegistering(location.hash === '#/register');
      setError('');
    }
    window.addEventListener('hashchange', routeChanged);
    return () => window.removeEventListener('hashchange', routeChanged);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registering && password !== passwordAgain) {
      setError('Parolalar eşleşmiyor.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const session = registering
        ? await registerCompany({
            companyName,
            adminFullName: fullName,
            adminEmail: email,
            adminPassword: password,
          })
        : await signIn(email, password);
      onSuccess(session);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Giriş yapılamadı.');
    } finally {
      setSubmitting(false);
    }
  }
  return <main className="login-shell">
    <section className="panel login-panel reveal" aria-labelledby="login-title">
      <div className="login-intro">
        <p className="auth-eyebrow">Admin Service · Yönetim Platformu</p>
        <h1 id="login-title">{registering ? 'Şirketini kaydet' : 'Admin Service’e giriş yap'}</h1>
        <p>{registering
          ? 'Şirketini ve ilk Company Admin hesabını tek adımda oluştur.'
          : 'E-posta ve parolanla çalışma alanına eriş.'}</p>
        {sessionEnded && !registering ? <p className="message" role="status">Oturumun sona erdi. Devam etmek için yeniden giriş yap.</p> : null}
      </div>
      <form onSubmit={submit}>
        {registering ? <>
          <label>Şirket adı
            <input name="companyName" autoComplete="organization" value={companyName} required maxLength={120}
              onChange={event => { setCompanyName(event.target.value); setError(''); }} />
          </label>
          <label>Yönetici adı soyadı
            <input name="fullName" autoComplete="name" value={fullName} required maxLength={120}
              onChange={event => { setFullName(event.target.value); setError(''); }} />
          </label>
        </> : null}
        <label>E-posta
          <input name="email" type="email" autoComplete="username" value={email} required
            onChange={event => { setEmail(event.target.value); setError(''); }} />
        </label>
        <label>Parola
          <input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'}
            value={password} required minLength={registering ? 8 : 1}
            onChange={event => { setPassword(event.target.value); setError(''); }} />
        </label>
        {registering ? <label>Parola tekrar
          <input name="passwordAgain" type="password" autoComplete="new-password" value={passwordAgain}
            required minLength={8}
            onChange={event => { setPasswordAgain(event.target.value); setError(''); }} />
        </label> : null}
        {!registering && <a className="reset-link" href="#/forgot-password">Parolamı unuttum</a>}
        {error ? <p className="message" role="alert">{error}</p> : null}
        <button className="primary" type="submit" disabled={submitting}>
          {submitting ? 'Lütfen bekleyin…' : registering ? 'Şirketi ve hesabı oluştur' : 'Giriş yap'}
        </button>
      </form>
      <div className="auth-switch">
        <p>{registering ? 'Zaten hesabın var mı?' : 'Yeni bir şirket mi ekliyorsun?'}</p>
        <a className="secondary" href={registering ? '#/login' : '#/register'}>
          {registering ? 'Giriş ekranına dön' : 'Şirket kaydı oluştur'}
        </a>
      </div>
    </section>
  </main>;
}
