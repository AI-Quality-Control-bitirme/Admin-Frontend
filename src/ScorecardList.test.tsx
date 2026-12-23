import { render, screen } from '@testing-library/react';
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
    expect(fetchMock).toHaveBeenCalledWith(
      'http://admin.test/calls',
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer token-123' }) }),
    );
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
