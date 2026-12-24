import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { DraftScorecardPage } from './DraftScorecard';
import { enableDialogs } from './test/dialog';

import fixture from './fixtures/scrum-83-draft-evaluation.json';

const id = 'real-call';
beforeEach(() => {
  enableDialogs();
  sessionStorage.setItem('rezona-auth-token', 'token');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      Response.json({ ...fixture, call_id: id, ivr_segment_ids: ['seg-001'] }));
});

it('renders mock criteria and highlights transcript evidence on click', async () => {
  const user = userEvent.setup();
  render(<DraftScorecardPage callId={id} backHref="#" />);

  await waitFor(() => expect(screen.getByText(/AI taslağı/)).toBeVisible());
  expect(screen.getByRole('tab', { name: 'Puanlar' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.queryByText('Telesekreter · Puan dışı')).not.toBeInTheDocument();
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
  await waitFor(() => expect(screen.getByRole('tab', { name: /İletişim/ })).toBeVisible());
  expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Kaydet' })).not.toBeInTheDocument();
});

it('weights the live score after an edit', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  const row = { reason: '', evidence_segment_ids: [] };
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ call_id: 'call-1',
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
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ call_id: 'call-1',
    overall_score: null, agents: [{ agent: 'communication', rubric_version: 'ab'.repeat(32), model: 'm', criteria: [{criterion_id:'COM1', score:null, reason:'', evidence_segment_ids:[]}] }],
    transcript: { segments: [], transcription_id: 'tx' },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);

  expect(await screen.findByText('Rubric abababababab')).toHaveAttribute('title', 'ab'.repeat(32));
});

it('explains customer errors apart from the scores', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  const row = { reason: 'Müşteri tarihi yanlış verdi.', evidence_segment_ids: [], score: null };
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({ call_id: 'call-1',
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
  await userEvent.click(screen.getByRole('tab', { name: 'Puanlar' }));
  expect(screen.getByText('Müşteri kaynaklı')).toBeVisible();
  expect(screen.getByText('Değerlendirilemedi')).toBeVisible();
});

it('shows no customer section when there is nothing to explain', async () => {
  render(<DraftScorecardPage callId={id} backHref="#" />);
  await waitFor(() => expect(screen.getByRole('tab', { name: /İletişim/ })).toBeVisible());
  expect(screen.queryByText('Müşteri kaynaklı durumlar')).not.toBeInTheDocument();
});

it('marks only the segments identified by precheck and retains the transcript', async () => {
  render(<DraftScorecardPage callId={id} backHref="#" />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Transkript' }));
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

it('lists the OTA tool calls of the evaluation', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    call_id: 'call-1',
    overall_score: 80,
    tool_calls: [{
      audit_id: 'eval-1-1', caller: 'precheck:backfill', tool: 'get_product',
      args: { product_id: 'IST-NYE' }, ok: true, duration_ms: 18,
      data: { product_id: 'IST-NYE', hotel_name: 'Adempira İstanbul' },
    }],
    agents: [{ agent: 'product_knowledge', rubric_version: 'r', model: 'm', criteria: [
      { criterion_id: 'PK1', score: 4, reason: '', evidence_segment_ids: [] },
    ] }],
    transcript: { segments: [], transcription_id: 'tx' },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Kayıt' }));

  const section = await screen.findByRole('region', { name: 'Tool kayıtları' });
  expect(section).toHaveTextContent('get_product');
  expect(section).toHaveTextContent('IST-NYE');
  expect(section).toHaveTextContent('Adempira İstanbul');
  expect(section).toHaveTextContent('Yanıt');
  expect(section).toHaveTextContent('Başarılı');
  await userEvent.click(screen.getByRole('tab', { name: 'Puanlar' }));
  await userEvent.click(screen.getByRole('tab', { name: /Ürün ve fiyat/ }));
  const criterion = screen.getByText('Kullanılan tool').closest('article');
  expect(criterion).toHaveTextContent('Kullanılan tool');
  expect(criterion).toHaveTextContent('get_product');
  expect(criterion).toHaveTextContent('Adempira İstanbul');
});

it('does not attach tools to a criterion that does not use them', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    call_id: 'call-1',
    overall_score: 80,
    tool_calls: [{
      audit_id: 'eval-1-1', caller: 'precheck:backfill', tool: 'get_hotel',
      args: { hotel_id: 'KAZ' }, ok: true, duration_ms: 8,
      data: { hotel_id: 'KAZ', hotel_name: 'Kaz Dağları' },
    }],
    agents: [{ agent: 'communication', rubric_version: 'r', model: 'm', criteria: [
      { criterion_id: 'COM2', criterion_name: 'Politeness and clarity', score: 5, reason: '', evidence_segment_ids: [],
        tools_used: [{ tool: 'get_hotel', caller: 'precheck', args: { hotel_id: 'KAZ' }, ok: true, duration_ms: 8 }] },
    ] }],
    transcript: { segments: [], transcription_id: 'tx' },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);
  const criterion = (await screen.findByText('Nezaket ve anlaşılırlık')).closest('article');
  expect(criterion).not.toHaveTextContent('Kullanılan tool');
});

it('shows the STT spelling fix on the corrected segment', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    call_id: 'call-1',
    overall_score: 80,
    transcript_corrections: [{ segment_id: 'S1', original: 'Hatice Termal Ankara, Feyziye.', text: 'Hattuşa Termal Ankara, Feyziye.' }],
    agents: [{ agent: 'communication', rubric_version: 'r', model: 'm', criteria: [
      { criterion_id: 'COM1', score: 4, reason: '', evidence_segment_ids: [] },
    ] }],
    transcript: { transcription_id: 'tx', segments: [
      { segment_id: 'S1', start_ms: 0, end_ms: 1000, text: 'Hattuşa Termal Ankara, Feyziye.', speaker: 'representative' },
    ] },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Transkript' }));
  expect(await screen.findByText(/STT düzeltmesi: Hatice Termal Ankara, Feyziye. → Hattuşa Termal Ankara, Feyziye./)).toBeVisible();
});

