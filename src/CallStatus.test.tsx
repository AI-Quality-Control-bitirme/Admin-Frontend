import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

    expect(await screen.findByText('Transkript oluşturulamadı. Kaydı yeniden yükleyin.')).toBeInTheDocument();
    expect(screen.queryByText(/Audio file not found/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Yeniden değerlendir' })).toBeNull();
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

  it('lets the person ask again after an error', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(403, { detail: 'Insufficient permissions' }))
      .mockResolvedValueOnce(json(200, status('transcribed', { is_terminal: true })))
      .mockResolvedValueOnce(json(200, transcript));
    render(<CallStatusPage callId={callId} pollMs={5} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu işlem için yetkiniz yok.');
    fireEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByText(transcript.transcript_text)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says that the server is down before the first answer', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(500, {}));
    render(<CallStatusPage callId={callId} pollMs={5} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin. Yeniden deneniyor…');
    expect(screen.getByText('Çağrı durumu yükleniyor…')).toBeInTheDocument();
  });

  it('loads the transcript once and keeps polling through evaluation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('transcribed')))
      .mockResolvedValueOnce(json(200, transcript))
      .mockResolvedValueOnce(json(200, status('evaluating')))
      .mockResolvedValueOnce(json(200, status('evaluation_complete')));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('İncelemeye hazır'));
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
    expect(screen.getByRole('alert').textContent)
      .toBe('Değerlendirme tamamlanamadı. Transkript duruyor, yeniden deneyebilirsiniz.');
    // Without the right to manage calls the server would refuse the rerun.
    expect(screen.queryByRole('button', { name: 'Yeniden değerlendir' })).toBeNull();
  });

  it('names a cause that the person can fix', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('failed', { error_message: '{"detail":"the company has no active agent"}' })))
      .mockResolvedValueOnce(json(200, transcript));
    render(<CallStatusPage callId={callId} />);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Şirkette aktif değerlendirme ajanı yok.'));
  });

  /** A failed evaluation; `rerun` answers the POST and may change the stage. */
  function failedCall(rerun: (server: { stage: string }) => Response | Promise<Response>) {
    const server = { stage: 'failed', reruns: 0 };
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (init?.method === 'POST') {
        expect(String(url)).toBe(`http://admin.test/calls/${callId}/evaluation/rerun`);
        server.reruns += 1;
        return rerun(server);
      }
      return String(url).endsWith('/transcript') ? json(200, transcript) : json(200, status(server.stage));
    });
    return server;
  }

  it('starts one new evaluation after a failure and follows it to the end', async () => {
    let release = () => {};
    const gate = new Promise<void>(resolve => { release = resolve; });
    const server = failedCall(async current => {
      await gate;
      current.stage = 'evaluating';
      return json(200, status('evaluating'));
    });
    render(<CallStatusPage callId={callId} pollMs={20} canEditSpeakers />);

    const button = await screen.findByRole('button', { name: 'Yeniden değerlendir' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    release();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Değerlendiriliyor'));
    expect(screen.queryByRole('alert')).toBeNull();
    server.stage = 'evaluation_complete';
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('İncelemeye hazır'));
    expect(server.reruns).toBe(1);
  });

  it('says when the new evaluation could not start and lets the person try again', async () => {
    failedCall(() => json(502, { detail: 'connect ECONNREFUSED' }));
    render(<CallStatusPage callId={callId} canEditSpeakers />);
    fireEvent.click(await screen.findByRole('button', { name: 'Yeniden değerlendir' }));
    expect(await screen.findByText('Yeniden değerlendirme başlatılamadı. Biraz sonra tekrar deneyin.')).toBeInTheDocument();
    expect(screen.queryByText(/ECONNREFUSED/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Yeniden değerlendir' })).toBeEnabled();
  });

  it('follows the evaluation that another person already started', async () => {
    failedCall(current => {
      current.stage = 'evaluating';
      return json(409, { detail: 'Evaluation is already running' });
    });
    render(<CallStatusPage callId={callId} pollMs={20} canEditSpeakers />);
    fireEvent.click(await screen.findByRole('button', { name: 'Yeniden değerlendir' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Değerlendiriliyor'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([['transcribing', true], ['evaluating', true], ['evaluation_complete', false], ['failed', false]])(
    'tells that the page can be left while the work goes on: %s', async (stage, shown) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
        String(url).endsWith('/transcript') ? json(200, transcript) : json(200, status(stage)));
      render(<CallStatusPage callId={callId} />);
      await screen.findByText('call-001.mp3');
      const hint = screen.queryByText('Birkaç dakika sürebilir. Bu sayfadan ayrılabilirsiniz, işlem arkada sürer.');
      expect(Boolean(hint)).toBe(shown);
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
    await waitFor(() => expect(request.mock.calls[2]?.[0]).toBe('http://admin.test/calls/' + callId + '/evaluation/draft'));
    expect(screen.queryByText('Demo skor kartı')).toBeNull();
    // A card without agents opens too: it says why there is no score.
    if (kind === 'ready' || kind === 'empty') {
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
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('İncelemeye hazır'));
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
