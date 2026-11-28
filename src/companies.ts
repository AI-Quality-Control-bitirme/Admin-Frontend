import { company, companyUsers } from './users';

export type CompanyMemberRole = 'Company Admin' | 'HR' | 'Operator';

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

export type DemoOverride = 'empty' | 'error' | null;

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
  hr: 'HR',
  operator: 'Operator',
};

function mapApiUser(user: ApiUser): CompanyMember {
  return {
    id: user.id,
    fullName: user.full_name,
    email: user.email,
    role: apiRoleLabels[user.role] ?? 'Operator',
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

const staticCompanies: ReadonlyArray<CompanyDetail> = [
  {
    id: 'ege-kiyi-resort',
    name: 'Ege Kıyı Resort',
    createdAt: '2026-10-12T08:30:00.000Z',
    updatedAt: '2026-11-24T14:15:00.000Z',
    admin: {
      id: 'ege-admin',
      fullName: 'Mehmet Kaya',
      email: 'mehmet.kaya@egekiyi.example',
      createdAt: '2026-10-12T08:30:00.000Z',
    },
    userCount: 4,
    users: [
      { id: 'ege-admin', fullName: 'Mehmet Kaya', email: 'mehmet.kaya@egekiyi.example', role: 'Company Admin', isActive: true, createdAt: '2026-10-12T08:30:00.000Z' },
      { id: 'ege-hr-1', fullName: 'Seda Aydın', email: 'seda.aydin@egekiyi.example', role: 'HR', isActive: true, createdAt: '2026-10-14T10:05:00.000Z' },
      { id: 'ege-op-1', fullName: 'Burak Yılmaz', email: 'burak.yilmaz@egekiyi.example', role: 'Operator', isActive: true, createdAt: '2026-10-18T11:40:00.000Z' },
      { id: 'ege-op-2', fullName: 'Dilan Çelik', email: 'dilan.celik@egekiyi.example', role: 'Operator', isActive: false, createdAt: '2026-11-02T09:12:00.000Z' },
    ],
  },
  {
    id: 'kapadokya-tas-konak',
    name: 'Kapadokya Taş Konak',
    createdAt: '2026-10-28T11:20:00.000Z',
    updatedAt: '2026-11-22T16:45:00.000Z',
    admin: {
      id: 'kap-admin',
      fullName: 'Zeynep Arslan',
      email: 'zeynep@kapadokyakonak.example',
      createdAt: '2026-10-28T11:20:00.000Z',
    },
    userCount: 3,
    users: [
      { id: 'kap-admin', fullName: 'Zeynep Arslan', email: 'zeynep@kapadokyakonak.example', role: 'Company Admin', isActive: true, createdAt: '2026-10-28T11:20:00.000Z' },
      { id: 'kap-hr-1', fullName: 'Hakan Demir', email: 'hakan@kapadokyakonak.example', role: 'HR', isActive: true, createdAt: '2026-11-01T13:00:00.000Z' },
      { id: 'kap-op-1', fullName: 'Melis Şen', email: 'melis@kapadokyakonak.example', role: 'Operator', isActive: true, createdAt: '2026-11-05T15:30:00.000Z' },
    ],
  },
  {
    id: 'bogazici-grand-hotel',
    name: 'Boğaziçi Grand Hotel',
    createdAt: '2026-11-04T09:15:00.000Z',
    updatedAt: '2026-11-26T10:10:00.000Z',
    admin: {
      id: 'bog-admin',
      fullName: 'Caner Öztürk',
      email: 'caner@bogazicigrand.example',
      createdAt: '2026-11-04T09:15:00.000Z',
    },
    userCount: 5,
    users: [
      { id: 'bog-admin', fullName: 'Caner Öztürk', email: 'caner@bogazicigrand.example', role: 'Company Admin', isActive: true, createdAt: '2026-11-04T09:15:00.000Z' },
      { id: 'bog-hr-1', fullName: 'Nehir Koç', email: 'nehir@bogazicigrand.example', role: 'HR', isActive: true, createdAt: '2026-11-06T08:45:00.000Z' },
      { id: 'bog-hr-2', fullName: 'Emre Acar', email: 'emre@bogazicigrand.example', role: 'HR', isActive: true, createdAt: '2026-11-08T12:20:00.000Z' },
      { id: 'bog-op-1', fullName: 'Cansu Karaca', email: 'cansu@bogazicigrand.example', role: 'Operator', isActive: true, createdAt: '2026-11-12T10:00:00.000Z' },
      { id: 'bog-op-2', fullName: 'Yusuf Eren', email: 'yusuf@bogazicigrand.example', role: 'Operator', isActive: true, createdAt: '2026-11-19T14:50:00.000Z' },
    ],
  },
  {
    id: 'antalya-palmiye-suites',
    name: 'Antalya Palmiye Suites',
    createdAt: '2026-11-18T15:00:00.000Z',
    updatedAt: '2026-11-25T17:30:00.000Z',
    admin: {
      id: 'ant-admin',
      fullName: 'Elif Şahin',
      email: 'elif@antalyapalmiye.example',
      createdAt: '2026-11-18T15:00:00.000Z',
    },
    userCount: 2,
    users: [
      { id: 'ant-admin', fullName: 'Elif Şahin', email: 'elif@antalyapalmiye.example', role: 'Company Admin', isActive: true, createdAt: '2026-11-18T15:00:00.000Z' },
      { id: 'ant-op-1', fullName: 'Kaan Polat', email: 'kaan@antalyapalmiye.example', role: 'Operator', isActive: true, createdAt: '2026-11-20T11:10:00.000Z' },
    ],
  },
];

function buildRezonaDemoCompany(): CompanyDetail {
  const existingUsers = companyUsers.list(company.id);
  const admin: CompanyAdminInfo = {
    id: 'company-admin',
    fullName: 'Rezona Yöneticisi',
    email: company.adminEmail,
    createdAt: '2026-09-15T09:00:00.000Z',
  };
  const members: CompanyMember[] = [
    {
      id: admin.id,
      fullName: admin.fullName,
      email: admin.email,
      role: 'Company Admin',
      isActive: true,
      createdAt: admin.createdAt,
    },
    ...existingUsers.map<CompanyMember>(user => ({
      id: user.id,
      fullName: user.name,
      email: user.email,
      role: user.role === 'Company Admin' || user.role === 'HR' ? user.role : 'Operator',
      isActive: user.active,
      createdAt: user.date,
    })),
  ];
  const latestUpdate = existingUsers[0]?.date ?? admin.createdAt;
  return {
    id: company.id,
    name: `${company.name} Otel`,
    createdAt: admin.createdAt,
    updatedAt: latestUpdate,
    admin,
    userCount: members.length,
    users: members,
  };
}

function getDemoCompanies(): CompanyDetail[] {
  return [buildRezonaDemoCompany(), ...staticCompanies].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
}

function apiConfig(): { baseUrl: string; token: string } | null {
  const baseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  try {
    const token = sessionStorage.getItem('rezona-auth-token') ?? '';
    return token ? { baseUrl, token } : null;
  } catch {
    return null;
  }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('İstek iptal edildi.', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      window.clearTimeout(timer);
      reject(new DOMException('İstek iptal edildi.', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchJson<T>(url: string, token: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal,
  });
  if (response.status === 401) throw new Error('Oturum süresi doldu. Lütfen yeniden giriş yapın.');
  if (response.status === 403) throw new Error('Bu verilere yalnızca Super Admin erişebilir.');
  if (response.status === 404) throw new Error('Seçilen şirket bulunamadı.');
  if (!response.ok) throw new Error(`Şirket verileri alınamadı (HTTP ${response.status}).`);
  return (await response.json()) as T;
}

export async function fetchCompanies(options: {
  signal?: AbortSignal;
  demoOverride?: DemoOverride;
} = {}): Promise<CompanySummary[]> {
  const { signal, demoOverride = null } = options;
  const api = apiConfig();

  if (api && !demoOverride) {
    const data = await fetchJson<ApiCompanySummary[]>(`${api.baseUrl}/companies`, api.token, signal);
    return data.map(item => ({
      id: item.id,
      name: item.name,
      createdAt: item.created_at,
      admin: mapApiAdmin(item.admin),
      userCount: item.user_count,
    }));
  }

  await wait(160, signal);
  if (demoOverride === 'error') {
    throw new Error('Şirket listesi şu anda yüklenemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.');
  }
  if (demoOverride === 'empty') {
    return [];
  }

  return getDemoCompanies().map(({ id, name, createdAt, admin, userCount }) => ({
    id,
    name,
    createdAt,
    admin,
    userCount,
  }));
}

export async function fetchCompanyDetail(
  companyId: string,
  options: { signal?: AbortSignal; demoOverride?: DemoOverride } = {}
): Promise<CompanyDetail> {
  const { signal, demoOverride = null } = options;
  const api = apiConfig();

  if (api && !demoOverride) {
    const item = await fetchJson<ApiCompanyDetail>(
      `${api.baseUrl}/companies/${encodeURIComponent(companyId)}`,
      api.token,
      signal
    );
    return {
      id: item.id,
      name: item.name,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      admin: mapApiAdmin(item.admin),
      userCount: item.user_count,
      users: item.users.map(mapApiUser),
    };
  }

  await wait(140, signal);
  if (demoOverride === 'error') {
    throw new Error('Şirket detayları alınırken bir hata oluştu. Lütfen tekrar deneyin.');
  }

  const found = getDemoCompanies().find(item => item.id === companyId);
  if (!found) {
    throw new Error('İstenen şirket kaydı bulunamadı.');
  }
  return found;
}
