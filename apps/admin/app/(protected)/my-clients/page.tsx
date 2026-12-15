import Link from 'next/link';
import {
  DataTable,
  EmptyState,
  Money,
  PageHeader,
  Panel,
  StatusBadge,
  type DataTableColumn,
} from '@broker/ui';
import { requireSection } from '@/lib/auth/section-guard';
import { terminalReader } from '@/lib/crypto/runtime';
import {
  getMyClientsSummary,
  listManagerRealPositions,
  listManagerRealTrades,
  listMyClients,
  type ManagerRealPositionRow,
  type ManagerRealTradeRow,
  type MyClientRow,
} from '@/lib/managers/queries';
import { fmtDateTime, fmtRelativeDay } from '@/lib/ui/format';
import { MyClientsKpis } from '../_managers/MyClientsSection';

export const dynamic = 'force-dynamic';

const LIVE_CAP = 25;

function fmtNumber(n: number): string {
  return n.toLocaleString('ru-RU', { maximumFractionDigits: 6 });
}

interface ClientWithOpenCount extends MyClientRow {
  openPositions: number | null;
}

const CLIENT_COLUMNS: DataTableColumn<ClientWithOpenCount>[] = [
  {
    key: 'name',
    header: 'Клиент',
    cell: (c) => (
      <Link href={`/clients/${c.userId}`} className="group block min-w-0">
        <span className="text-primary group-hover:text-accent block truncate font-medium">{c.fullName}</span>
        <span className="text-muted block truncate text-xs">{c.email}</span>
      </Link>
    ),
  },
  { key: 'kyc', header: 'KYC', width: '8.5rem', cell: (c) => <StatusBadge status={c.kyc} /> },
  {
    key: 'balance',
    header: 'Реальный счёт, USDT',
    numeric: true,
    width: '9.5rem',
    cell: (c) => <Money minor={c.balanceMinor} currency="USDT" hideCurrency />,
  },
  {
    key: 'open',
    header: 'Открыто позиций',
    numeric: true,
    width: '8.5rem',
    cell: (c) =>
      c.openPositions === null ? (
        <span className="text-muted">—</span>
      ) : c.openPositions > 0 ? (
        <span className="text-primary font-medium tabular-nums">{c.openPositions}</span>
      ) : (
        <span className="text-muted tabular-nums">0</span>
      ),
  },
  {
    key: 'deposit',
    header: 'Последний депозит',
    width: '9rem',
    cell: (c) =>
      c.lastDepositAt ? (
        <span className="text-secondary tabular-nums">{fmtRelativeDay(c.lastDepositAt)}</span>
      ) : (
        <span className="text-muted">не было</span>
      ),
  },
  {
    key: 'login',
    header: 'Последний вход',
    width: '9.5rem',
    cell: (c) =>
      c.lastLoginAt ? (
        <span className="text-secondary tabular-nums">{fmtDateTime(c.lastLoginAt)}</span>
      ) : (
        <span className="text-muted">никогда</span>
      ),
  },
  {
    key: 'go',
    header: <span className="sr-only">Действия</span>,
    align: 'right',
    width: '10rem',
    cell: (c) => (
      <span className="inline-flex items-center gap-3 text-[13px] font-medium">
        <Link href={`/clients/${c.userId}?tab=trading`} className="text-accent hover:underline">
          Сделки
        </Link>
        <Link href={`/clients/${c.userId}`} className="text-secondary hover:text-primary">
          Карточка →
        </Link>
      </span>
    ),
  },
];