it('restores the original STT text after a spelling fix or a manual edit', async () => {
  sessionStorage.setItem('rezona-auth-token', 'session');
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(JSON.stringify({
    call_id: 'call-1',
    overall_score: 80,
    transcript_corrections: [{ segment_id: 'S1', original: 'Hatice Termal Ankara, Feyziye.', text: 'Hattuşa Termal Ankara, Feyziye.' }],
    agents: [{ agent: 'communication', rubric_version: 'r', model: 'm', criteria: [
      { criterion_id: 'COM1', score: 4, reason: 'Karşılama yapıldı.', evidence_segment_ids: [] },
    ] }],
    transcript: { transcription_id: 'tx', segments: [
      { segment_id: 'S1', start_ms: 0, end_ms: 1000, text: 'Hattuşa Termal Ankara, Feyziye.', original_text: 'Hatice Termal Ankara, Feyziye.', speaker: 'representative' },
    ] },
  })));
  render(<DraftScorecardPage callId="call-1" backHref="#" canEdit />);
  await userEvent.click(await screen.findByRole('tab', { name: 'Transkript' }));
  const field = await screen.findByLabelText('1. bölüm metni');
  expect(field).toHaveValue('Hattuşa Termal Ankara, Feyziye.');
  await userEvent.click(screen.getByRole('button', { name: '1. bölümü orijinale döndür' }));
  expect(field).toHaveValue('Hatice Termal Ankara, Feyziye.');
  await userEvent.clear(field);
  await userEvent.type(field, 'Elle yazılmış metin');
  expect(screen.getByText('Orijinal: Hatice Termal Ankara, Feyziye.')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Tümünü orijinale döndür' }));
  expect(field).toHaveValue('Hatice Termal Ankara, Feyziye.');
});

