import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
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