const POSITION_COLUMNS: DataTableColumn<ManagerRealPositionRow>[] = [
  {
    key: 'client',
    header: 'Клиент',
    cell: (p) => (
      <Link href={`/clients/${p.userId}?tab=trading`} className="group block min-w-0">
        <span className="text-primary group-hover:text-accent block truncate font-medium">{p.clientName}</span>
        <span className="text-muted block truncate text-xs">{p.clientEmail}</span>
      </Link>
    ),
  },
  { key: 'symbol', header: 'Инструмент', width: '8rem', cell: (p) => <span className="font-medium">{p.symbol}</span> },
  {
    key: 'side',
    header: 'Сторона',
    width: '7rem',
    cell: (p) => (
      <span className={p.side === 'buy' ? 'text-positive font-medium' : 'text-negative font-medium'}>
        {p.side === 'buy' ? '▲ Покупка' : '▼ Продажа'}
      </span>
    ),
  },
  {
    key: 'volume',
    header: 'Объём',
    numeric: true,
    width: '7rem',
    cell: (p) => <span className="tabular-nums">{fmtNumber(p.volume)}</span>,
  },
  {
    key: 'entry',
    header: 'Цена входа',
    numeric: true,
    width: '8rem',
    cell: (p) => <span className="tabular-nums">{fmtNumber(p.entryPrice)}</span>,
  },
  {
    key: 'mark',
    header: 'Текущая цена',
    numeric: true,
    width: '8rem',
    cell: (p) => (
      <span className="tabular-nums">{p.currentPrice !== null ? fmtNumber(p.currentPrice) : '—'}</span>
    ),
  },
  {
    key: 'pnl',
    header: 'P&L, USD',
    numeric: true,
    width: '8.5rem',
    cell: (p) =>
      p.pnlCents !== null ? (
        <Money
          minor={p.pnlCents}
          currency="USD"
          hideCurrency
          signed
          className={p.pnlCents > 0 ? 'text-positive' : p.pnlCents < 0 ? 'text-negative' : undefined}
        />
      ) : (
        <span className="text-muted">—</span>
      ),
  },
];

const TRADE_COLUMNS: DataTableColumn<ManagerRealTradeRow>[] = [
  {
    key: 'at',
    header: 'Время',
    numeric: true,
    align: 'left',
    width: '9.5rem',
    cell: (t) => <span className="text-secondary tabular-nums">{fmtDateTime(t.executedAt)}</span>,
  },
  {
    key: 'client',
    header: 'Клиент',
    cell: (t) => (
      <Link href={`/clients/${t.userId}?tab=trading`} className="group block min-w-0">
        <span className="text-primary group-hover:text-accent block truncate font-medium">{t.clientName}</span>
        <span className="text-muted block truncate text-xs">{t.clientEmail}</span>
      </Link>
    ),
  },
  { key: 'symbol', header: 'Инструмент', width: '8rem', cell: (t) => <span className="font-medium">{t.symbol}</span> },
  {
    key: 'side',
    header: 'Сторона',
    width: '7rem',
    cell: (t) => (
      <span className={t.side === 'buy' ? 'text-positive font-medium' : 'text-negative font-medium'}>
        {t.side === 'buy' ? '▲ Покупка' : '▼ Продажа'}
      </span>
    ),
  },
  {
    key: 'volume',
    header: 'Объём',
    numeric: true,
    width: '7rem',
    cell: (t) => <span className="tabular-nums">{fmtNumber(t.volume)}</span>,
  },
  {
    key: 'price',
    header: 'Цена',
    numeric: true,
    width: '8rem',
    cell: (t) => <span className="tabular-nums">{fmtNumber(t.price)}</span>,
  },
  {
    key: 'pnl',
    header: 'P&L, USD',
    numeric: true,
    width: '8.5rem',
    cell: (t) =>
      t.realizedPnlCents !== null ? (
        <Money
          minor={t.realizedPnlCents}
          currency="USD"
          hideCurrency
          signed
          className={
            t.realizedPnlCents > 0 ? 'text-positive' : t.realizedPnlCents < 0 ? 'text-negative' : undefined
          }
        />
      ) : (
        <span className="text-muted">—</span>
      ),
  },
];

