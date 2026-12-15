'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Select, cn } from '@broker/ui';
import { managerOptionLabel, type ManagerChoice } from '@/lib/managers/policy';

export function DashboardScopeBar({
  value,
  viewerId,
  hasOwnClients,
  ownClientsCount,
  staff,
}: {
  value: string;
  viewerId: string;
  hasOwnClients: boolean;
  ownClientsCount: number;
  staff: ManagerChoice[];
}) {
  const router = useRouter();
  const others = staff.filter((m) => m.id !== viewerId);

  function go(next: string) {
    router.push(next ? `/?mgr=${encodeURIComponent(next)}` : '/');
  }

  return (
    <div className="border-border bg-elevated flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-muted mr-1 text-xs font-medium">Показать:</span>
        <Link
          href="/?mgr=mine"
          className={cn(
            'inline-flex h-8 items-center rounded-md px-3 text-xs font-medium transition-colors',
            value === 'mine'
              ? 'bg-accent text-on-accent'
              : 'text-secondary hover:bg-primary/5 hover:text-primary',
          )}
        >
          Мои клиенты ({ownClientsCount})
        </Link>
        <Link
          href="/?mgr=all"
          className={cn(
            'inline-flex h-8 items-center rounded-md px-3 text-xs font-medium transition-colors',
            value === 'all'
              ? 'bg-accent text-on-accent'
              : 'text-secondary hover:bg-primary/5 hover:text-primary',
          )}
        >
          Все клиенты
        </Link>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="dashboard-mgr" className="text-muted text-xs">
          Фильтр по сотруднику:
        </label>
        <Select
          id="dashboard-mgr"
          controlSize="compact"
          value={value}
          onChange={(e) => go(e.target.value)}
          className="w-56"
        >
          <option value="all">Все клиенты</option>
          <option value="mine">Мои клиенты ({ownClientsCount})</option>
          {others.map((m) => (
            <option key={m.id} value={m.id}>
              {managerOptionLabel(m)}
            </option>
          ))}
        </Select>
        {hasOwnClients && value === 'mine' ? (
          <Link href="/my-clients" className="text-accent whitespace-nowrap text-xs font-medium hover:underline">
            Мои клиенты и сделки →
          </Link>
        ) : null}
      </div>
    </div>
  );
}
