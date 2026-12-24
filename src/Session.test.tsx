import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { protectedFetch } from './auth';

const key = 'rezona-auth-token';
const token = (seconds: number) => 'header.' + btoa(JSON.stringify({ exp: Date.now() / 1000 + seconds })) + '.signature';
const account = { user: { id: '1', company_id: '2', role: 'operator', full_name: 'Alex', email: 'alex@example.com' } };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => history.replaceState(null, '', '#/login'));

function openPanel() {
  history.replaceState(null, '', '#/operator');
  sessionStorage.setItem(key, token(300));
  sessionStorage.setItem('rezona-recent-calls', '[]');
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(reply(account))
    .mockImplementation(async () => reply([]));
  render(<App />);
  return fetch;
}

it('redirects expired sessions before rendering the workspace', async () => {
  history.replaceState(null, '', '#/admin');
  sessionStorage.setItem(key, token(-10));
  render(<App />);
  expect(await screen.findByText('Giriş yap')).toBeVisible();
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(location.hash).toBe('#/login');
  expect(screen.getByText(/Oturumun sona erdi/)).toBeVisible();
});

it('removes the workspace and recent calls on a protected 401', async () => {
  const fetch = openPanel();
  expect(await screen.findByLabelText('Hesap menüsü')).toBeVisible();
  fetch.mockResolvedValueOnce(reply({}, 401));
  await act(async () => { await protectedFetch('/calls'); });
  expect(await screen.findByText('Giriş yap')).toBeVisible();
  expect(screen.queryByLabelText('Hesap menüsü')).toBeNull();
  expect(sessionStorage.getItem('rezona-recent-calls')).toBeNull();
  expect(sessionStorage.getItem(key)).toBeNull();
});

it('blocks history navigation after logout', async () => {
  openPanel();
  history.pushState(null, '', '#/operator?view=profile');
  await userEvent.click(await screen.findByLabelText('Hesap menüsü'));
  await userEvent.click(screen.getByText('Çıkış yap'));
  await screen.findByText('Giriş yap');
  expect(screen.queryByText(/Oturumun sona erdi/)).toBeNull();
  await act(async () => {
    const changed = new Promise(resolve => window.addEventListener('popstate', resolve, { once: true }));
    history.back();
    await changed;
  });
  await waitFor(() => expect(location.hash).toBe('#/login'));
  expect(screen.queryByLabelText('Hesap menüsü')).toBeNull();
});

it('ignores late 401s from a previous session', async () => {
  sessionStorage.setItem(key, 'old');
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}, 401));
  const pending = protectedFetch('/calls');
  sessionStorage.setItem(key, 'new');
  await pending;
  expect(sessionStorage.getItem(key)).toBe('new');
});

it('requests a reset without announcing whether the email exists', async () => {
  history.replaceState(null, '', '#/login');
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}, 202));
  render(<App />);
  await userEvent.click(await screen.findByText('Parolamı unuttum'));
  await screen.findByText('Bağlantı gönder');
  await userEvent.type(screen.getByLabelText('E-posta'), 'alex@example.com');
  await userEvent.click(screen.getByText('Bağlantı gönder'));
  expect(await screen.findByText(/kayıtlıysa/)).toBeVisible();
  expect(fetch.mock.calls[0][0]).toBe('http://admin.test/auth/forgot-password');
});

it('removes the fragment token and posts matching passwords once', async () => {
  history.replaceState(null, '', '#/reset-password?token=one-time');
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({ reset: true }));
  render(<App />);
  await userEvent.type(await screen.findByLabelText('Yeni parola'), 'test-password');
  expect(location.hash).toBe('#/reset-password');
  await userEvent.type(screen.getByLabelText('Yeni parola tekrar'), 'test-password');
  await userEvent.click(screen.getByText('Parolayı güncelle'));
  expect(await screen.findByText(/Parolan güncellendi/)).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ token: 'one-time', new_password: 'test-password' });
});

it('does not mount navigation for a rejected token with a future expiry', async () => {
  history.replaceState(null, '', '#/admin');
  sessionStorage.setItem(key, token(600));
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(reply({}, 401));
  render(<App />);
  expect(screen.queryByLabelText('Hesap menüsü')).toBeNull();
  expect(await screen.findByText('Giriş yap')).toBeVisible();
  expect(sessionStorage.getItem(key)).toBeNull();
});

it('lets a Company Admin correct speakers on the call page', async () => {
  history.replaceState(null, '', '#/calls/call-1');
  sessionStorage.setItem(key, token(300));
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/auth/session')) return reply({ user: { ...account.user, role: 'company_admin' } });
    if (url.endsWith('/transcript')) return reply({
      transcription_id: 't-1', text: 'Merhaba', language: 'tr', created_at: '2026-12-20T12:00:00Z',
      segments: [{ segment_id: 's-1', start_ms: 0, end_ms: 800, text: 'Merhaba', speaker: 'customer' }],
    });
    if (url.endsWith('/evaluation/draft')) return reply({}, 409);
    if (url.endsWith('/calls/call-1')) return reply({
      call_id: 'call-1', correlation_id: 'c-1', original_filename: 'a.wav', stage: 'evaluation_complete', is_terminal: true,
      error_message: null, uploaded_at: '2026-12-20T12:00:00Z', updated_at: null,
    });
    return reply([]);
  });
  render(<App />);
  expect(await screen.findByRole('combobox', { name: '1. bölümün konuşmacısı' })).toBeEnabled();
});

it.each([
  ['the same account', '1', '#/operator?view=profile'],
  ['another account', '9', '#/operator'],
])('returns %s to the right page after the session ended', async (_, id, hash) => {
  const fetch = openPanel();
  await screen.findByLabelText('Hesap menüsü');
  history.replaceState(null, '', '#/operator?view=profile');
  fetch.mockResolvedValueOnce(reply({}, 401));
  await act(async () => { await protectedFetch('/calls'); });
  expect(await screen.findByText(/Oturumun sona erdi/)).toBeVisible();

  fetch.mockResolvedValueOnce(reply({ ...account, user: { ...account.user, id }, access_token: token(300) }));
  await userEvent.type(screen.getByLabelText('E-posta'), 'alex@example.com');
  await userEvent.type(screen.getByLabelText('Parola'), 'test-password');
  await userEvent.click(screen.getByRole('button', { name: 'Giriş yap' }));
  expect(await screen.findByLabelText('Hesap menüsü')).toBeVisible();
  expect(location.hash).toBe(hash);

  // A later logout is not the end of a session.
  await userEvent.click(screen.getByLabelText('Hesap menüsü'));
  await userEvent.click(screen.getByText('Çıkış yap'));
  await screen.findByRole('button', { name: 'Giriş yap' });
  expect(screen.queryByText(/Oturumun sona erdi/)).toBeNull();
});
