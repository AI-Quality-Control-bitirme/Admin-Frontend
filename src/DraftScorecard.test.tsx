import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { DraftScorecardPage } from './DraftScorecard';

it('renders mock criteria and highlights transcript evidence on click', async () => {
  const user = userEvent.setup();
  render(<DraftScorecardPage backHref="#/dev/scorecard" />);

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
  render(<DraftScorecardPage backHref="#" />);
  await waitFor(() => expect(screen.getByText('İletişim')).toBeVisible());
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Kaydet' })).not.toBeInTheDocument();
});

it('weights the live score after an edit', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  const row = { reason: '', evidence_segment_ids: [] };
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    version: 'v1', overall_score: 100, agents: [{ agent: 'communication', rubric_version: 'r', model: 'm', criteria: [
      { ...row, criterion_id: 'COM1', criterion_name: 'Karşılama', score: 5, weight: 4 },
      { ...row, criterion_id: 'COM2', criterion_name: 'Kapanış', score: 5 },
    ] }], transcript: { segments: [], transcription_id: 'tx' },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" canEdit />);

  await userEvent.selectOptions(await screen.findByLabelText('Karşılama puanı'), '0');

  expect(screen.getByText('genel puan').previousElementSibling).toHaveTextContent('20');
});

it('shortens a long settings version', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    overall_score: null, agents: [{ agent: 'communication', rubric_version: 'ab'.repeat(32), model: 'm', criteria: [] }],
    transcript: { segments: [], transcription_id: 'tx' },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);

  expect(await screen.findByText('Rubric abababababab · m')).toHaveAttribute('title', 'ab'.repeat(32));
});

it('explains customer errors apart from the scores', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  const row = { reason: 'Müşteri tarihi yanlış verdi.', evidence_segment_ids: [], score: null };
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    overall_score: 100,
    customer_errors: [{ description: 'Müşteri giriş tarihini yanlış söyledi.', evidence_segment_ids: ['S2'] }],
    agents: [{ agent: 'procedure', rubric_version: 'r', model: 'm', criteria: [
      { ...row, criterion_id: 'PRC1', customer_error_only: true },
      { ...row, criterion_id: 'PRC2', customer_error_only: false },
    ] }],
    transcript: { transcription_id: 'tx', segments: [{ segment_id: 'S2', start_ms: 1000, end_ms: 2000, text: 'On üç Kasım', speaker: 'customer' }] },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);

  const section = await screen.findByRole('region', { name: 'Müşteri kaynaklı durumlar' });
  expect(section).toHaveTextContent('Müşteri giriş tarihini yanlış söyledi.');
  expect(section).toHaveTextContent('temsilcinin puanını düşürmez');
  await userEvent.click(within(section).getByRole('button', { name: /0:01 · On üç Kasım/ }));
  expect(document.querySelector('[data-segment-id="S2"]')).toHaveClass('segment-highlight');
  expect(screen.getByText('Müşteri kaynaklı')).toBeVisible();
  expect(screen.getByText('Değerlendirilemedi')).toBeVisible();
});

it('shows no customer section when there is nothing to explain', async () => {
  render(<DraftScorecardPage backHref="#" />);
  await waitFor(() => expect(screen.getByText('İletişim')).toBeVisible());
  expect(screen.queryByText('Müşteri kaynaklı durumlar')).not.toBeInTheDocument();
});
