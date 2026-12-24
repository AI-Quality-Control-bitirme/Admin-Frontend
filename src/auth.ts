import { readAnswer, type StatusTexts } from './errors';
import type { Role } from './users';

export type Session = {
  id: string;
  companyId: string;
  companyName: string | null;
  role: Role;
  name: string;
  email: string;
};

export type CompanyRegistration = {
  companyName: string;
  adminFullName: string;
  adminEmail: string;
  adminPassword: string;
};

type ApiRole = 'super_admin' | 'company_admin' | 'hr' | 'operator';
type ApiUser = {
  id: string;
  company_id: string | null;
  email: string;
  full_name: string;
  role: ApiRole;
  is_active: boolean;
};
type LoginResponse = {
  access_token: string;
  token_type: 'bearer';
  expires_in: number;
  user: ApiUser;
  company_name: string | null;
};

const sessionKey = 'rezona-session-v2';
const tokenKey = 'rezona-auth-token';
const roleLabels: Record<ApiRole, Role> = {
  super_admin: 'Super Admin',
  company_admin: 'Company Admin',
  hr: 'Kalite Analisti',
  operator: 'Temsilci',
};

export function apiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  return (configured || 'http://localhost:8001').replace(/\/+$/, '');
}

export function authToken(): string | null {
  try {
    return sessionStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

async function postJson<T>(path: string, body: unknown, own?: StatusTexts): Promise<T> {
  return readAnswer<T>(fetch(`${apiBaseUrl()}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }), own);
}

function toSession(result: Pick<LoginResponse, 'user' | 'company_name'>): Session {
  return {
    id: result.user.id,
    companyId: result.user.company_id ?? '',
    companyName: result.company_name,
    role: roleLabels[result.user.role],
    name: result.user.full_name,
    email: result.user.email,
  };
}

export const sessionEnded = 'rezona:session-ended';

export function endSession() {
  signOut();
  window.dispatchEvent(new Event(sessionEnded));
}

/** A delayed 401 for a previous login must not sign out the new account. */
export async function protectedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = authToken();
  if (!token) {
    endSession();
    return new Response(null, { status: 401 });
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch(apiBaseUrl() + path, { ...init, headers });
  if (response.status === 401 && authToken() === token) endSession();
  return response;
}

// Only schedule local expiry from exp. The server verifies the signature and account.
export function expiresAt(): number {
  try {
    const encoded = authToken()!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(encoded));
    return Number.isFinite(exp) ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export async function restoreSession(signal: AbortSignal): Promise<Session> {
  const response = await protectedFetch('/auth/session', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Oturum doğrulanamadı.');
  return toSession(await response.json());
}

export function requestReset(email: string) {
  return postJson('/auth/forgot-password', { email });
}

export function resetPassword(token: string, password: string) {
  return postJson('/auth/reset-password', { token, new_password: password },
    { 400: 'Bağlantı geçersiz veya süresi dolmuş. Yeni bağlantı isteyin.' });
}

export async function signIn(email: string, password: string): Promise<Session> {
  const result = await postJson<LoginResponse>('/auth/login', { email, password }, { 401: 'E-posta veya parola hatalı.' });
  const session = toSession(result);
  sessionStorage.removeItem(sessionKey);
  sessionStorage.setItem(tokenKey, result.access_token);
  return session;
}

export async function registerCompany(data: CompanyRegistration): Promise<Session> {
  await postJson('/companies/register', {
    company_name: data.companyName,
    admin_full_name: data.adminFullName,
    admin_email: data.adminEmail,
    admin_password: data.adminPassword,
  });
  return signIn(data.adminEmail, data.adminPassword);
}

export function signOut(): void {
  try {
    sessionStorage.removeItem(tokenKey);
    sessionStorage.removeItem(sessionKey);
  } catch {
    // The in-memory React session is still cleared by App.
  }
}