it('names the agents that gave no result', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      Response.json({ ...fixture, call_id: id, failed_agents: ['sales', 'communication'] }));
  render(<DraftScorecardPage callId={id} backHref="#" />);
  expect(await screen.findByText(/AI şu bölümler için sonuç veremedi: Satış, İletişim\./)).toBeVisible();
});

it('does not mention missing agents when every agent answered', async () => {
  render(<DraftScorecardPage callId={id} backHref="#" />);
  await screen.findByRole('tab', { name: 'Puanlar' });
  expect(screen.queryByText(/sonuç veremedi/)).not.toBeInTheDocument();
});

it('waits for a long rerun, says why, and stops asking after the page is left', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    let stage: Record<string, unknown> = { stage: 'evaluating', waiting_for_llm_limit: true };
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = String(url);
      if (path.endsWith('/audio')) return new Response(null, { status: 404 });
      if (path.endsWith('/evaluation/draft')) return Response.json({ ...fixture, call_id: id });
      if (path.endsWith('/transcript') || init?.method === 'POST') return Response.json({ segments: [] });
      return Response.json(stage);
    });
    const view = render(<DraftScorecardPage callId={id} backHref="#" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Yeniden değerlendir' }));

    await act(() => vi.advanceTimersByTimeAsync(200_000));
    expect(screen.getByText('Gemini istek sınırı doldu, bekleniyor…')).toBeVisible();
    expect(screen.queryByText(/hâlâ sürüyor/)).not.toBeInTheDocument();

    stage = { stage: 'evaluating' };
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.queryByText('Gemini istek sınırı doldu, bekleniyor…')).not.toBeInTheDocument();

    stage = { stage: 'evaluation_complete' };
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(screen.getByText('Yeni değerlendirme raporu hazır.')).toBeVisible();

    stage = { stage: 'evaluating' };
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden değerlendir' }));
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    view.unmount();
    const calls = fetchMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(calls + 1);
  } finally {
    vi.useRealTimers();
  }
});

it.each([true, false])('asks for a priority review only when it is needed: %s', async needed => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      Response.json({ ...fixture, call_id: id, review_required: needed }));
  render(<DraftScorecardPage callId={id} backHref="#" />);
  await screen.findByRole('tab', { name: 'Puanlar' });
  expect(Boolean(screen.queryByText('Öncelikli inceleme'))).toBe(needed);
  expect(screen.queryByText(/İnceleme gerek/)).toBeNull();
});

it('loads the scorecard again after an error', async () => {
  let down = true;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      down ? Response.json({}, { status: 500 }) : Response.json({ ...fixture, call_id: id }));
  render(<DraftScorecardPage callId={id} backHref="#/calls" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuda bir sorun oluştu.');
  expect(screen.queryByText('Skor kartı yükleniyor…')).toBeNull();
  expect(screen.getByRole('link', { name: 'Listeye dön' })).toHaveAttribute('href', '#/calls');
  down = false;
  await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
  expect(await screen.findByRole('tab', { name: 'Puanlar' })).toBeVisible();
  expect(screen.queryByText('Skor kartı alınamadı')).toBeNull();
});

it('shows a refused publication as an error, not as a result', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
    String(url).endsWith('/audio') ? new Response(null, { status: 404 }) :
      String(url).includes('/evaluation/publish')
        ? Response.json({ detail: 'Draft changed. Reload and review the latest evaluation.' }, { status: 409 })
        : Response.json({ ...fixture, call_id: id, version: 'v1' }));
  render(<DraftScorecardPage callId={id} backHref="#" canEdit canPublish />);
  await userEvent.click(await screen.findByRole('button', { name: 'Onayla ve yayınla' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'İnceledim, yayınla' }));
  const message = await screen.findByText('Skor kartı siz açtıktan sonra değişti. Sayfayı yenileyip tekrar inceleyin.');
  expect(message.closest('[role=alert]')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Onayla ve yayınla' })).toBeEnabled();
});
