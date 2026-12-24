import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { DraftScorecardPage } from './DraftScorecard';
import { enableDialogs } from './test/dialog';
import fixture from './fixtures/scrum-83-draft-evaluation.json';

const id = 'real-call';
const criterion = { reason: 'Neden', evidence_segment_ids: [] };
const agents = [{ agent: 'communication', rubric_version: 'r', model: 'm', criteria: [
  { ...criterion, criterion_id: 'COM1', score: null, weight: 1 },
  { ...criterion, criterion_id: 'COM2', score: 4, weight: 3 },
] }];
const mandatory = { code: 'mandatory_not_assessed', agent: 'communication', criterion_id: 'COM1', criterion_name: 'Greeting' };
const noType = {
  call_type: null, detected_call_type: null, overall_score: null, coverage: null, agents: [],
  review_required: true, review_reasons: [{ code: 'call_type_not_identified' }],
};

let card: Record<string, unknown>;
let requests: string[];

beforeEach(() => {
  sessionStorage.setItem('rezona-auth-token', 'token');
  enableDialogs();
  requests = [];
  card = { overall_score: 80, coverage: 75, review_required: true, review_reasons: [mandatory], agents };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const path = String(url).split(`/calls/${id}`)[1];
    if (init?.method && init.method !== 'GET') requests.push(`${init.method} ${path} ${init.body ?? ''}`.trim());
    if (path === '/audio') return new Response(null, { status: 404 });
    if (path === '/evaluation/versions') return Response.json([]);
    if (path === '/evaluation/rerun') {
      if (init?.body) card = { ...card, call_type: 'cancellation', overall_score: 80, coverage: 100, agents, review_required: false, review_reasons: [] };
      return Response.json({ stage: 'evaluating' });
    }
    if (path === '/transcript') return Response.json({ segments: [] });
    if (path === '/evaluation/draft') return Response.json({ ...fixture, version: 'hash', ...card, call_id: id });
    return Response.json({ stage: 'evaluation_complete' });
  });
});

