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
  hr: 'HR',
  operator: 'Operator',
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

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json() as { detail?: string | Array<{ msg?: string }> };
    if (typeof body.detail === 'string') return body.detail;
    if (Array.isArray(body.detail)) {
      const messages = body.detail.map(item => item.msg).filter(Boolean);
      if (messages.length) return messages.join(' ');
    }
  } catch {
    // Fall back to the status-specific message below.
  }
  if (response.status === 401) return 'E-posta veya parola hatalı.';
  if (response.status === 403) return 'Bu hesapla giriş yapılamıyor.';
  if (response.status === 409) return 'Şirket adı veya e-posta zaten kayıtlı.';
  return `İşlem tamamlanamadı (HTTP ${response.status}).`;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Admin Service’e ulaşılamadı. Backend’in çalıştığını kontrol edin.');
  }
  if (!response.ok) throw new Error(await errorMessage(response));
  return await response.json() as T;
}

function toSession(result: LoginResponse): Session {
  return {
    id: result.user.id,
    companyId: result.user.company_id ?? '',
    companyName: result.company_name,
    role: roleLabels[result.user.role],
    name: result.user.full_name,
    email: result.user.email,
  };
}

function persist(result: LoginResponse, session: Session): void {
  sessionStorage.setItem(tokenKey, result.access_token);
  sessionStorage.setItem(sessionKey, JSON.stringify(session));
}

export function restoreSession(): Session | null {
  try {
    const token = sessionStorage.getItem(tokenKey);
    const serialized = sessionStorage.getItem(sessionKey);
    if (!token || !serialized) return null;
    const session = JSON.parse(serialized) as Partial<Session>;
    if (
      typeof session.id !== 'string' ||
      typeof session.companyId !== 'string' ||
      typeof session.name !== 'string' ||
      typeof session.email !== 'string' ||
      !Object.values(roleLabels).includes(session.role as Role)
    ) return null;
    return session as Session;
  } catch {
    return null;
  }
}

export async function signIn(email: string, password: string): Promise<Session> {
  const result = await postJson<LoginResponse>('/auth/login', { email, password });
  const session = toSession(result);
  persist(result, session);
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
