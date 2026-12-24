import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CallUpload } from './CallUpload';

// Every test starts with the list of representatives; the upload itself goes to `fetch`.
const reps = vi.hoisted(() => ({ load: async (): Promise<unknown> => [] }));
vi.mock('./api', async importActual => {
  const actual = await importActual<typeof import('./api')>();
  return { ...actual, apiFetch: (path: string, ...rest: []) => path === '/representatives' ? reps.load() : actual.apiFetch(path, ...rest) };
});

const uploaded = {
  call_id: '6f1c2a5e-0000-4000-8000-000000000001',
  correlation_id: '9b2d7c11-0000-4000-8000-000000000002',
  original_filename: 'call-001.mp3',
  product_id: 'IST-NYE',
  stage: 'uploaded',
  is_terminal: false,
  error_message: null,
  uploaded_at: '2026-12-08T10:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
};

function mp3(name = 'call-001.mp3', size = 32, type = 'audio/mpeg') {
  return new File([new Uint8Array(size)], name, { type });
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('CallUpload', () => {
  beforeEach(() => {
    sessionStorage.setItem('rezona-auth-token', 'token-123');
    reps.load = async () => [{ id: 'rep-1', full_name: 'Test Operator' }];
  });

  it('loads the representatives again after an error', async () => {
    reps.load = async () => { throw new Error('Sunucuda bir sorun oluştu.'); };
    render(<CallUpload />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuda bir sorun oluştu.');
    reps.load = async () => [{ id: 'rep-1', full_name: 'Test Operator' }];
    await userEvent.click(screen.getByRole('button', { name: 'Tekrar dene' }));
    expect(await screen.findByRole('option', { name: 'Test Operator' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('requires an explicit representative before upload', async () => {
    const user = userEvent.setup();
    const request = vi.spyOn(globalThis, 'fetch');
    render(<CallUpload />);
    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.click(screen.getByRole('button', { name: 'Yükle' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Temsilci seçin');
    expect(request).not.toHaveBeenCalled();
  });

  it('requires a product id before upload', async () => {
    const user = userEvent.setup();
    const request = vi.spyOn(globalThis, 'fetch');
    render(<CallUpload />);
    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Ürün kodunu yazın');
    expect(request).not.toHaveBeenCalled();
  });

  it('uploads a valid MP3 and shows the call and correlation ids', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(201, uploaded));
    const user = userEvent.setup();
    render(<CallUpload />);

    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.type(screen.getByLabelText('Ürün kodu'), 'ist-nye');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));

    expect(await screen.findByRole('heading', { name: 'Kayıt yüklendi' })).toBeInTheDocument();
    expect(screen.getByText(/Birkaç dakika sürebilir\. Bu sayfadan ayrılabilirsiniz, işlem arkada sürer\./)).toBeInTheDocument();
    expect(screen.getAllByText(uploaded.call_id)[0]).toBeInTheDocument();
    expect(screen.getAllByText(uploaded.correlation_id)[0]).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'İşlem durumunu izle' }))
      .toHaveAttribute('href', `#/calls/${uploaded.call_id}`);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://admin.test/calls');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer token-123');
    const body = init.body as FormData;
    expect((body.get('audio') as File).name).toBe('call-001.mp3');
    expect(body.get('representative_id')).toBe('rep-1');
    expect(body.get('product_id')).toBe('IST-NYE');
    expect(body.has('external_call_id')).toBe(false);
    expect(body.has('caller_number')).toBe(false);
    expect(body.has('callee_number')).toBe(false);
  });

  it('sends today as the call date unless it is changed or cleared', async () => {
    const now = new Date();
    const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
    const user = userEvent.setup();
    for (const [change, sent] of [[null, today], ['2026-01-05', '2026-01-05'], ['', null]] as const) {
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(201, uploaded));
      const view = render(<CallUpload />);
      const field = screen.getByLabelText('Çağrı tarihi');
      expect(field).toHaveValue(today);
      expect(field).toHaveAttribute('max', today);
      if (change !== null) fireEvent.change(field, { target: { value: change } });
      await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
      await user.selectOptions(await screen.findByRole('combobox'), 'rep-1');
      await user.type(screen.getByLabelText('Ürün kodu'), 'IST-NYE');
      await user.click(screen.getByRole('button', { name: 'Yükle' }));
      await screen.findByRole('heading', { name: 'Kayıt yüklendi' });
      expect(((fetchMock.mock.lastCall as [string, RequestInit])[1].body as FormData).get('call_date')).toBe(sent);
      expect(field).toHaveValue(today);
      view.unmount();
    }
  });

  it('uploads a WAV recorded by a phone system', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      json(201, { ...uploaded, original_filename: 'call.WAV' }),
    );
    const user = userEvent.setup();
    render(<CallUpload />);

    const file = new File([new Uint8Array(32)], 'call.WAV', { type: 'audio/wav' });
    await user.upload(screen.getByLabelText('Ses dosyası'), file);
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.type(screen.getByLabelText('Ürün kodu'), 'KAZ-SUP');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));

    expect(await screen.findByRole('heading', { name: 'Kayıt yüklendi' })).toBeInTheDocument();
    const form = fetchMock.mock.calls[0][1]?.body as FormData;
    const audio = form.get('audio') as File;
    expect(audio.name).toBe(file.name);
    expect(audio.type).toBe(file.type);
    expect(audio.size).toBe(file.size);
  });

  it('rejects an unsupported file inline without calling the API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup({ applyAccept: false });
    render(<CallUpload />);

    await user.upload(
      screen.getByLabelText('Ses dosyası'),
      new File([new Uint8Array(32)], 'call.flac', { type: 'audio/flac' }),
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Yalnızca MP3');
    expect(screen.getByRole('button', { name: 'Yükle' })).toBeDisabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects an oversize file inline without calling the API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<CallUpload />);

    await user.upload(screen.getByLabelText('Ses dosyası'), mp3('big.mp3', 1024 * 1024 + 1));

    expect(screen.getByRole('alert')).toHaveTextContent('1 MB sınırını aşıyor');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains in Turkish why the server rejects the file', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(json(415, { detail: 'File content is not a valid MP3 stream' }));
    const user = userEvent.setup();
    render(<CallUpload />);

    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.type(screen.getByLabelText('Ürün kodu'), 'IST-NYE');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Yalnızca MP3');
    expect(alert).not.toHaveTextContent('File content');
    expect(screen.queryByRole('heading', { name: 'Kayıt yüklendi' })).not.toBeInTheDocument();
  });

  it('shows a network error when the Admin Service cannot be reached', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
    const user = userEvent.setup();
    render(<CallUpload />);

    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.type(screen.getByLabelText('Ürün kodu'), 'IST-NYE');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuya ulaşılamadı');
  });

  it('does not upload without a session token', async () => {
    sessionStorage.clear();
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const user = userEvent.setup();
    render(<CallUpload />);

    await user.upload(screen.getByLabelText('Ses dosyası'), mp3());
    await user.selectOptions(screen.getByRole('combobox'), 'rep-1');
    await user.type(screen.getByLabelText('Ürün kodu'), 'IST-NYE');
    await user.click(screen.getByRole('button', { name: 'Yükle' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Oturum süresi doldu');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
