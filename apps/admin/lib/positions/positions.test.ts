import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockState = {
  session: {
    operatorId: '00000000-0000-4000-8000-00000000a001',
    login: 'Superadmin',
    displayName: 'Superadmin',
    role: 'admin' as 'admin' | 'operator' | 'finance_operator' | 'support_operator',
  },
  gatewayResult: { ok: true, data: {} } as Record<string, unknown>,
  storedRow: null as Record<string, unknown> | null,
  recorded: [] as Record<string, unknown>[],
  restoredMarks: [] as Record<string, unknown>[],
  journalEntries: [] as Record<string, unknown>[],
};

vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('../auth/current', () => ({
  getOperatorSession: async () => mockState.session,
}));
vi.mock('../db', () => ({ getPool: () => ({}) }));
vi.mock('../journal/journal', () => ({
  appendJournalEntry: async (entry: Record<string, unknown>) => {
    mockState.journalEntries.push(entry);
  },
}));
vi.mock('./client', () => ({
  amendTerminalPosition: async () => mockState.gatewayResult,
  closeTerminalPosition: async () => mockState.gatewayResult,
  voidTerminalPosition: async () => mockState.gatewayResult,
  restoreTerminalPosition: async () => mockState.gatewayResult,
}));
vi.mock('./store', () => ({
  recordPositionAction: async (input: Record<string, unknown>) => {
    mockState.recorded.push(input);
    return { id: 'act-1', ...input };
  },
  getPositionAction: async () => mockState.storedRow,
  markPositionActionRestored: async (input: Record<string, unknown>) => {
    mockState.restoredMarks.push(input);
  },
}));

import {
  amendClientPositionAction,
  closeClientPositionAction,
  restoreClientPositionAction,
} from './actions';

const SNAP = {
  id: 7,
  instrument: 36,
  symbol: 'AUDNZD',
  side: 'buy',
  qty: 12000,
  entry: 120690,
  pd: 5,
  qd: 0,
  margin_minor: 15460,
  sl: null,
  tp: 120826,
  leverage: 50,
  conv_num: 427,
  conv_den: 800,
  commission_minor: 0,
  markup_minor: 0,
  markup_bps: 0,
  commission_bps: 0,
  volume: 12000,
  entry_price: 1.2069,
  stop_loss: null,
  take_profit: 1.20826,
};

function fd(entries: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
}

describe('admin position actions', () => {
  beforeEach(() => {
    mockState.session.role = 'admin';
    mockState.recorded = [];
    mockState.restoredMarks = [];
    mockState.journalEntries = [];
    mockState.storedRow = null;
  });

  it('не-админам доступ строго запрещён на все 3 действия', async () => {
    for (const role of ['operator', 'finance_operator', 'support_operator'] as const) {
      mockState.session.role = role;
      expect(await amendClientPositionAction({}, fd({ userId: 'u1', positionId: '7', reason: 'r' }))).toEqual({
        error: 'forbidden',
      });
      expect(await closeClientPositionAction({}, fd({ userId: 'u1', positionId: '7', mode: 'void', reason: 'r' }))).toEqual({
        error: 'forbidden',
      });
      expect(await restoreClientPositionAction({}, fd({ actionId: 'a1', reason: 'r' }))).toEqual({
        error: 'forbidden',
      });
    }
  });

  it('amend записывает снимок before/after и запись client.position.amended в журнал', async () => {
    const after = { ...SNAP, instrument: 31, symbol: 'EURUSD', entry_price: 1.085 };
    mockState.gatewayResult = { ok: true, data: { ok: true, seq: 15, balance_minor: 61784, before: SNAP, after } };
    const r = await amendClientPositionAction(
      {},
      fd({
        userId: 'u1',
        accountKind: 'real',
        positionId: '7',
        instrumentId: '31',
        side: 'buy',
        volume: '12000',
        entryPrice: '1.085',
        leverage: '50',
        reason: 'Смена ошибочного инструмента',
      }),
    );
    expect(r).toEqual({ ok: true });
    expect(mockState.recorded).toHaveLength(1);
    expect(mockState.recorded[0]).toMatchObject({ action: 'amend', beforeSnapshot: SNAP, afterSnapshot: after });
    expect(mockState.journalEntries[0]).toMatchObject({ action: 'client.position.amended' });
  });

  it('close mode=void аннулирует позицию, сохраняет снимок и пишет client.position.voided', async () => {
    mockState.gatewayResult = { ok: true, data: { ok: true, seq: 16, refund_minor: 0, balance_minor: 61784, before: SNAP } };
    const r = await closeClientPositionAction(
      {},
      fd({ userId: 'u1', accountKind: 'real', positionId: '7', mode: 'void', reason: 'Ошибочная сделка' }),
    );
    expect(r).toEqual({ ok: true });
    expect(mockState.recorded[0]).toMatchObject({ action: 'void', closeMode: 'void', beforeSnapshot: SNAP });
    expect(mockState.journalEntries[0]).toMatchObject({ action: 'client.position.voided' });
  });

  it('restore восстанавливает аннулированную позицию, помечает запись и пишет client.position.restored', async () => {
    mockState.storedRow = {
      id: 'act-1',
      userId: 'u1',
      accountKind: 'real',
      positionId: '7',
      action: 'void',
      beforeSnapshot: SNAP,
      refundMinor: 0,
      pnlMinor: null,
      closedIdx: null,
      restoredAt: null,
    };
    mockState.gatewayResult = { ok: true, data: { ok: true, seq: 17, balance_minor: 61784, restored: SNAP } };
    const r = await restoreClientPositionAction({}, fd({ actionId: 'act-1', reason: 'Ошибка админа' }));
    expect(r).toEqual({ ok: true });
    expect(mockState.restoredMarks).toHaveLength(1);
    expect(mockState.journalEntries[0]).toMatchObject({ action: 'client.position.restored' });
  });
});
