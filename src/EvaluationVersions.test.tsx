import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DraftScorecardPage } from './DraftScorecard';
import { enableDialogs } from './test/dialog';
import fixture from './fixtures/scrum-83-draft-evaluation.json';

const id = 'real-call';

/** The Admin Backend, as far as this screen can see it. */
class Server {
  current = 2;
  published: number | null = null;
  publishedScore: number | null = null;
  scores: Record<number, number> = { 1: 77, 2: 66 };
  status: Record<string, unknown> = { stage: 'evaluation_complete' };
  requests: string[] = [];

  card(number: number) {
    return {
      ...fixture, call_id: id, review_required: false, overall_score: this.scores[number], version: `hash-${number}`,
      version_number: number, published: this.published !== null, published_version: this.published,
      published_score: this.publishedScore, unpublished_changes: this.published !== null && this.scores[number] !== this.publishedScore,
      transcript: { ...fixture.transcript, segments: fixture.transcript.segments.map((segment, index) =>
        index ? segment : { ...segment, text: `Metin ${number}`, original_text: `Metin ${number}` }) },
    };
  }

  answer = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(url).split(`/calls/${id}`)[1];
    const method = init?.method ?? 'GET';
    if (method !== 'GET') this.requests.push(`${method} ${path}`);
    if (path === '/audio') return new Response(null, { status: 404 });
    if (path === '/evaluation/versions') {
      return Response.json(Object.keys(this.scores).map(Number).sort((a, b) => b - a).map(number => ({
        number, score: this.scores[number], created_at: '2026-12-23T19:05:00Z', edited: number === 1,
        current: number === this.current, published: number === this.published,
      })));
    }
    const chosen = path.match(/^\/evaluation\/versions\/(\d+)(\/use)?$/);
    if (chosen?.[2]) this.current = Number(chosen[1]);
    if (chosen) return Response.json(this.card(Number(chosen[1])));
    if (path === '/evaluation/rerun') {
      this.scores[3] = 71;
      this.current = 3;
      return Response.json({ stage: 'evaluating' });
    }
    if (path.startsWith('/evaluation/publish')) {
      this.published = this.current;
      this.publishedScore = this.scores[this.current];
      return Response.json({ published: true });
    }
    if (path === '/evaluation/draft') return Response.json(this.card(this.current));
    if (path === '/transcript') return Response.json({ segments: [] });
    return Response.json(this.status);
  };
}

let server: Server;
beforeEach(() => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  enableDialogs();
  server = new Server();
  vi.spyOn(globalThis, 'fetch').mockImplementation(server.answer);
});

const open = async () => {
  render(<DraftScorecardPage callId={id} backHref="#" canEdit canPublish />);
  return screen.findByRole('group', { name: 'Versiyonlar' });
};
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const firstText = () => {
  fireEvent.click(screen.getByRole('tab', { name: 'Transkript' }));
  return (screen.queryByLabelText('1. bölüm metni') as HTMLTextAreaElement | null)?.value;
};

it('lists the versions, newest first, with the current one marked', async () => {
  const bar = await open();
  const buttons = within(bar).getAllByRole('button');
  expect(buttons.map(button => button.textContent)).toEqual(['V2 · 66Güncel', 'V1 · 77Düzenlendi']);
  expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
});

it('shows no versions while there is only one', async () => {
  server.scores = { 1: 77 };
  server.current = 1;
  render(<DraftScorecardPage callId={id} backHref="#" canEdit />);
  await screen.findByRole('tab', { name: 'Puanlar' });
  await act(async () => {});
  expect(screen.queryByRole('group', { name: 'Versiyonlar' })).toBeNull();
});

it('opens an old version read-only and goes back to the current one', async () => {
  await open();
  press(/^V1/);
  expect(await screen.findByText(/V1 açık, salt okunur/)).toBeVisible();
  expect(screen.getByText('77')).toBeVisible();
  expect(firstText()).toBeUndefined();
  expect(screen.getByText('Metin 1')).toBeVisible();
  for (const name of ['Kaydet', 'Yeniden değerlendir', 'Onayla ve yayınla']) {
    expect(screen.queryByRole('button', { name })).toBeNull();
  }

  press('Güncele dön');
  await waitFor(() => expect(screen.queryByText(/salt okunur/)).toBeNull());
  expect(firstText()).toBe('Metin 2');
  expect(server.requests).toEqual([]); // looking changes nothing
});

it('makes an old version the current one', async () => {
  const bar = await open();
  press(/^V1/);
  await screen.findByText(/salt okunur/);
  press('Bu versiyonu kullan');
  expect(await screen.findByText('V1 artık güncel.')).toBeVisible();
  expect(server.requests).toEqual(['POST /evaluation/versions/1/use']);
  expect(firstText()).toBe('Metin 1');
  await waitFor(() => expect(within(bar).getByRole('button', { name: /^V1/ })).toHaveTextContent('Güncel'));
});

