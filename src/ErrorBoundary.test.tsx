import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

const token = 'header.' + btoa(JSON.stringify({ exp: Date.now() / 1000 + 300 })) + '.signature';
let catalog: unknown;

beforeEach(() => {
  catalog = {};
  sessionStorage.setItem('rezona-auth-token', token);
  vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/auth/session')) return Response.json({
      user: { id: '1', company_id: '2', role: 'company_admin', full_name: 'Alex', email: 'alex@example.com' },
    });
    if (url.endsWith('/evaluation/catalog')) return Response.json(catalog);
    if (url.endsWith('/companies/me/evaluation')) return Response.json({ agents: [] });
    if (url.includes('/calls/')) return Response.json({ detail: 'Call not found' }, { status: 404 });
    return Response.json([]);
  });
});
afterEach(() => history.replaceState(null, '', '#/login'));

async function go(hash: string) {
  await act(async () => {
    const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
    location.hash = hash;
    await changed;
  });
}

it('keeps the menu when a page cannot be drawn, and opens the next page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {}); // React reports the caught error.
  history.replaceState(null, '', '#/admin/evaluation');
  render(<App />);
  // The catalog has no list of agents, so the page fails while it is drawn.
  expect(await screen.findByRole('alert')).toHaveTextContent('Sayfa gösterilemedi');
  expect(screen.getByRole('navigation', { name: 'Çalışma alanı menüsü' })).toBeVisible();

  catalog = { agents: [], tools: [] };
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByText('Hazır ajan yok.')).toBeVisible();

  catalog = {};
  await go('#/admin');
  await go('#/admin/evaluation');
  expect(await screen.findByText(/Sayfa gösterilemedi/)).toBeVisible();
  await go('#/admin/teams');
  expect(await screen.findByRole('heading', { name: 'Takımlar' })).toBeVisible();
  expect(screen.queryByText('Sayfa gösterilemedi')).toBeNull();
});

it.each(['#/calls/%E0%A4%A', '#/calls/%E0%A4%A/scorecard', '#/no-such-page'])('answers a broken link with a message: %s', async hash => {
  history.replaceState(null, '', hash);
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sayfa bulunamadı' })).toBeVisible();
  expect(screen.getByRole('navigation', { name: 'Çalışma alanı menüsü' })).toBeVisible();
});
