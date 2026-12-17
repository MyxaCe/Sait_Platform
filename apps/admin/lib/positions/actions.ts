'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import type { AccountKind } from '@broker/money';
import { getOperatorSession } from '../auth/current';
import { LOGIN_PATH } from '../auth/constants';
import { getPool } from '../db';
import { appendJournalEntry } from '../journal/journal';
import {
  amendTerminalPosition,
  closeTerminalPosition,
  restoreTerminalPosition,
  voidTerminalPosition,
} from './client';
import {
  getPositionAction,
  markPositionActionRestored,
  recordPositionAction,
} from './store';

export interface PositionActionResult {
  ok?: boolean;
  error?: string;
  detail?: string;
}

async function requireAdmin() {
  const operator = await getOperatorSession();
  if (!operator) redirect(LOGIN_PATH);
  return operator.role === 'admin' ? operator : null;
}

function parseAccountKind(v: string): AccountKind {
  return v === 'demo' ? 'demo' : 'real';
}

function parsePositiveNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseOptionalPositive(raw: string): number | null | 'invalid' {
  const cleaned = raw.trim().replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : 'invalid';
}

export async function amendClientPositionAction(
  _prev: PositionActionResult,
  formData: FormData,
): Promise<PositionActionResult> {
  const operator = await requireAdmin();
  if (!operator) return { error: 'forbidden' };

  const userId = String(formData.get('userId') ?? '').trim();
  const kind = parseAccountKind(String(formData.get('accountKind') ?? 'real'));
  const positionId = String(formData.get('positionId') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();
  if (!userId || !positionId) return { error: 'bad_request' };
  if (!reason) return { error: 'missing_reason' };

  const instrumentIdRaw = String(formData.get('instrumentId') ?? '').trim();
  const instrumentId = instrumentIdRaw ? Number(instrumentIdRaw) : undefined;
  if (instrumentId !== undefined && (!Number.isInteger(instrumentId) || instrumentId < 1)) {
    return { error: 'unknown_instrument' };
  }

  const sideRaw = String(formData.get('side') ?? '').trim();
  const side = sideRaw === 'buy' || sideRaw === 'sell' ? sideRaw : undefined;

  const volume = parsePositiveNumber(String(formData.get('volume') ?? ''));
  if (volume === null) return { error: 'invalid_volume' };

  const entryPrice = parsePositiveNumber(String(formData.get('entryPrice') ?? ''));
  if (entryPrice === null) return { error: 'invalid_entry_price' };

  const sl = parseOptionalPositive(String(formData.get('stopLoss') ?? ''));
  if (sl === 'invalid') return { error: 'invalid_stop_loss' };

  const tp = parseOptionalPositive(String(formData.get('takeProfit') ?? ''));
  if (tp === 'invalid') return { error: 'invalid_take_profit' };

  const levRaw = String(formData.get('leverage') ?? '').trim();
  const leverage = levRaw ? Number(levRaw) : undefined;
  if (leverage !== undefined && (!Number.isInteger(leverage) || leverage < 1 || leverage > 1000)) {
    return { error: 'invalid_leverage' };
  }

  const res = await amendTerminalPosition({
    userId,
    kind,
    positionId,
    instrumentId,
    side,
    volume,
    entryPrice,
    stopLoss: sl,
    takeProfit: tp,
    leverage,
    operator: operator.login,
    reason,
  });

  if (!res.ok) return { error: res.error, detail: res.detail };

  await recordPositionAction({
    userId,
    accountKind: kind,
    positionId,
    action: 'amend',
    beforeSnapshot: res.data.before,
    afterSnapshot: res.data.after,
    terminalSeq: res.data.seq,
    operatorId: operator.operatorId,
    operatorName: operator.displayName || operator.login,
    reason,
  });

  await appendJournalEntry(
    {
      operatorId: operator.operatorId,
      action: 'client.position.amended',
      subjectKind: 'client',
      subjectId: userId,
      payload: {
        basis: reason,
        accountKind: kind,
        positionId,
        before: {
          symbol: res.data.before.symbol,
          side: res.data.before.side,
          volume: res.data.before.volume,
          entryPrice: res.data.before.entry_price,
          stopLoss: res.data.before.stop_loss,
          takeProfit: res.data.before.take_profit,
          leverage: res.data.before.leverage,
        },
        after: {
          symbol: res.data.after.symbol,
          side: res.data.after.side,
          volume: res.data.after.volume,
          entryPrice: res.data.after.entry_price,
          stopLoss: res.data.after.stop_loss,
          takeProfit: res.data.after.take_profit,
          leverage: res.data.after.leverage,
        },
      },
    },
    getPool(),
  );

  revalidatePath(`/clients/${userId}`);
  revalidatePath('/my-clients');
  return { ok: true };
}

export async function closeClientPositionAction(
  _prev: PositionActionResult,
  formData: FormData,
): Promise<PositionActionResult> {
  const operator = await requireAdmin();
  if (!operator) return { error: 'forbidden' };

  const userId = String(formData.get('userId') ?? '').trim();
  const kind = parseAccountKind(String(formData.get('accountKind') ?? 'real'));
  const positionId = String(formData.get('positionId') ?? '').trim();
  const mode = String(formData.get('mode') ?? 'market').trim();
  const reason = String(formData.get('reason') ?? '').trim();
  if (!userId || !positionId) return { error: 'bad_request' };
  if (!reason) return { error: 'missing_reason' };

  if (mode === 'void') {
    const res = await voidTerminalPosition({
      userId,
      kind,
      positionId,
      operator: operator.login,
      reason,
    });
    if (!res.ok) return { error: res.error, detail: res.detail };

    await recordPositionAction({
      userId,
      accountKind: kind,
      positionId,
      action: 'void',
      closeMode: 'void',
      beforeSnapshot: res.data.before,
      refundMinor: res.data.refund_minor,
      terminalSeq: res.data.seq,
      operatorId: operator.operatorId,
      operatorName: operator.displayName || operator.login,
      reason,
    });

    await appendJournalEntry(
      {
        operatorId: operator.operatorId,
        action: 'client.position.voided',
        subjectKind: 'client',
        subjectId: userId,
        payload: {
          basis: reason,
          accountKind: kind,
          positionId,
          symbol: res.data.before.symbol,
          side: res.data.before.side,
          volume: res.data.before.volume,
          entryPrice: res.data.before.entry_price,
          refundMinor: res.data.refund_minor,
        },
      },
      getPool(),
    );

    revalidatePath(`/clients/${userId}`);
    revalidatePath('/my-clients');
    return { ok: true };
  }

  if (mode !== 'market' && mode !== 'breakeven' && mode !== 'custom') {
    return { error: 'invalid_close_mode' };
  }

  let exitPrice: number | undefined;
  if (mode === 'custom') {
    const parsed = parsePositiveNumber(String(formData.get('exitPrice') ?? ''));
    if (parsed === null) return { error: 'invalid_exit_price' };
    exitPrice = parsed;
  }

  const res = await closeTerminalPosition({
    userId,
    kind,
    positionId,
    mode,
    exitPrice,
    operator: operator.login,
    reason,
  });
  if (!res.ok) return { error: res.error, detail: res.detail };

  await recordPositionAction({
    userId,
    accountKind: kind,
    positionId,
    action: 'close',
    closeMode: mode,
    beforeSnapshot: res.data.before,
    exitPrice: res.data.exit_price,
    pnlMinor: res.data.pnl_minor,
    closedIdx: res.data.closed_idx,
    terminalSeq: res.data.seq,
    operatorId: operator.operatorId,
    operatorName: operator.displayName || operator.login,
    reason,
  });

  await appendJournalEntry(
    {
      operatorId: operator.operatorId,
      action: 'client.position.closed',
      subjectKind: 'client',
      subjectId: userId,
      payload: {
        basis: reason,
        accountKind: kind,
        positionId,
        mode,
        symbol: res.data.before.symbol,
        side: res.data.before.side,
        volume: res.data.before.volume,
        entryPrice: res.data.before.entry_price,
        exitPrice: res.data.exit_price,
        pnlMinor: res.data.pnl_minor,
      },
    },
    getPool(),
  );

  revalidatePath(`/clients/${userId}`);
  revalidatePath('/my-clients');
  return { ok: true };
}

export async function restoreClientPositionAction(
  _prev: PositionActionResult,
  formData: FormData,
): Promise<PositionActionResult> {
  const operator = await requireAdmin();
  if (!operator) return { error: 'forbidden' };

  const actionId = String(formData.get('actionId') ?? '').trim();
  const reason = String(formData.get('reason') ?? '').trim();
  if (!actionId) return { error: 'bad_request' };
  if (!reason) return { error: 'missing_reason' };

  const row = await getPositionAction(actionId);
  if (!row) return { error: 'action_not_found' };
  if (row.restoredAt) return { error: 'already_restored' };

  if (row.action === 'amend') {
    const snap = row.beforeSnapshot;
    const res = await amendTerminalPosition({
      userId: row.userId,
      kind: row.accountKind,
      positionId: String(snap.id),
      instrumentId: snap.instrument,
      side: snap.side,
      volume: snap.volume,
      entryPrice: snap.entry_price,
      stopLoss: snap.stop_loss,
      takeProfit: snap.take_profit,
      leverage: snap.leverage,
      operator: operator.login,
      reason: `Откат правки: ${reason}`,
    });
    if (!res.ok) return { error: res.error, detail: res.detail };
  } else {
    const balanceDeltaMinor =
      row.action === 'close' ? -(row.pnlMinor ?? 0) : -(row.refundMinor ?? 0);
    const res = await restoreTerminalPosition({
      userId: row.userId,
      kind: row.accountKind,
      position: row.beforeSnapshot,
      balanceDeltaMinor,
      removeClosedIdx: row.action === 'close' ? row.closedIdx : null,
      operator: operator.login,
      reason: `Восстановление: ${reason}`,
    });
    if (!res.ok) return { error: res.error, detail: res.detail };
  }

  await markPositionActionRestored({
    id: row.id,
    operatorId: operator.operatorId,
    operatorName: operator.displayName || operator.login,
    reason,
  });

  await appendJournalEntry(
    {
      operatorId: operator.operatorId,
      action: 'client.position.restored',
      subjectKind: 'client',
      subjectId: row.userId,
      payload: {
        basis: reason,
        restoredActionId: row.id,
        originalAction: row.action,
        accountKind: row.accountKind,
        positionId: row.positionId,
        symbol: row.beforeSnapshot.symbol,
      },
    },
    getPool(),
  );

  revalidatePath(`/clients/${row.userId}`);
  revalidatePath('/my-clients');
  return { ok: true };
}