const open = async (more: { canEdit?: boolean; canPublish?: boolean } = { canEdit: true, canPublish: true }) => {
  render(<DraftScorecardPage callId={id} backHref="#" {...more} />);
  await screen.findByRole('tab', { name: 'Puanlar' });
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const reasons = () => screen.getByRole('region', { name: 'İnceleme nedenleri' });
const published = () => requests.filter(item => item.includes('/evaluation/publish'));

it.each([
  [mandatory, 'Zorunlu kriter değerlendirilemedi: Karşılama'],
  [{ ...mandatory, code: 'invalid_result', criterion_id: 'X1', criterion_name: 'Yeni kriter' }, 'AI geçersiz sonuç verdi, puan boş: Yeni kriter'],
  [{ code: 'agent_without_result', agent: 'sales' }, 'AI bu bölüm için sonuç veremedi: Satış'],
  [{ code: 'agent_without_result', agent: 'final_check' }, 'AI bu bölüm için sonuç veremedi: Son kontrol'],
  [{ code: 'company_data_missing', tools: ['get_product', 'get_availability'] }, 'Otel verisi alınamadı: ürün, müsaitlik'],
  [{ code: 'a_new_code' }, 'AI bu sonuçtan emin değil'],
])('says why the card needs a review: %o', async (reason, text) => {
  card.review_reasons = [reason];
  await open();
  expect(within(reasons()).getAllByRole('listitem').map(item => item.textContent)).toEqual([text]);
});

it('shows how much of the call was assessed, also while a score is edited', async () => {
  await open();
  expect(screen.getByText('Kapsam %75')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Karşılama puanı'), { target: { value: '5' } });
  expect(screen.getByText('Kapsam %100')).toBeVisible();
});

it('publishes a flagged card only after the reasons were confirmed', async () => {
  await open();
  press('Onayla ve yayınla');
  const dialog = screen.getByRole('dialog', { name: 'Skor kartını yayınla' });
  expect(dialog).toHaveTextContent('Zorunlu kriter değerlendirilemedi: Karşılama');
  expect(within(dialog).queryByRole('button', { name: 'Yayınla' })).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Vazgeç' }));
  expect(published()).toEqual([]);

  press('Onayla ve yayınla');
  press('İnceledim, yayınla');
  expect(await screen.findByText('Skor kartı yayınlandı.')).toBeVisible();
  expect(published()).toEqual(['POST /evaluation/publish?version=hash&confirm_review=true']);
});

it('publishes a card without a reason as before', async () => {
  card = { ...card, review_required: false, review_reasons: [] };
  await open();
  expect(screen.queryByRole('region', { name: 'İnceleme nedenleri' })).toBeNull();
  press('Onayla ve yayınla');
  press('Yayınla');
  expect(await screen.findByText('Skor kartı yayınlandı.')).toBeVisible();
  expect(published()).toEqual(['POST /evaluation/publish?version=hash']);
});

it('opens a flagged card from before the reasons and also asks for the confirmation', async () => {
  card = { overall_score: 80, review_required: true, agents, failed_agents: ['sales'] };
  await open();
  expect(screen.getByText('Kapsam %75')).toBeVisible();
  expect(screen.getByText(/AI şu bölümler için sonuç veremedi: Satış/)).toBeVisible();
  press('Onayla ve yayınla');
  expect(screen.getByRole('dialog', { name: 'Skor kartını yayınla' })).toHaveTextContent('AI bu sonuçtan emin değil');
  press('İnceledim, yayınla');
  await waitFor(() => expect(published()).toHaveLength(1));
});

it('names a missing agent once', async () => {
  card = { ...card, failed_agents: ['sales'], review_reasons: [{ code: 'agent_without_result', agent: 'sales' }] };
  await open();
  expect(screen.queryByText(/AI şu bölümler için/)).toBeNull();
  expect(reasons()).toHaveTextContent('Satış');
});

it('shows no empty agent list on a card without a score', async () => {
  card = noType;
  await open();
  fireEvent.click(screen.getByRole('tab', { name: 'Bilgi' }));
  expect(screen.getByRole('heading', { name: 'Çağrı bilgisi' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Ajanlar' })).toBeNull();
});

it('says that the call type was not found and evaluates with the selected one', async () => {
  card = noType;
  await open();
  expect(screen.getByRole('heading', { name: 'Çağrı türü bulunamadı, puan verilmedi' })).toBeVisible();
  expect(screen.queryByText('Tür bekleniyor')).toBeNull();
  expect(screen.queryByText(/Kapsam/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Onayla ve yayınla' })).toBeDisabled();

  const types = screen.getByLabelText('Çağrı türü') as HTMLSelectElement;
  expect([...types.options].map(option => option.text)).toEqual(
    ['Seçin', 'Bilgi alma', 'Rezervasyon', 'Tarih değişikliği', 'İptal', 'Şikâyet']);
  expect(screen.getByRole('button', { name: 'Bu türle değerlendir' })).toBeDisabled();

  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    fireEvent.change(types, { target: { value: 'cancellation' } });
    press('Bu türle değerlendir');
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(requests).toEqual(['POST /evaluation/rerun {"call_type":"cancellation"}']);
    expect(screen.getByLabelText('Karşılama puanı')).toBeVisible();
    expect(screen.queryByRole('heading', { name: /Çağrı türü bulunamadı/ })).toBeNull();
  } finally {
    vi.useRealTimers();
  }
  fireEvent.click(screen.getByRole('tab', { name: 'Bilgi' }));
  expect(screen.getByText('İptal (elle seçildi)')).toBeVisible();
});

it('saves a transcript edit of a call without a score', async () => {
  card = noType;
  await open();
  fireEvent.click(screen.getByRole('tab', { name: 'Transkript' }));
  fireEvent.change(screen.getByLabelText('1. bölüm metni'), { target: { value: 'İptal etmek istiyorum' } });
  press('Kaydet');
  expect(await screen.findByText('Skor kartı kaydedildi.')).toBeVisible();
  expect(requests.map(item => item.split(' ').slice(0, 2).join(' '))).toEqual(['PATCH /transcript']);
});

it('lets nobody select a type who may not edit', async () => {
  card = noType;
  await open({});
  expect(screen.getByRole('heading', { name: 'Çağrı türü bulunamadı, puan verilmedi' })).toBeVisible();
  expect(screen.queryByLabelText('Çağrı türü')).toBeNull();
});

it('opens a card that holds only announcements without asking for a type', async () => {
  card = { ...noType, review_reasons: [{ code: 'only_announcements' }],
    ivr_segment_ids: fixture.transcript.segments.map(segment => segment.segment_id) };
  await open();
  expect(screen.getByText('Yalnızca otomatik anons var. Puan hesaplanmadı.')).toBeVisible();
  expect(screen.queryByLabelText('Çağrı türü')).toBeNull();
});
