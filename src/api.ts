import { apiBaseUrl, authToken } from './auth';

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = authToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('Sunucuya ulaşılamadı.', 0);
  }
  if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
  return response.json() as Promise<T>;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === 'object' && 'detail' in body) {
      const detail = (body as { detail: unknown }).detail;
      if (typeof detail === 'string' && detail.trim()) return detail;
      if (Array.isArray(detail)) {
        const first = detail.find(item => item && typeof item === 'object' && 'msg' in item) as { msg?: unknown } | undefined;
        if (typeof first?.msg === 'string' && first.msg.trim()) return first.msg;
      }
    }
  } catch {
    /* The body was not JSON. */
  }
  if (response.status === 401) return 'Oturum doğrulanamadı. API anahtarı yok.';
  return `İstek başarısız (${response.status}).`;
}
