import { apiFetch } from './api';

export type CompanyMemberRole = 'Company Admin' | 'Kalite Analisti' | 'Temsilci';

export type CompanyMember = {
  id: string;
  fullName: string;
  email: string;
  role: CompanyMemberRole;
  isActive: boolean;
  createdAt: string;
};

export type CompanyAdminInfo = {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
};

export type CompanySummary = {
  id: string;
  name: string;
  createdAt: string;
  admin: CompanyAdminInfo | null;
  userCount: number;
};

export type CompanyDetail = CompanySummary & {
  updatedAt: string;
  users: CompanyMember[];
};


type ApiUser = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
};

type ApiCompanySummary = {
  id: string;
  name: string;
  created_at: string;
  admin: ApiUser | null;
  user_count: number;
};

type ApiCompanyDetail = ApiCompanySummary & {
  updated_at: string;
  users: ApiUser[];
};

const apiRoleLabels: Record<string, CompanyMemberRole> = {
  company_admin: 'Company Admin',
  hr: 'Kalite Analisti',
  operator: 'Temsilci',
};

function mapApiUser(user: ApiUser): CompanyMember {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: apiRoleLabels[user.role] ?? 'Temsilci',
    isActive: user.is_active,
    createdAt: user.created_at,
  };
}

function mapApiAdmin(user: ApiUser | null): CompanyAdminInfo | null {
  if (!user) return null;
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    createdAt: user.created_at,
  };
}

function summary(item: ApiCompanySummary): CompanySummary {
  return { id: item.id, name: item.name, createdAt: item.created_at,
    admin: mapApiAdmin(item.admin), userCount: item.user_count };
}

export async function fetchCompanies(options: { signal?: AbortSignal } = {}) {
  return (await apiFetch<ApiCompanySummary[]>('/companies', options)).map(summary);
}

export async function fetchCompanyDetail(companyId: string, options: { signal?: AbortSignal } = {}): Promise<CompanyDetail> {
  const item = await apiFetch<ApiCompanyDetail>('/companies/' + encodeURIComponent(companyId), options);
  return { ...summary(item), updatedAt: item.updated_at, users: item.users.map(mapApiUser) };
}
