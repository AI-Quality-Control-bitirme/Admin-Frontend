import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { DraftScorecardPage } from './DraftScorecard';

import fixture from './fixtures/scrum-83-draft-evaluation.json';

const id = 'real-call';
beforeEach(() => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      Response.json({ ...fixture, call_id: id, ivr_segment_ids: ['seg-001'] }));
});

it('renders mock criteria and highlights transcript evidence on click', async () => {
  const user = userEvent.setup();
  render(<DraftScorecardPage callId={id} backHref="#" />);

  await waitFor(() => expect(screen.getByText(/AI taslağı/)).toBeVisible());
  expect(screen.getByText('Karşılama')).toBeVisible();
  expect(screen.getByText('Değerlendirilemedi')).toBeVisible();

  const evidence = await screen.findByRole('button', { name: /0:00 · Merhaba, Rezona Otel/ });
  await user.click(evidence);

  await waitFor(() => {
    const segment = document.querySelector('[data-segment-id="seg-001"]');
    expect(segment).toHaveClass('segment-highlight');
  });
});

it('does not show score edit controls', async () => {
  render(<DraftScorecardPage callId={id} backHref="#" />);
  await waitFor(() => expect(screen.getByText('İletişim')).toBeVisible());
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Kaydet' })).not.toBeInTheDocument();
});
it('marks only the segments identified by precheck and retains the transcript', async () => {
  render(<DraftScorecardPage callId={id} backHref="#" />);
  const label = await screen.findByText('Telesekreter · Puan dışı');
  expect(label.closest('li')).toHaveAttribute('data-segment-id', 'seg-001');
  expect(label.closest('li')).toHaveTextContent(fixture.transcript.segments[0].text);
});

it('rejects a different call instead of showing fixture text', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(fixture));
  render(<DraftScorecardPage callId={id} backHref="#" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('kullanılabilir skor kartı yok');
  expect(screen.queryByText('Karşılama')).not.toBeInTheDocument();
});