it('saves unsaved edits before a rerun, compares the scores and can go back', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await open();
    fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '1' } });
    press('Yeniden değerlendir');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(server.requests).toEqual(['PATCH /transcript', 'PUT /evaluation/draft', 'POST /evaluation/rerun']);
    expect(screen.getByText('V3 hazır: 71 (önceki 66).')).toBeVisible();

    press('Öncekine dön');
    expect(await screen.findByText('V2 artık güncel.')).toBeVisible();
    expect(server.current).toBe(2);
    expect(screen.queryByRole('button', { name: 'Öncekine dön' })).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('says that the previous version stays when a rerun fails', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await open();
    server.status = { stage: 'evaluation_complete', error_message: 'AIP overloaded' };
    press('Yeniden değerlendir');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText('Yeniden değerlendirme başarısız, önceki sonuç duruyor.')).toBeVisible();
    expect(screen.queryByText(/AIP overloaded/)).toBeNull();
    expect(screen.queryByText(/yeniden çalışıyor/i)).toBeNull();
    expect(firstText()).toBe('Metin 2');
  } finally {
    vi.useRealTimers();
  }
});

it.each([
  ['Kaydet ve geç', ['PATCH /transcript', 'PUT /evaluation/draft']],
  ['Kaydetmeden geç', []],
])('asks about unsaved edits before another version opens: %s', async (choice, requests) => {
  await open();
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '1' } });
  press(/^V1/);
  const dialog = screen.getByRole('dialog', { name: 'Kaydedilmemiş değişiklikler' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
  expect(screen.queryByText(/salt okunur/)).toBeNull();

  press(/^V1/);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: choice }));
  expect(await screen.findByText(/V1 açık, salt okunur/)).toBeVisible();
  expect(server.requests).toEqual(requests);
});

it('refuses to save when another tab changed the version', async () => {
  await open();
  const sent: unknown[] = [];
  vi.mocked(globalThis.fetch).mockImplementation(async (url, init) => {
    if (init?.method !== 'PATCH') return server.answer(url, init);
    sent.push(JSON.parse(String(init.body)).version_number);
    return Response.json({ detail: 'Another version is current now; reload the scorecard' }, { status: 409 });
  });
  fireEvent.change(screen.getAllByRole('combobox')[0], { target: { value: '1' } });
  press('Kaydet');
  expect(await screen.findByText('Kaydedilmedi: bu skor kartı siz açtıktan sonra değişti. Sayfayı yenileyin.')).toBeVisible();
  expect(sent).toEqual([2]);
  expect(server.requests).toEqual([]);
});

it('publishes a correction of a published card', async () => {
  Object.assign(server, { published: 1, publishedScore: 77 });
  await open();
  expect(screen.getByText('V1 yayında: 77')).toBeVisible();
  expect(screen.getByText('Taslak onay bekliyor')).toBeVisible();

  press('Değişikliği yayınla');
  const dialog = screen.getByRole('dialog', { name: 'Değişikliği yayınla' });
  expect(within(dialog).getByText(/77 yerine 66/)).toBeVisible();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Yayınla' }));

  expect(await screen.findByRole('button', { name: 'Yayınlandı' })).toBeDisabled();
  expect(screen.queryByText('Taslak onay bekliyor')).toBeNull();
  expect(server.requests).toEqual(['POST /evaluation/publish?version=hash-2']);
});

it('says which version is published', async () => {
  Object.assign(server, { published: 1, publishedScore: 77 });
  const bar = await open();
  expect(within(bar).getByRole('button', { name: /^V1/ })).toHaveTextContent('Yayında');
  expect(screen.getByText('V1 yayında: 77')).toBeVisible();
});

it('locks the edit fields while a new evaluation runs', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await open();
    server.status = { stage: 'evaluating' };
    press('Yeniden değerlendir');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText(/Bu sayfadan ayrılabilirsiniz, işlem arkada sürer/)).toBeVisible();
    for (const field of [...screen.getAllByRole('combobox'), ...screen.getAllByRole('textbox')]) expect(field).toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'Transkript' }));
    for (const field of [...screen.getAllByRole('combobox'), ...screen.getAllByRole('textbox')]) expect(field).toBeDisabled();

    server.status = { stage: 'evaluation_complete' };
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    for (const field of screen.getAllByRole('textbox')) expect(field).toBeEnabled();
  } finally {
    vi.useRealTimers();
  }
});

it('keeps an unpublished card marked as a draft until it is published', async () => {
  await open();
  expect(screen.getByText('AI taslağı, onaylanmadı')).toBeVisible();
  press('Onayla ve yayınla');
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yayınla' }));
  await screen.findByRole('button', { name: 'Yayınlandı' });
  expect(screen.queryByText(/onaylanmadı/)).toBeNull();
});

it('says that a person already changed the draft', async () => {
  server.current = 1;
  await open();
  expect(await screen.findByText('Taslak, düzenlendi, onaylanmadı')).toBeVisible();
  expect(screen.queryByText('AI taslağı, onaylanmadı')).toBeNull();
});
