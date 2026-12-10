import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { SpeakerTranscript } from './SpeakerTranscript';
import { saveSpeakerCorrections, type CallTranscript } from './calls';

vi.mock('./calls', () => ({ saveSpeakerCorrections: vi.fn() }));

const transcript: CallTranscript = {
  transcriptionId: 'transcript-1',
  text: 'Merhaba.',
  language: 'tr',
  createdAt: '2026-12-09T10:00:00Z',
  segments: [
    { segment_id: 'segment-1', start_ms: 0, end_ms: 1100, text: 'Merhaba.', speaker: 'customer' },
  ],
};

it('saves the changed role against the current transcript', async () => {
  const user = userEvent.setup();
  vi.mocked(saveSpeakerCorrections).mockResolvedValue({
    ...transcript,
    segments: [{ ...transcript.segments[0], speaker: 'representative' }],
  });
  render(<SpeakerTranscript callId="call-1" transcript={transcript} canEdit />);
  const save = screen.getByRole('button', { name: 'Rolleri kaydet' });
  expect(save).toBeDisabled();
  const speaker = screen.getByRole('combobox', { name: '1. bölümün konuşmacısı' });
  await user.selectOptions(speaker, 'representative');
  await user.click(save);
  expect(saveSpeakerCorrections).toHaveBeenCalledWith('call-1', 'transcript-1', {
    'segment-1': 'representative',
  });
  await waitFor(() => expect(save).toBeDisabled());
  expect(speaker).toHaveValue('representative');
});

it('shows role and timing without edit controls for a read-only user', () => {
  render(<SpeakerTranscript callId="call-1" transcript={transcript} canEdit={false} />);
  expect(screen.getByText('Müşteri')).toBeVisible();
  expect(screen.getByText('0:00 – 0:01')).toBeVisible();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});
