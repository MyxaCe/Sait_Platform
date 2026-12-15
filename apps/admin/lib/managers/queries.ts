import { getPool, type Queryable } from '../db';
import { asState, type VerificationState } from '../clients/verification-state';

export const MANAGER_ROLES_SQL = `('admin','operator','finance_operator')`;

export interface ManagerOption {
  id: string;
  displayName: string;
  role: string;
  clients: number;
}

export async function listClientManagers(db: Queryable = getPool()): Promise<ManagerOption[]> {
  const r = await db.query(
    `SELECT o.id, o.display_name, o.role,
            (SELECT count(*) FROM client_managers cm WHERE cm.manager_id = o.id)::int AS clients
       FROM operators o
      WHERE o.disabled_at IS NULL
        AND o.login NOT LIKE 'system:%'
      ORDER BY lower(o.display_name)`,
  );
  return r.rows.map((row) => ({
    id: String(row.id),
    displayName: String(row.display_name),
    role: String(row.role),
    clients: Number(row.clients ?? 0),
  }));
}

export async function managerClientCounts(db: Queryable = getPool()): Promise<Map<string, number>> {
  const r = await db.query(`SELECT manager_id, count(*)::int AS n FROM client_managers GROUP BY manager_id`);
  return new Map(r.rows.map((row) => [String(row.manager_id), Number(row.n)]));
}

export async function hasAssignedClients(operatorId: string, db: Queryable = getPool()): Promise<boolean> {
  const r = await db.query(
    `SELECT 1 FROM client_managers WHERE manager_id = $1 LIMIT 1`,
    [operatorId],
  );
  return r.rows.length > 0;
}

export async function isClientManager(operatorId: string, db: Queryable = getPool()): Promise<boolean> {
  const r = await db.query(
    `SELECT 1 FROM operators o
      WHERE o.id = $1 AND o.disabled_at IS NULL
        AND (o.is_client_manager OR EXISTS (SELECT 1 FROM client_managers cm WHERE cm.manager_id = o.id))`,
    [operatorId],
  );
  return r.rows.length > 0;
}

export interface ClientManagerInfo {
  managerId: string;
  managerName: string;
  assignedAt: string;
  assignedByName: string | null;
  reason: string;
}

export async function getClientManager(userId: string, db: Queryable = getPool()): Promise<ClientManagerInfo | null> {
  const r = await db.query(
    `SELECT cm.manager_id, m.display_name AS manager_name, cm.assigned_at, cm.reason,
            a.display_name AS assigned_by_name
       FROM client_managers cm
       JOIN operators m ON m.id = cm.manager_id
       LEFT JOIN operators a ON a.id = cm.assigned_by
      WHERE cm.user_id = $1`,
    [userId],
  );
  const row = r.rows[0];
  if (!row) return null;
  return {
    managerId: String(row.manager_id),
    managerName: String(row.manager_name),
    assignedAt: new Date(row.assigned_at as string | Date).toISOString(),
    assignedByName: (row.assigned_by_name as string | null) ?? null,
    reason: String(row.reason),
  };
}

export interface MyClientsSummary {
  total: number;
  kycPending: number;
  kycNotStarted: number;
  deposits7d: number;
  deposits7dMinor: number;
  withdrawalsPending: number;
  active7d: number;
  dormant30d: number;
}

export async function getMyClientsSummary(managerId: string, db: Queryable = getPool()): Promise<MyClientsSummary> {
  const r = await db.query(
    `WITH mine AS (SELECT user_id FROM client_managers WHERE manager_id = $1)
     SELECT
       (SELECT count(*) FROM mine)::int AS total,
       (SELECT count(*) FROM mine m JOIN client_verification cv ON cv.user_id = m.user_id
         WHERE cv.state = 'pending')::int AS kyc_pending,
       (SELECT count(*) FROM mine m LEFT JOIN client_verification cv ON cv.user_id = m.user_id
         WHERE COALESCE(cv.state, 'unverified') = 'unverified')::int AS kyc_not_started,
       (SELECT count(*) FROM crypto_deposits d JOIN mine m ON m.user_id = d.user_id
         WHERE d.status = 'credited' AND d.credited_at > now() - interval '7 days')::int AS dep7,
       (SELECT coalesce(sum(d.amount_minor), 0) FROM crypto_deposits d JOIN mine m ON m.user_id = d.user_id
         WHERE d.status = 'credited' AND d.credited_at > now() - interval '7 days')::bigint AS dep7_minor,
       (SELECT count(*) FROM crypto_withdrawals w JOIN mine m ON m.user_id = w.user_id
         WHERE w.status IN ('requested','needs_review'))::int AS wp,
       (SELECT count(*) FROM mine m JOIN users u ON u.id = m.user_id
         WHERE u.last_login_at > now() - interval '7 days')::int AS active7,
       (SELECT count(*) FROM mine m JOIN users u ON u.id = m.user_id
         WHERE u.last_login_at IS NULL OR u.last_login_at < now() - interval '30 days')::int AS dormant30`,
    [managerId],
  );
  const row = (r.rows[0] ?? {}) as Record<string, number | string>;
  const n = (v: number | string | undefined) => Number(v ?? 0);
  return {
    total: n(row.total),
    kycPending: n(row.kyc_pending),
    kycNotStarted: n(row.kyc_not_started),
    deposits7d: n(row.dep7),
    deposits7dMinor: n(row.dep7_minor),
    withdrawalsPending: n(row.wp),
    active7d: n(row.active7),
    dormant30d: n(row.dormant30),
  };
}

