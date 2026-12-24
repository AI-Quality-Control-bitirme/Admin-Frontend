import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CallStatusPage } from './CallStatus';

const callId = '6f1c2a5e-0000-4000-8000-000000000001';

function status(stage: string, extra: Record<string, unknown> = {}) {
  return {
    call_id: callId,
    correlation_id: '9b2d7c11-0000-4000-8000-000000000002',
    original_filename: 'call-001.mp3',
    stage,
    is_terminal: stage === 'evaluation_complete' || stage === 'failed',
    error_message: null,
    uploaded_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:05Z',
    ...extra,
  };
}

function json(code: number, body: unknown) {
  return new Response(JSON.stringify(body), { status: code, headers: { 'Content-Type': 'application/json' } });
}

const transcript = {
  call_id: callId,
  correlation_id: '9b2d7c11-0000-4000-8000-000000000002',
  transcription_id: 'aa000000-0000-4000-8000-000000000003',
  transcript_text: 'Merhaba, Ege Mavi Otel, size nasıl yardımcı olabilirim?',
  language: 'tr',
  created_at: '2026-12-08T10:00:09Z',
};

describe('CallStatusPage', () => {
  beforeEach(() => {
    sessionStorage.setItem('rezona-auth-token', 'token-123');
  });

  it('polls until the transcript is ready, showing progress instead of an error', async () => {
    const responses = [
      json(200, status('uploaded')),
      json(200, status('transcribing')),
      json(200, status('transcribed', { is_terminal: true })),
      json(409, { detail: { message: 'Transcription is not ready yet', stage: 'transcribing', error_message: null } }),
      json(200, status('transcribed', { is_terminal: true })),
      json(200, transcript),
    ];
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => responses.shift()!);

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByText('Transkript işleniyor. Hazır olduğunda burada görünecek.')).toBeInTheDocument();
    expect(await screen.findByText(transcript.transcript_text)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Transkript hazır');
    expect(screen.getAllByText('9b2d7c11-0000-4000-8000-000000000002')[0]).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const calls = fetchMock.mock.calls.length;
    expect(calls).toBe(6);
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    expect(fetchMock.mock.calls[0][0]).toBe(`http://admin.test/calls/${callId}`);
    expect(fetchMock.mock.calls[3][0]).toBe(`http://admin.test/calls/${callId}/transcript`);
  });

  it('stops polling and shows the error summary when transcription fails', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('failed', { error_message: 'Audio file not found' })))
      .mockResolvedValueOnce(json(409, { detail: { stage: 'failed' } }));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByText('Transkript oluşturulamadı: Audio file not found')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Başarısız');
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('keeps polling through a temporary network failure', async () => {
    // Hold the retry until the warning and preserved session have been observed.
    let resume!: (response: Response) => void;
    const retry = new Promise<Response>(resolve => { resume = resolve; });
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('transcribing')))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementationOnce(() => retry)
      .mockResolvedValueOnce(json(200, transcript));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByText(/Yeniden deneniyor/)).toBeInTheDocument();
    expect(sessionStorage.getItem('rezona-auth-token')).toBe('token-123');
    resume(json(200, status('transcribed', { is_terminal: true })));
    expect(await screen.findByText(transcript.transcript_text)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Yeniden deneniyor/)).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('shows a clear error for an unknown call and stops polling', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(404, { detail: 'Call not found' }));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Çağrı kaydı bulunamadı.');
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('loads the transcript once and keeps polling through evaluation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('transcribed')))
      .mockResolvedValueOnce(json(200, transcript))
      .mockResolvedValueOnce(json(200, status('evaluating')))
      .mockResolvedValueOnce(json(200, status('evaluation_complete')));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Değerlendirme tamamlandı'));
    expect(screen.getByText(transcript.transcript_text)).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/transcript'))).toHaveLength(1);
  });

  it('shows the transcript on a call reopened after evaluation', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('evaluation_complete')))
      .mockResolvedValueOnce(json(200, transcript));

    render(<CallStatusPage callId={callId} />);

    expect(await screen.findByText(transcript.transcript_text)).toBeInTheDocument();
  });

  it('keeps the transcript visible when evaluation failed', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('failed', { error_message: 'Evaluation unavailable' })))
      .mockResolvedValueOnce(json(200, transcript));

    render(<CallStatusPage callId={callId} />);

    expect(await screen.findByText(transcript.transcript_text)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Değerlendirme tamamlanamadı: Evaluation unavailable');
  });

  it.each(['failed', 'uploaded', 'transcribing', 'transcribed', 'evaluating'])(
    'offers no scorecard for %s', async stage => {
      const request = vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(json(200, status(stage)))
        .mockResolvedValueOnce(json(200, transcript));
      render(<CallStatusPage callId={callId} />);
      await screen.findByText('call-001.mp3');
      expect(screen.queryByRole('link', { name: /skor kartı/i })).toBeNull();
      expect(request.mock.calls.some(([url]) => String(url).includes('/evaluation/draft'))).toBe(false);
    });

  it.each(['ready', 'missing', 'empty', 'wrong'])('checks %s draft before linking', async kind => {
    const draft = {
      call_id: kind === 'wrong' ? 'other' : callId,
      agents: kind === 'empty' ? [] : [{ criteria: [{ criterion_id: 'COM1' }] }],
      transcript: { ...transcript, segments: [] },
    };
    const request = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('evaluation_complete')))
      .mockResolvedValueOnce(json(200, transcript))
      .mockResolvedValueOnce(json(kind === 'missing' ? 409 : 200, draft));
    render(<CallStatusPage callId={callId} />);
    await screen.findByText(transcript.transcript_text);
    expect(request.mock.calls[2][0]).toBe('http://admin.test/calls/' + callId + '/evaluation/draft');
    expect(screen.queryByText('Demo skor kartı')).toBeNull();
    if (kind === 'ready') {
      expect(await screen.findByRole('link', { name: 'Skor kartına git' }))
        .toHaveAttribute('href', '#/calls/' + callId + '/scorecard');
      expect(screen.queryByText('AI taslak skor kartı')).toBeNull();
    } else {
      expect(screen.queryByRole('link', { name: /skor kartı/i })).toBeNull();
    }
  });

  it('says that it waits for the AI limit only while it does', async () => {
    const responses = [
      status('evaluating', { waiting_for_llm_limit: true }),
      status('evaluating', { waiting_for_llm_limit: false }),
    ];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url => String(url).endsWith('/transcript')
      ? json(200, transcript) : json(200, responses.length > 1 ? responses.shift() : responses[0]));
    render(<CallStatusPage callId={callId} pollMs={60} />);
    const notice = 'Gemini istek sınırı doldu, bekleniyor…';
    expect(await screen.findByText(notice)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(notice)).toBeNull());
  });

  it('shows the call date when there is one', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url => String(url).endsWith('/transcript')
      ? json(200, transcript) : json(200, status('transcribed', { is_terminal: true, call_date: '2026-12-01' })));
    render(<CallStatusPage callId={callId} />);
    expect(await screen.findByText('1 Aralık 2026')).toBeInTheDocument();
  });

  it('shows no speaker names until the announcement check is over', async () => {
    const segments = [{ segment_id: 'seg-1', start_ms: 0, end_ms: 11000, text: 'Lütfen hatta kalınız.', speaker: 'customer' }];
    let stage = 'evaluating';
    let release = () => {};
    const draftGate = new Promise<void>(resolve => { release = resolve; });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url => {
      if (String(url).endsWith('/transcript')) return json(200, { ...transcript, segments });
      if (!String(url).endsWith('/evaluation/draft')) return json(200, status(stage));
      await draftGate;
      return json(200, {
        call_id: callId, ivr_segment_ids: ['seg-1'],
        agents: [{ criteria: [{ criterion_id: 'COM1' }] }], transcript: { ...transcript, segments },
      });
    });
    render(<CallStatusPage callId={callId} pollMs={20} canEditSpeakers />);
    const checking = 'Konuşmacılar ve otomatik anonslar kontrol ediliyor…';
    expect(await screen.findByText(checking)).toBeInTheDocument();
    expect(screen.getByText('Lütfen hatta kalınız.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();

    stage = 'evaluation_complete';
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Değerlendirme tamamlandı'));
    expect(screen.getByText(checking)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).toBeNull();

    release();
    expect(await screen.findByText('Telesekreter · Puan dışı')).toBeInTheDocument();
    expect(screen.queryByText(checking)).toBeNull();
  });

  it('labels the automated announcement like the scorecard does', async () => {
    const segments = [
      { segment_id: 'seg-1', start_ms: 0, end_ms: 11000, text: 'Lütfen hatta kalınız.', speaker: 'customer' },
      { segment_id: 'seg-2', start_ms: 11000, end_ms: 13000, text: 'Fiyat alacaktım.', speaker: 'customer' },
    ];
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('evaluation_complete')))
      .mockResolvedValueOnce(json(200, { ...transcript, segments }))
      .mockResolvedValueOnce(json(200, {
        call_id: callId,
        ivr_segment_ids: ['seg-1'],
        agents: [{ criteria: [{ criterion_id: 'COM1' }] }],
        transcript: { ...transcript, segments },
      }));
    render(<CallStatusPage callId={callId} canEditSpeakers />);
    const label = await screen.findByText('Telesekreter · Puan dışı');
    expect(label.closest('li')).toHaveTextContent('Lütfen hatta kalınız.');
    expect(label.closest('li')).toHaveClass('ivr');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
  });
});
