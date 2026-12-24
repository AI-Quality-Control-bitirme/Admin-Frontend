import { beforeEach, expect, it, vi } from 'vitest';
import { apiFetch } from './api';
import { registerCompany, resetPassword, signIn } from './auth';
import { fetchCallStatus, isTransient, uploadCall } from './calls';

beforeEach(() => sessionStorage.setItem('rezona-auth-token', 'session'));

const answer = (status: number, body: unknown) =>
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json(body, { status }));

it.each([
  [403, 'Insufficient permissions', 'Bu işlem için yetkiniz yok.'],
  [404, 'User not found', 'Kayıt bulunamadı.'],
  [409, 'Some new conflict', 'Bu kayıt siz açtıktan sonra değişti. Sayfayı yenileyin.'],
  [422, [{ msg: 'String should have at least 1 character' }], 'Girilen bilgiler geçersiz. Alanları kontrol edin.'],
  [502, 'AIP Service unreachable: [Errno 111] Connection refused', 'Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin.'],
])('explains a %i in Turkish and keeps the server text off the screen', async (status, detail, message) => {
  answer(status, { detail });
  await expect(apiFetch('/users')).rejects.toMatchObject({ message, status });
});

it('translates an answer that says more than its status', async () => {
  answer(409, { detail: 'Team name already in use' });
  await expect(apiFetch('/teams')).rejects.toThrow('Bu takım adı zaten kullanılıyor.');
  answer(422, { detail: [{ msg: 'Value error, The call date is in the future' }] });
  await expect(apiFetch('/calls')).rejects.toThrow('Çağrı tarihi gelecekte olamaz.');
});

it('lets a request explain a status itself', async () => {
  answer(409, { detail: 'Evaluation is already running' });
  await expect(apiFetch('/x', {}, { 409: 'Şu anda değiştirilemez.' })).rejects.toThrow('Şu anda değiştirilemez.');
});

it('does not show a page of the proxy as an error', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>proxy</html>'));
  await expect(apiFetch('/users')).rejects.toThrow('Sunucudan beklenmeyen bir cevap geldi. Biraz sonra tekrar deneyin.');
});

it('says when the server cannot be reached', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
  await expect(apiFetch('/users')).rejects.toMatchObject({ message: 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.', status: 0 });
});

it('does not turn a cancelled request into a connection error', async () => {
  const cancelled = new DOMException('Aborted', 'AbortError');
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(cancelled);
  await expect(apiFetch('/users')).rejects.toBe(cancelled);
});

it('lets the browser set the content type of a form with a file', async () => {
  const fetch = answer(200, {});
  await apiFetch('/calls', { method: 'POST', body: new FormData() });
  expect(new Headers(fetch.mock.calls[0][1]?.headers).has('Content-Type')).toBe(false);
  await apiFetch('/teams', { method: 'POST', body: '{}' });
  expect(new Headers(fetch.mock.calls[1][1]?.headers).get('Content-Type')).toBe('application/json');
});

it.each([
  [401, 'Invalid e-mail or password', 'E-posta veya parola hatalı.', () => signIn('a@b.c', 'x')],
  [403, 'User account is inactive', 'Bu hesap pasif. Şirket yöneticinizle görüşün.', () => signIn('a@b.c', 'x')],
  [409, 'A company with this name is already registered', 'Bu şirket adı zaten kayıtlı.',
    () => registerCompany({ companyName: 'A', adminFullName: 'B', adminEmail: 'a@b.c', adminPassword: 'test-password' })],
  [400, 'Bağlantı geçersiz veya süresi dolmuş. Yeni bağlantı isteyin.',
    'Bağlantı geçersiz veya süresi dolmuş. Yeni bağlantı isteyin.', () => resetPassword('t', 'test-password')],
])('uses the same texts before the login: %i %s', async (status, detail, message, run) => {
  answer(status, { detail });
  await expect(run()).rejects.toMatchObject({ message, status });
});

it('names the audio service when only that service is down, and keeps polling', async () => {
  answer(502, { detail: 'STT Service is unreachable' });
  const error = await fetchCallStatus('call-1').catch(cause => cause);
  expect(error).toMatchObject({ message: 'Ses servisine şu anda ulaşılamıyor. Biraz sonra tekrar deneyin.', status: 502 });
  expect(isTransient(error)).toBe(true);
});

it('says how large a recording may be', async () => {
  answer(413, { detail: 'Upload exceeds maximum size of 1 MB' });
  const file = new File(['x'], 'a.mp3');
  await expect(uploadCall(file, { representativeId: 'r', productId: '1001', callDate: '' })).rejects.toThrow('Dosya 1 MB sınırını aşıyor.');
});