export interface MyClientRow {
  userId: string;
  fullName: string;
  email: string;
  kyc: VerificationState;
  lastLoginAt: string | null;
  balanceMinor: number | null;
  lastDepositAt: string | null;
}

export async function listMyClients(managerId: string, limit = 8, db: Queryable = getPool()): Promise<MyClientRow[]> {
  const r = await db.query(
    `SELECT u.id, u.full_name, u.email, u.last_login_at,
            COALESCE(cv.state, 'unverified') AS kyc,
            ra.balance_cents,
            (SELECT max(d.credited_at) FROM crypto_deposits d
              WHERE d.user_id = u.id AND d.status = 'credited') AS last_deposit_at
       FROM client_managers cm
       JOIN users u ON u.id = cm.user_id
       LEFT JOIN client_verification cv ON cv.user_id = u.id
       LEFT JOIN real_accounts ra ON ra.user_id = u.id
      WHERE cm.manager_id = $1
      ORDER BY CASE COALESCE(cv.state, 'unverified') WHEN 'pending' THEN 0 WHEN 'unverified' THEN 1 ELSE 2 END,
               u.last_login_at DESC NULLS LAST, u.created_at DESC
      LIMIT $2`,
    [managerId, limit],
  );
  return r.rows.map((row) => ({
    userId: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    kyc: asState(row.kyc),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at as string | Date).toISOString() : null,
    balanceMinor: row.balance_cents === null || row.balance_cents === undefined ? null : Number(row.balance_cents),
    lastDepositAt: row.last_deposit_at ? new Date(row.last_deposit_at as string | Date).toISOString() : null,
  }));
}

export interface ManagerRealTradeRow {
  id: string;
  userId: string;
  clientName: string;
  clientEmail: string;
  symbol: string;
  side: 'buy' | 'sell';
  volume: number;
  price: number;
  realizedPnlCents: number | null;
  executedAt: string;
}

export async function listManagerRealTrades(
  managerId: string,
  limit = 50,
  db: Queryable = getPool(),
): Promise<ManagerRealTradeRow[]> {
  const r = await db.query(
    `SELECT t.id, t.user_id, u.full_name, u.email, t.symbol, t.side, t.volume, t.price,
            t.realized_pnl_cents, t.executed_at
       FROM real_trades t
       JOIN client_managers cm ON cm.user_id = t.user_id AND cm.manager_id = $1
       JOIN users u ON u.id = t.user_id
      ORDER BY t.executed_at DESC
      LIMIT $2`,
    [managerId, limit],
  );
  return r.rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    clientName: String(row.full_name),
    clientEmail: String(row.email),
    symbol: String(row.symbol),
    side: row.side === 'sell' ? 'sell' : 'buy',
    volume: Number(row.volume),
    price: Number(row.price),
    realizedPnlCents:
      row.realized_pnl_cents === null || row.realized_pnl_cents === undefined
        ? null
        : Number(row.realized_pnl_cents),
    executedAt: new Date(row.executed_at as string | Date).toISOString(),
  }));
}

export interface ManagerRealPositionRow {
  id: string;
  userId: string;
  clientName: string;
  clientEmail: string;
  symbol: string;
  side: 'buy' | 'sell';
  volume: number;
  entryPrice: number;
  currentPrice: number | null;
  pnlCents: number | null;
  updatedAt: string | null;
}

export async function listManagerRealPositions(
  managerId: string,
  limit = 100,
  db: Queryable = getPool(),
): Promise<ManagerRealPositionRow[]> {
  const r = await db.query(
    `SELECT p.id, p.user_id, u.full_name, u.email, p.symbol, p.side, p.volume, p.entry_price, p.updated_at
       FROM real_positions p
       JOIN client_managers cm ON cm.user_id = p.user_id AND cm.manager_id = $1
       JOIN users u ON u.id = p.user_id
      ORDER BY p.updated_at DESC, p.symbol ASC
      LIMIT $2`,
    [managerId, limit],
  );
  return r.rows.map((row) => ({
    id: String(row.id),
    userId: String(row.user_id),
    clientName: String(row.full_name),
    clientEmail: String(row.email),
    symbol: String(row.symbol),
    side: row.side === 'sell' ? 'sell' : 'buy',
    volume: Number(row.volume),
    entryPrice: Number(row.entry_price),
    currentPrice: null,
    pnlCents: null,
    updatedAt: row.updated_at ? new Date(row.updated_at as string | Date).toISOString() : null,
  }));
}
