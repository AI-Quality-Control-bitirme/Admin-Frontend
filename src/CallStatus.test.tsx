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
    is_terminal: stage === 'transcribed' || stage === 'failed',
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
      json(200, status('transcribed')),
      json(409, { detail: { message: 'Transcription is not ready yet', stage: 'transcribing', error_message: null } }),
      json(200, status('transcribed')),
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
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(200, status('failed', { error_message: 'Audio file not found' })),
    );

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByText('Transkript oluşturulamadı: Audio file not found')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Başarısız');
    await new Promise(resolve => setTimeout(resolve, 30));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps polling through a temporary network failure', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json(200, status('transcribing')))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(json(200, status('transcribed')))
      .mockResolvedValueOnce(json(200, transcript));

    render(<CallStatusPage callId={callId} pollMs={5} />);

    expect(await screen.findByText(/Yeniden deneniyor/)).toBeInTheDocument();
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
});
