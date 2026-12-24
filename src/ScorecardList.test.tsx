import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScorecardList } from './ScorecardList';

const ready = {
  call_id: '1ed016f2-fb32-4521-8b42-4ee4696afb6b',
  correlation_id: '9b2d7c11-0000-4000-8000-000000000002',
  original_filename: 'istanbul.wav',
  uploaded_at: '2026-12-20T15:59:00Z',
  evaluation_phase: 'complete',
  overall_score: 56,
  call_type: 'enquiry',
  scorecard_ready: true,
  error_message: null,
};

const pending = {
  ...ready,
  call_id: '9492a5f6-7632-4420-a4a8-74f76a7eca43',
  original_filename: 'kaz.wav',
  evaluation_phase: 'evaluating',
  overall_score: null,
  call_type: null,
  scorecard_ready: false,
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('ScorecardList', () => {
  beforeEach(() => {
    sessionStorage.setItem('rezona-auth-token', 'token-123');
  });

  it('lists past scorecards and links to the completed card', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [ready, pending]));
    render(<ScorecardList />);

    expect(await screen.findByText('istanbul.wav')).toBeInTheDocument();
    expect(screen.getAllByText('56').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Skor kartı' }))
      .toHaveAttribute('href', `#/calls/${ready.call_id}/scorecard`);
    expect(screen.getByRole('link', { name: 'Durum' }))
      .toHaveAttribute('href', `#/calls/${pending.call_id}`);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://admin.test/calls');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer token-123');
  });

  it('filters to completed scorecards', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [ready, pending]));
    const user = userEvent.setup();
    render(<ScorecardList />);
    await screen.findByText('istanbul.wav');

    await user.click(screen.getByRole('tab', { name: 'Tamamlanan' }));

    expect(screen.getByText('istanbul.wav')).toBeInTheDocument();
    expect(screen.queryByText('kaz.wav')).not.toBeInTheDocument();
  });
});

it('keeps failed calls on the status route even with an outdated ready flag', async () => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [{ ...ready, evaluation_phase: 'failed' }]));
  render(<ScorecardList />);
  expect(await screen.findByRole('link', { name: 'Durum' })).toHaveAttribute('href', '#/calls/' + ready.call_id);
  expect(screen.queryByRole('link', { name: 'Skor kartı' })).toBeNull();
});

it('shows which completed cards are published and which are still drafts', async () => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [
    { ...ready, published_score: 56 },
    { ...ready, call_id: 'draft', original_filename: 'taslak.wav', published_score: null },
    pending,
  ]));
  render(<ScorecardList />);
  const row = async (name: string) => within((await screen.findByText(name)).closest('article')!);
  expect((await row('istanbul.wav')).getByText('Yayında')).toBeInTheDocument();
  expect((await row('taslak.wav')).getByText('Taslak')).toBeInTheDocument();
  expect((await row('kaz.wav')).getByText('Değerlendiriliyor')).toBeInTheDocument();
  expect((await row('kaz.wav')).queryByText('Taslak')).toBeNull();
});

it('shows no raw service error on a failed call', async () => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [
    { ...ready, evaluation_phase: 'failed', error_message: 'Connection reset by peer' }]));
  render(<ScorecardList />);
  expect(await screen.findByText('Değerlendirme tamamlanamadı.')).toBeInTheDocument();
  expect(screen.queryByText(/Connection reset/)).toBeNull();
});

it('loads the list again after an error', async () => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(json(500, {})).mockResolvedValue(json(200, [ready]));
  render(<ScorecardList />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Liste alınamadı');
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByText('istanbul.wav')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('leaves an unconfirmed flagged card out of the average', async () => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  const flagged = { ...ready, overall_score: 10, review_required: true };
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(200, [
    { ...ready, overall_score: 60 },
    { ...flagged, call_id: 'waiting', original_filename: 'bekleyen.wav', published_score: null },
    { ...flagged, call_id: 'confirmed', original_filename: 'onayli.wav', published_score: 80 },
    { ...flagged, call_id: 'untyped', original_filename: 'tursuz.wav', overall_score: null, call_type: null },
  ]));
  render(<ScorecardList />);

  const row = async (name: string) => within((await screen.findByText(name)).closest('article')!);
  expect((await row('bekleyen.wav')).getByText('Öncelikli inceleme')).toBeInTheDocument();
  expect((await row('onayli.wav')).queryByText('Öncelikli inceleme')).toBeNull();
  expect((await row('istanbul.wav')).queryByText('Öncelikli inceleme')).toBeNull();
  expect((await row('tursuz.wav')).getByText('Tür bulunamadı')).toBeInTheDocument();
  expect((await row('tursuz.wav')).getByRole('link', { name: 'Skor kartı' })).toBeInTheDocument();
  const summary = within(screen.getByRole('region', { name: 'Değerlendirme özeti' }));
  expect(summary.getByText('Ortalama puan').nextElementSibling).toHaveTextContent('70'); // 60 and the published 80
});
