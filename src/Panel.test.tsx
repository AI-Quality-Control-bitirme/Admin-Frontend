import { DraftScorecardPage } from './DraftScorecard';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { MyCards, TeamReport } from './Reports';
import { fetchCompanies } from './companies';
import { enableDialogs } from './test/dialog';
import { companyUsers } from './users';

beforeEach(() => sessionStorage.setItem('rezona-auth-token', 'session'));

const response = (data: unknown) => new Response(JSON.stringify(data));
const team = { id: 'team-1', name: 'Support' };
const row = { call_id: 'call-1', file_name: 'sales.wav', score: 90, representative_name: 'Alex', published_at: '2026-12-20' };

it('uses authenticated registered companies and never substitutes demo data', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response([{ id: '1', name: 'Registered', user_count: 1, admin: null }]))
    .mockResolvedValueOnce(response([]))
    .mockRejectedValueOnce(new Error('offline'));
  expect(await fetchCompanies()).toMatchObject([{ name: 'Registered', userCount: 1 }]);
  expect(fetch.mock.calls[0][0]).toBe('http://admin.test/companies');
  expect(new Headers(fetch.mock.calls[0][1]?.headers).get('Authorization')).toBe('Bearer session');
  expect(await fetchCompanies()).toEqual([]);
  await expect(fetchCompanies()).rejects.toThrow();
});

it('posts a password on creation and reloads membership from the directory', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response({ id: 'u' }))
    .mockResolvedValueOnce(response([team]))
    .mockResolvedValueOnce(response([{ id: 'u', full_name: 'Alex', team_id: team.id, role: 'operator' }]));
  await companyUsers.save({ name: 'Alex', email: 'alex@example.com', role: 'Temsilci',
    password: 'test-password', active: true, team: team.name }, [team]);
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toMatchObject({
    team_id: team.id, password: 'test-password', role: 'operator',
  });
  const result = await companyUsers.list(new AbortController().signal);
  expect(result.users).toMatchObject([{ team: team.name, role: 'Temsilci' }]);
});

it('requests only published personal scorecards and opens the selected result', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response([row]))
    .mockResolvedValueOnce(response({ overall_score: 90, agents: [
      { agent: 'Sales', criteria: [{ criterion_id: 'A', criterion_name: 'Intro', score: 5, reason: 'Clear greeting' }] },
    ] }));
  render(<MyCards />);
  await userEvent.click(await screen.findByRole('button', { name: 'sales.wav' }));
  expect(await screen.findByText('Clear greeting')).toBeInTheDocument();
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'http://admin.test/me/scorecards', 'http://admin.test/me/scorecards/call-1',
  ]);
});

it('renders team results from the assigned team report', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(response({ calls: [row], average_score: 89.5 }));
  render(<TeamReport team={team} />);
  expect(await screen.findByText(/Ortalama puan 90/)).toBeInTheDocument();
  expect(screen.getByText('sales.wav')).toBeInTheDocument();
  expect(fetch.mock.calls[0][0]).toBe('http://admin.test/teams/team-1/report');
});

it('approves the actual reviewed version for a real call', async () => {
  enableDialogs();
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  const fetch = vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response({ call_id: 'call-1', version: 'v1', overall_score: 90,
      agents: [{ agent: 'communication', rubric_version: 'r1', criteria: [{ criterion_id: 'COM1', score: 5,
        reason: 'Greeting', evidence_segment_ids: [], issues: [] }] }],
      transcript: { segments: [], transcription_id: 'tx' } }))
    .mockResolvedValueOnce(new Response(null, { status: 404 })) // recording unavailable
    .mockResolvedValueOnce(response({ published: true }));
  render(<DraftScorecardPage callId="call-1" backHref="#" canEdit canPublish />);
  const open = await screen.findByRole('button', { name: 'Onayla ve yayınla' });
  await userEvent.click(open);
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Skor kartını yayınla' })).getByRole('button', { name: 'Vazgeç' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);

  await userEvent.click(open);
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Yayınla' }));
  expect(confirm).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(await screen.findByRole('button', { name: 'Yayınlandı' })).toBeDisabled();
  expect(fetch.mock.calls[2][0]).toBe('http://admin.test/calls/call-1/evaluation/publish?version=v1');
  expect(fetch.mock.calls[2][1]?.method).toBe('POST');
});

it('loads the reports again after an error', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response('{}', { status: 500 }))
    .mockResolvedValueOnce(response({ calls: [row], average_score: 90 }));
  render(<TeamReport team={team} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuda bir sorun oluştu.');
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByText(/Ortalama puan 90/)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('shows the operator the same titles and colours as the scorecard of the analyst', async () => {
  vi.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response([row]))
    .mockResolvedValueOnce(response({ overall_score: 59.6, agents: [{ agent: 'product_knowledge', criteria: [
      { criterion_id: 'X1', criterion_name: 'Zayıf', score: 1, reason: '' },
      { criterion_id: 'X2', criterion_name: 'Orta', score: 3, reason: '' },
      { criterion_id: 'X3', criterion_name: 'İyi', score: 5, reason: '' },
      { criterion_id: 'X4', criterion_name: 'Boş', score: null, reason: '' },
    ] }] }));
  render(<MyCards />);
  await userEvent.click(await screen.findByRole('button', { name: 'sales.wav' }));
  expect(await screen.findByRole('heading', { name: 'Ürün ve fiyat' })).toBeVisible();
  const pill = (name: string) => screen.getByText(name).nextElementSibling;
  expect(['Zayıf', 'Orta', 'İyi', 'Boş'].map(name => pill(name)?.getAttribute('data-tone'))).toEqual(['low', 'mid', 'high', 'empty']);
  // The colour belongs to the exact score, as on the other pages, and the number is rounded.
  expect(screen.getByText('60').closest('.score-orb')).toHaveClass('score-orb-low');
});