export default async function MyClientsPage() {
  const operator = await requireSection('my_clients');
  const [summary, clients, projectionPositions, trades] = await Promise.all([
    getMyClientsSummary(operator.operatorId),
    listMyClients(operator.operatorId, 200),
    listManagerRealPositions(operator.operatorId, 100),
    listManagerRealTrades(operator.operatorId, 50),
  ]);

  // Забираем живые открытые позиции из терминала для клиентов с реальным счётом (до LIVE_CAP),
  // с мягким фолбэком на проекцию БД при недоступности терминала.
  const reader = terminalReader();
  const liveCandidates = clients.filter((c) => c.balanceMinor !== null).slice(0, LIVE_CAP);
  const liveResults = await Promise.all(
    liveCandidates.map(async (c) => {
      const res = await reader
        .accounts(c.userId)
        .catch(() => ({ state: 'unavailable' as const, reason: 'network' as const }));
      return { client: c, res };
    }),
  );

  const liveOpenByUser = new Map<string, number>();
  const livePositions: ManagerRealPositionRow[] = [];
  const liveCoveredUsers = new Set<string>();
  let anyLive = false;

  for (const { client, res } of liveResults) {
    if (res.state !== 'ok') continue;
    const real = res.accounts.find((a) => a.kind === 'real');
    if (!real) continue;
    anyLive = true;
    liveCoveredUsers.add(client.userId);
    const list = real.positions ?? [];
    liveOpenByUser.set(client.userId, real.openPositions ?? list.length);
    for (const p of list) {
      livePositions.push({
        id: `${client.userId}:${p.id}`,
        userId: client.userId,
        clientName: client.fullName,
        clientEmail: client.email,
        symbol: p.symbol,
        side: p.side,
        volume: p.volume,
        entryPrice: p.entryPrice,
        currentPrice: p.markPrice,
        pnlCents: p.unrealizedPnlMinor,
        updatedAt: null,
      });
    }
  }

  const fallbackPositions = projectionPositions.filter((p) => !liveCoveredUsers.has(p.userId));
  const openPositions: ManagerRealPositionRow[] = [...livePositions, ...fallbackPositions];

  const projectionCountByUser = new Map<string, number>();
  for (const p of fallbackPositions) {
    projectionCountByUser.set(p.userId, (projectionCountByUser.get(p.userId) ?? 0) + 1);
  }

  const clientRows: ClientWithOpenCount[] = clients.map((c) => ({
    ...c,
    openPositions: liveOpenByUser.has(c.userId)
      ? liveOpenByUser.get(c.userId)!
      : c.balanceMinor !== null
        ? (projectionCountByUser.get(c.userId) ?? 0)
        : null,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Мои клиенты"
        description="Закреплённые за вами клиенты, их открытые позиции и сделки по реальным счетам."
        meta={
          <span className="tabular-nums">
            Клиентов: {summary.total.toLocaleString('ru-RU')} · открытых позиций: {openPositions.length} · срез на{' '}
            {fmtDateTime(new Date())}
          </span>
        }
        actions={
          <Link href="/clients?mgr=all" className="text-accent text-sm font-medium hover:underline">
            Все клиенты →
          </Link>
        }
      />

      <MyClientsKpis summary={summary} />

      <Panel
        title="Закреплённые клиенты"
        count={clients.length}
        description="Сначала ждущие проверки KYC, затем не подавшие документы, далее — по последнему входу."
        flush
      >
        <DataTable
          bare
          aria-label="Мои клиенты"
          columns={CLIENT_COLUMNS}
          rows={clientRows}
          rowKey={(c) => c.userId}
          rowTone={(c) => (c.kyc === 'pending' ? 'warning' : undefined)}
          empty={
            <EmptyState
              size="compact"
              title="За вами пока не закреплено ни одного клиента"
              description="Клиентов можно закрепить за собой или коллегами в карточке клиента или массово из реестра."
              action={
                <Link
                  href="/clients?mgr=all"
                  className="border-border-strong text-primary hover:bg-primary/5 inline-flex h-9 items-center rounded-md border px-3.5 text-sm"
                >
                  Перейти к клиентам
                </Link>
              }
            />
          }
        />
      </Panel>

      <Panel
        title="Открытые позиции моих клиентов"
        count={openPositions.length}
        description={
          anyLive
            ? 'Реальные счета: живые открытые позиции и текущий P&L из терминала.'
            : 'Реальные счета: по проекции событий.'
        }
        flush
      >
        <DataTable
          bare
          aria-label="Открытые позиции моих клиентов"
          columns={POSITION_COLUMNS}
          rows={openPositions}
          rowKey={(p) => p.id}
          empty={<EmptyState size="compact" title="Открытых позиций сейчас нет" />}
        />
      </Panel>

      <Panel
        title="Последние сделки моих клиентов"
        count={trades.length}
        description="Последние 50 закрытых и исполненных сделок по реальным счетам закреплённых клиентов."
        flush
      >
        <DataTable
          bare
          aria-label="Последние сделки моих клиентов"
          columns={TRADE_COLUMNS}
          rows={trades}
          rowKey={(t) => t.id}
          empty={<EmptyState size="compact" title="Сделок по реальным счетам пока нет" />}
        />
      </Panel>
    </div>
  );
}
