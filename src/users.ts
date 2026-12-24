import { apiFetch } from './api';

export const assignableRoles = ['Kalite Analisti', 'Temsilci'] as const;
export type AssignableRole = (typeof assignableRoles)[number];
export type Role = AssignableRole | 'Company Admin' | 'Super Admin';
export type Team = { id: string; name: string };
export type UserFields = { name: string; email: string; role: AssignableRole; team: string; active: boolean; password?: string };
export type User = Omit<UserFields, 'role' | 'password'> & { id: string; companyId: string; teamId?: string | null; role: Role; date: string };

type ApiUser = {
  id: string; company_id: string; email: string; full_name: string; team_id: string | null;
  role: 'operator' | 'hr' | 'company_admin'; is_active: boolean; created_at: string;
};
const labels = { operator: 'Temsilci', hr: 'Kalite Analisti', company_admin: 'Company Admin' } as const;
const apiRoles = { 'Kalite Analisti': 'hr', Temsilci: 'operator' } as const;

export const companyUsers = {
  async list(signal: AbortSignal) {
    const [teams, rows] = await Promise.all([
      apiFetch<Team[]>('/teams', { signal }), apiFetch<ApiUser[]>('/users', { signal }),
    ]);
    const users: User[] = rows.map(row => ({
      id: row.id, teamId: row.team_id, companyId: row.company_id, name: row.full_name, email: row.email,
      role: labels[row.role], date: row.created_at, active: row.is_active,
      team: teams.find(team => team.id === row.team_id)?.name ?? '',
    }));
    return { teams, users: users.sort((a, b) => b.date.localeCompare(a.date)) };
  },
  save(fields: UserFields, teams: Team[], id?: string) {
    const teamId = teams.find(team => team.name === fields.team)?.id;
    if (fields.team && !teamId) throw new Error('Geçerli bir takım seçin.');
    return apiFetch<ApiUser>(id ? '/users/' + encodeURIComponent(id) : '/users', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify({
        full_name: fields.name.trim(), email: fields.email.trim(), role: apiRoles[fields.role],
        team_id: teamId ?? null, is_active: fields.active, password: id ? undefined : fields.password,
      }),
    });
  },
};
