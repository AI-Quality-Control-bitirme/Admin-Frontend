import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';
import { endSession } from './auth';
import fixture from './fixtures/scrum-83-draft-evaluation.json';
import { enableDialogs } from './test/dialog';

const token = 'header.' + btoa(JSON.stringify({ exp: Date.now() / 1000 + 300 })) + '.signature';
const card = '#/calls/call-1/scorecard';
const user = userEvent.setup();
let written: string[];
let refuse: boolean;

/** A browser calls the listeners of window in the order in which they were added. jsdom calls capture first. */
function orderLikeABrowser() {
  for (const name of ['addEventListener', 'removeEventListener'] as const) {
    const real = window[name].bind(window) as (type: string, listener: unknown) => void;
    vi.spyOn(window, name).mockImplementation((type: string, listener: unknown) => real(type, listener));
  }
}

beforeEach(async () => {
  orderLikeABrowser();
  enableDialogs();
  written = [];
  refuse = false;
  sessionStorage.setItem('rezona-auth-token', token);
  history.replaceState(null, '', '#/calls');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    if (init?.method) {
      written.push(init.method);
      if (refuse) return Response.json({}, { status: 500 });
    }
    if (url.endsWith('/auth/session')) return Response.json({
      user: { id: '1', company_id: '2', role: 'company_admin', full_name: 'Alex', email: 'alex@example.com' },
    });
    if (url.endsWith('/audio')) return new Response(null, { status: 404 });
    if (url.endsWith('/transcript')) return Response.json({ transcription_id: 't', transcript_text: '', segments: [] });
    if (url.endsWith('/evaluation/draft')) {
      if (!init?.method) return Response.json({ ...fixture, call_id: 'call-1' });
      return Response.json({ ...fixture, call_id: 'call-1', overall_score: 1 });
    }
    return Response.json([]);
  });
  render(<App />);
  await screen.findByRole('heading', { name: 'Skor kartları' });
  await act(async () => { location.hash = card; });
  await screen.findByRole('tab', { name: 'Puanlar' });
});
afterEach(() => history.replaceState(null, '', '#/login'));

async function edit() {
  const score = screen.getAllByRole('combobox')[0] as HTMLSelectElement;
  await user.selectOptions(score, score.value === '1' ? '2' : '1');
}
const question = () => screen.findByRole('dialog', { name: 'Kaydedilmemiş değişiklikler' });
const press = async (name: string) => user.click(within(await question()).getByRole('button', { name }));
const reload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

it('leaves at once when nothing was edited', async () => {
  expect(reload()).toBe(false);
  await user.click(screen.getByRole('link', { name: 'Takımlar' }));
  expect(await screen.findByRole('heading', { name: 'Takımlar' })).toBeVisible();
});

it('keeps the edits when the person stays', async () => {
  await edit();
  const edited = (screen.getAllByRole('combobox')[0] as HTMLSelectElement).value;
  expect(reload()).toBe(true);
  await user.click(screen.getByRole('link', { name: 'Takımlar' }));
  await press('Vazgeç');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(location.hash).toBe(card);
  expect(screen.getAllByRole('combobox')[0]).toHaveValue(edited);
  expect(written).toEqual([]);
});

it('leaves without saving', async () => {
  await edit();
  await user.click(screen.getByRole('link', { name: 'Takımlar' }));
  await press('Kaydetmeden çık');
  expect(await screen.findByRole('heading', { name: 'Takımlar' })).toBeVisible();
  expect(location.hash).toBe('#/admin/teams');
  expect(written).toEqual([]);
  expect(reload()).toBe(false);
});

it('saves and then leaves', async () => {
  await edit();
  await user.click(screen.getByRole('link', { name: 'Takımlar' }));
  await press('Kaydet ve çık');
  expect(await screen.findByRole('heading', { name: 'Takımlar' })).toBeVisible();
  expect(written).toEqual(['PATCH', 'PUT']);
});

it('stays when saving fails', async () => {
  await edit();
  refuse = true;
  await user.click(screen.getByRole('link', { name: 'Takımlar' }));
  await press('Kaydet ve çık');
  expect(await screen.findByText('Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin.')).toBeVisible();
  expect(location.hash).toBe(card);
  expect(screen.getByRole('button', { name: 'Kaydet' })).toBeEnabled();
});

it('asks on the back button too', async () => {
  await edit();
  act(() => history.back());
  await press('Vazgeç');
  expect(location.hash).toBe(card);
  act(() => history.back());
  await press('Kaydetmeden çık');
  expect(await screen.findByRole('heading', { name: 'Skor kartları' })).toBeVisible();
  expect(location.hash).toBe('#/calls');
});

it('does not hold the page after the end of the session', async () => {
  await edit();
  await act(async () => endSession());
  expect(await screen.findByText('Giriş yap')).toBeVisible();
  await waitFor(() => expect(location.hash).toBe('#/login'));
  expect(screen.queryByRole('dialog')).toBeNull();
});
