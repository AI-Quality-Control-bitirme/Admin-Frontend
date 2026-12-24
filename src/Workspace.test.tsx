import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

const token = 'header.' + btoa(JSON.stringify({ exp: Date.now() / 1000 + 300 })) + '.signature';
const person = (id: string, role: string, team_id: string | null) => ({
  id, company_id: 'c', role, team_id, full_name: id, email: id + '@example.com', is_active: true, created_at: '2026-12-20T10:00:00Z',
});
const answers: Record<string, unknown> = {
  '/teams': [{ id: 't', name: 'Rezervasyon' }],
  '/users': [person('Yonetici', 'company_admin', null), person('Bekleyen', 'operator', null), person('Takimli', 'operator', 't')],
  '/me/scorecards': [],
  '/teams/t/report': { calls: [], average_score: null },
  '/evaluation/catalog': { agents: [], tools: [] },
  '/companies/me/evaluation': { agents: [] },
  '/evaluation/agents': [],
};

/** The directory answers only after `open` was called. */
let open: () => void;
let failing: boolean;

function start(role: string, hash: string) {
  history.replaceState(null, '', hash);
  const gate = new Promise<void>(resolve => { open = resolve; });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const path = String(input).replace('http://admin.test', '');
    if (path === '/auth/session') return Response.json({ user: person('Alex', role, null), company_name: 'Otel' });
    if (path === '/teams' || path === '/users') await gate;
    if (failing) return Response.json({}, { status: 500 });
    return Response.json(answers[path] ?? []);
  });
  render(<App />);
  return screen.findByRole('navigation', { name: 'Çalışma alanı menüsü' });
}

beforeEach(() => {
  failing = false;
  vi.stubGlobal('matchMedia', () => ({ matches: true })); // jsdom has none. No animation in the tests.
  sessionStorage.setItem('rezona-auth-token', token);
});
afterEach(() => history.replaceState(null, '', '#/login'));

it.each([
  ['company_admin', '#/admin', 'Filtrelere uygun kullanıcı bulunamadı.'],
  ['company_admin', '#/admin/users', 'Filtrelere uygun kullanıcı bulunamadı.'],
  ['company_admin', '#/admin/reports', /Henüz temsilci yok/],
  ['hr', '#/hr', 'Takım ataması bekleniyor.'],
  ['operator', '#/operator', 'Atama bekliyor'],
])('does not guess before the directory arrives: %s %s', async (role, hash, guess) => {
  await start(role, hash);
  // The other answers are there, only the directory is still open.
  await waitFor(() => expect(fetch).toHaveBeenCalledWith('http://admin.test/teams', expect.anything()));
  await new Promise(resolve => setTimeout(resolve, 30));
  expect(screen.queryByText(guess)).toBeNull();
  open();
  expect(await screen.findAllByText(/Rezervasyon/)).not.toHaveLength(0);
});

it('shows only the error when the directory cannot be loaded', async () => {
  failing = true;
  await start('company_admin', '#/admin');
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuda bir sorun oluştu.');
  expect(screen.queryByText('Aktif kullanıcı')).toBeNull();
  failing = false;
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByText('Aktif kullanıcı')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('counts only the accounts that can get a team as waiting', async () => {
  const user = userEvent.setup();
  await start('company_admin', '#/admin');
  open();
  const waiting = await screen.findByRole('link', { name: /Atama bekleyen/ });
  expect(within(waiting).getByLabelText('1')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Bildirimler' }));
  expect(screen.getByText('1 kullanıcı takım ataması bekliyor.')).toBeVisible();
});

it('lists the same accounts as waiting', async () => {
  await start('company_admin', '#/admin/users?team=unassigned');
  open();
  expect(await screen.findByText('Bekleyen')).toBeVisible();
  expect(screen.getByText('(1)')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Takıma göre filtrele'), '');
  const admin = screen.getByText('Yonetici').closest('tr')!;
  expect(admin).not.toHaveTextContent('Atama bekliyor');
});

it.each([
  ['company_admin', '#/admin/evaluation', 'Değerlendirme'],
  ['super_admin', '#/super-admin/agents', 'Değerlendirme ajanları'],
  ['hr', '#/hr', 'Takımlar'],
])('names the page: %s %s', async (role, hash, title) => {
  await start(role, hash);
  open();
  expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
});
