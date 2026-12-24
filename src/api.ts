import { protectedFetch } from './auth';
import { readAnswer, type StatusTexts } from './errors';

export async function apiFetch<T>(path: string, init: RequestInit = {}, own?: StatusTexts): Promise<T> {
  const headers = new Headers(init.headers);
  // The browser itself sets the type of a form with a file.
  if (typeof init.body === 'string' && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  return readAnswer<T>(protectedFetch(path, { ...init, headers }), own);
}
