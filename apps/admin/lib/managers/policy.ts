import type { OperatorRole } from '@/lib/auth/session';
import { canAccessSection } from '@/components/shell/sections';

export function roleCanManageClients(role: OperatorRole | null | undefined): boolean {
  return canAccessSection(role, 'clients');
}

export function canAssignManagers(role: OperatorRole | null | undefined): boolean {
  return role === 'admin';
}

export const BULK_ASSIGN_LIMIT = 200;

export type ManagerFilter = 'all' | 'mine' | 'none' | { managerId: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: string): boolean {
  return UUID_RE.test(v);
}

export function parseManagerFilter(raw: string, fallback: 'all' | 'mine'): ManagerFilter {
  if (raw === 'all' || raw === 'mine' || raw === 'none') return raw;
  if (isUuid(raw)) return { managerId: raw.toLowerCase() };
  return fallback;
}

export function managerFilterValue(f: ManagerFilter): string {
  return typeof f === 'string' ? f : f.managerId;
}

export function sameManagerFilter(a: ManagerFilter, b: ManagerFilter): boolean {
  return managerFilterValue(a) === managerFilterValue(b);
}

export interface ManagerChoice {
  id: string;
  displayName: string;
  role?: string;
  clients: number;
}

const ROLE_SHORT: Record<string, string> = {
  admin: 'админ',
  operator: 'оператор',
  finance_operator: 'финансы',
  support_operator: 'поддержка',
};

export function managerOptionLabel(m: ManagerChoice): string {
  const roleTag = m.role && ROLE_SHORT[m.role] ? ` · ${ROLE_SHORT[m.role]}` : '';
  return `${m.displayName}${roleTag} (${m.clients})`;
}

export interface DashboardManagerScope {
  filter: 'all' | 'mine' | { managerId: string };
  activeManagerId: string | null;
}

export function resolveDashboardManagerScope(params: {
  rawMgr: string | undefined;
  viewerId: string;
  hasOwnClients: boolean;
  staffIds?: readonly string[];
}): DashboardManagerScope {
  const defaultScope: 'mine' | 'all' = params.hasOwnClients ? 'mine' : 'all';
  const parsed = parseManagerFilter(params.rawMgr ?? '', defaultScope);
  const filter = parsed === 'none' ? defaultScope : parsed;
  if (filter === 'all') return { filter: 'all', activeManagerId: null };
  if (filter === 'mine') return { filter: 'mine', activeManagerId: params.viewerId };
  if (filter.managerId === params.viewerId.toLowerCase()) {
    return { filter: 'mine', activeManagerId: params.viewerId };
  }
  if (params.staffIds && !params.staffIds.some((id) => id.toLowerCase() === filter.managerId)) {
    return defaultScope === 'mine'
      ? { filter: 'mine', activeManagerId: params.viewerId }
      : { filter: 'all', activeManagerId: null };
  }
  return { filter, activeManagerId: filter.managerId };
}
