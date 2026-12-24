/** The only place that turns a failed request into a text for the person. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly detail?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Texts of one request for some statuses. They replace the general ones. */
export type StatusTexts = Record<number, string>;

const texts: StatusTexts = {
  401: 'Oturum süresi doldu. Lütfen yeniden giriş yapın.',
  403: 'Bu işlem için yetkiniz yok.',
  404: 'Kayıt bulunamadı.',
  409: 'Bu kayıt siz açtıktan sonra değişti. Sayfayı yenileyin.',
  422: 'Girilen bilgiler geçersiz. Alanları kontrol edin.',
};

// Answers of the backend that say more than their status. Any other answer stays off the screen.
const translations: Record<string, string> = {
  'User account is inactive': 'Bu hesap pasif. Şirket yöneticinizle görüşün.',
  'This e-mail address is already in use': 'Bu e-posta adresi zaten kullanılıyor.',
  'A company with this name is already registered': 'Bu şirket adı zaten kayıtlı.',
  'Company name or e-mail address is already in use': 'Şirket adı veya e-posta adresi zaten kayıtlı.',
  'Password must be at most 72 bytes': 'Parola en fazla 72 bayt olabilir.',
  'Team name already in use': 'Bu takım adı zaten kullanılıyor.',
  'Select an active representative in your company': 'Şirketinizden aktif bir temsilci seçin.',
  'The call date is in the future': 'Çağrı tarihi gelecekte olamaz.',
  'Uploaded audio file is empty': 'Ses dosyası boş.',
  'Call not found': 'Çağrı kaydı bulunamadı.',
  'Call is no longer available in the STT Service': 'Çağrı kaydı bulunamadı.',
  'STT Service is unreachable': 'Ses servisine şu anda ulaşılamıyor. Biraz sonra tekrar deneyin.',
  'Evaluation is already running': 'Değerlendirme zaten sürüyor.',
  'Draft changed. Reload and review the latest evaluation.':
    'Skor kartı siz açtıktan sonra değişti. Sayfayı yenileyip tekrar inceleyin.',
  'A completed, scored call with a representative is required':
    'Yalnızca puanlanmış ve temsilcisi belli olan çağrılar yayınlanabilir.',
};

function translated(detail: unknown): string | undefined {
  const known = (Array.isArray(detail) ? detail.map(item => item?.msg) : [detail])
    .find((text): text is string => typeof text === 'string')?.replace(/^Value error, /, '');
  return known && Object.hasOwn(translations, known) ? translations[known] : undefined;
}

function explain(status: number, detail: unknown, own: StatusTexts): string {
  return own[status] ?? translated(detail) ?? texts[status]
    ?? (status >= 500 ? 'Sunucuda bir sorun oluştu. Biraz sonra tekrar deneyin.' : `İşlem tamamlanamadı (HTTP ${status}).`);
}

/** The JSON answer of a request. A cancelled request stays an AbortError. */
export async function readAnswer<T>(request: Promise<Response>, own: StatusTexts = {}): Promise<T> {
  const failed = (cause: unknown, message: string, status: number) =>
    cause instanceof DOMException && cause.name === 'AbortError' ? cause : new ApiError(message, status);
  const response = await request.catch(cause => {
    throw failed(cause, 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.', 0);
  });
  if (!response.ok) {
    const detail = await response.json().then(body => body?.detail, () => undefined);
    throw new ApiError(explain(response.status, detail, own), response.status, detail);
  }
  return response.json().catch(cause => {
    throw failed(cause, 'Sunucudan beklenmeyen bir cevap geldi. Biraz sonra tekrar deneyin.', response.status);
  });
}
