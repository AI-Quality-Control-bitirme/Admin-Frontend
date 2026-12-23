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
