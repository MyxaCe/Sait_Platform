import { getPool, type Queryable } from '../db';
import type { AccountKind } from '@broker/money';
import type { PositionSnapshotDto } from './client';

export type AdminPositionActionKind = 'amend' | 'close' | 'void';

export interface AdminPositionActionRow {
  id: string;
  userId: string;
  accountKind: AccountKind;
  positionId: string;
  action: AdminPositionActionKind;
  closeMode: string | null;
  beforeSnapshot: PositionSnapshotDto;
  afterSnapshot: PositionSnapshotDto | null;
  exitPrice: number | null;
  pnlMinor: number | null;
  refundMinor: number | null;
  closedIdx: number | null;
  terminalSeq: number | null;
  operatorId: string;
  operatorName: string;
  reason: string;
  createdAt: string;
  restoredAt: string | null;
  restoredBy: string | null;
  restoredByName: string | null;
  restoreReason: string | null;
}

let tableEnsured = false;

export async function ensurePositionActionsTable(db: Queryable = getPool()): Promise<void> {
  if (tableEnsured && db === getPool()) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS admin_position_actions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL,
      account_kind TEXT NOT NULL CHECK (account_kind IN ('real', 'demo')),
      position_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK (action IN ('amend', 'close', 'void')),
      close_mode TEXT,
      before_snapshot JSONB NOT NULL,
      after_snapshot JSONB,
      exit_price DOUBLE PRECISION,
      pnl_minor BIGINT,
      refund_minor BIGINT,
      closed_idx INTEGER,
      terminal_seq BIGINT,
      operator_id UUID NOT NULL,
      operator_name TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      restored_at TIMESTAMPTZ,
      restored_by UUID,
      restored_by_name TEXT,
      restore_reason TEXT
    )
  `);
  await db.query(`
    CREATE INDEX IF NOT EXISTS admin_position_actions_user_idx
      ON admin_position_actions (user_id, created_at DESC)
  `);
  if (db === getPool()) tableEnsured = true;
}

function mapRow(r: Record<string, unknown>): AdminPositionActionRow {
  return {
    id: String(r.id),
    userId: String(r.user_id),
    accountKind: r.account_kind === 'demo' ? 'demo' : 'real',
    positionId: String(r.position_id),
    action: r.action as AdminPositionActionKind,
    closeMode: r.close_mode ? String(r.close_mode) : null,
    beforeSnapshot: r.before_snapshot as PositionSnapshotDto,
    afterSnapshot: (r.after_snapshot as PositionSnapshotDto | null) ?? null,
    exitPrice: r.exit_price !== null && r.exit_price !== undefined ? Number(r.exit_price) : null,
    pnlMinor: r.pnl_minor !== null && r.pnl_minor !== undefined ? Number(r.pnl_minor) : null,
    refundMinor: r.refund_minor !== null && r.refund_minor !== undefined ? Number(r.refund_minor) : null,
    closedIdx: r.closed_idx !== null && r.closed_idx !== undefined ? Number(r.closed_idx) : null,
    terminalSeq: r.terminal_seq !== null && r.terminal_seq !== undefined ? Number(r.terminal_seq) : null,
    operatorId: String(r.operator_id),
    operatorName: String(r.operator_name),
    reason: String(r.reason),
    createdAt: new Date(String(r.created_at)).toISOString(),
    restoredAt: r.restored_at ? new Date(String(r.restored_at)).toISOString() : null,
    restoredBy: r.restored_by ? String(r.restored_by) : null,
    restoredByName: r.restored_by_name ? String(r.restored_by_name) : null,
    restoreReason: r.restore_reason ? String(r.restore_reason) : null,
  };
}

export async function recordPositionAction(
  input: {
    userId: string;
    accountKind: AccountKind;
    positionId: string;
    action: AdminPositionActionKind;
    closeMode?: string | null;
    beforeSnapshot: PositionSnapshotDto;
    afterSnapshot?: PositionSnapshotDto | null;
    exitPrice?: number | null;
    pnlMinor?: number | null;
    refundMinor?: number | null;
    closedIdx?: number | null;
    terminalSeq?: number | null;
    operatorId: string;
    operatorName: string;
    reason: string;
  },
  db: Queryable = getPool(),
): Promise<AdminPositionActionRow> {
  await ensurePositionActionsTable(db);
  const { rows } = await db.query(
    `INSERT INTO admin_position_actions (
       user_id, account_kind, position_id, action, close_mode,
       before_snapshot, after_snapshot, exit_price, pnl_minor, refund_minor,
       closed_idx, terminal_seq, operator_id, operator_name, reason
     ) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15)
     RETURNING *`,
    [
      input.userId,
      input.accountKind,
      input.positionId,
      input.action,
      input.closeMode ?? null,
      JSON.stringify(input.beforeSnapshot),
      input.afterSnapshot ? JSON.stringify(input.afterSnapshot) : null,
      input.exitPrice ?? null,
      input.pnlMinor ?? null,
      input.refundMinor ?? null,
      input.closedIdx ?? null,
      input.terminalSeq ?? null,
      input.operatorId,
      input.operatorName,
      input.reason,
    ],
  );
  return mapRow(rows[0]!);
}

export async function listClientPositionActions(
  userId: string,
  limit = 50,
  db: Queryable = getPool(),
): Promise<AdminPositionActionRow[]> {
  await ensurePositionActionsTable(db);
  const { rows } = await db.query(
    `SELECT * FROM admin_position_actions
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT $2`,
    [userId, limit],
  );
  return rows.map(mapRow);
}

export async function getPositionAction(
  id: string,
  db: Queryable = getPool(),
): Promise<AdminPositionActionRow | null> {
  await ensurePositionActionsTable(db);
  const { rows } = await db.query(
    `SELECT * FROM admin_position_actions WHERE id = $1`,
    [id],
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function markPositionActionRestored(
  params: {
    id: string;
    operatorId: string;
    operatorName: string;
    reason: string;
  },
  db: Queryable = getPool(),
): Promise<void> {
  await ensurePositionActionsTable(db);
  await db.query(
    `UPDATE admin_position_actions
        SET restored_at = now(),
            restored_by = $2,
            restored_by_name = $3,
            restore_reason = $4
      WHERE id = $1`,
    [params.id, params.operatorId, params.operatorName, params.reason],
  );
}
