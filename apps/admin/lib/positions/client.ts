import { INTERNAL_AUTH_HEADER, internalAuthValue, type AccountKind } from '@broker/money';

export interface TerminalInstrumentItem {
  id: number;
  symbol: string;
  canonical: string;
  name: string | null;
  category: string;
  priceDecimals: number;
  qtyDecimals: number;
  contractSize: number | null;
  lotDecimals: number | null;
  bid: number | null;
  ask: number | null;
  last: number | null;
}

export interface PositionSnapshotDto {
  id: number;
  instrument: number;
  symbol: string;
  side: 'buy' | 'sell';
  qty: number;
  entry: number;
  pd: number;
  qd: number;
  margin_minor: number;
  sl: number | null;
  tp: number | null;
  leverage: number;
  conv_num: number;
  conv_den: number;
  commission_minor: number;
  markup_minor: number;
  markup_bps: number;
  commission_bps: number;
  volume: number;
  entry_price: number;
  stop_loss: number | null;
  take_profit: number | null;
}

export type TerminalCallResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; detail?: string };

function envConfig() {
  const baseUrl = process.env.TERMINAL_INTERNAL_URL?.trim().replace(/\/$/, '');
  const token = process.env.INTERNAL_MONEY_TOKEN?.trim();
  const tenant = process.env.SITE_SLUG?.trim();
  return { baseUrl, token, tenant };
}

async function postInternal<T>(path: string, body: unknown): Promise<TerminalCallResult<T>> {
  const { baseUrl, token } = envConfig();
  if (!baseUrl || !token) return { ok: false, error: 'terminal_not_configured' };
  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [INTERNAL_AUTH_HEADER]: internalAuthValue(token),
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    return { ok: false, error: 'terminal_unreachable' };
  }
  let json: Record<string, unknown> | null = null;
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = null;
  }
  if (res.ok && json) {
    return { ok: true, data: json as T };
  }
  const code = typeof json?.error === 'string' ? json.error : `http_${res.status}`;
  const detail = typeof json?.detail === 'string' ? json.detail : undefined;
  return { ok: false, error: code, detail };
}

function posBasePath(userId: string, kind: AccountKind): string | null {
  const { tenant } = envConfig();
  if (!tenant) return null;
  return `/internal/sites/${encodeURIComponent(tenant)}/users/${encodeURIComponent(userId)}/${kind}/positions`;
}

export async function listTerminalInstruments(): Promise<TerminalInstrumentItem[]> {
  const { baseUrl } = envConfig();
  if (!baseUrl) return [];
  try {
    const res = await fetch(`${baseUrl}/instruments`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return [];
    const raw = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) return [];
    const out: TerminalInstrumentItem[] = [];
    for (const r of raw) {
      const id = Number(r.id);
      const symbol = typeof r.symbol === 'string' ? r.symbol : '';
      if (!Number.isInteger(id) || !symbol) continue;
      const pd = Number.isInteger(r.price_decimals) ? Number(r.price_decimals) : 2;
      const qd = Number.isInteger(r.qty_decimals) ? Number(r.qty_decimals) : 0;
      const scale = 10 ** pd;
      const numPx = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v / scale : null);
      const cs =
        typeof r.contract_size === 'string' && Number.isFinite(Number(r.contract_size))
          ? Number(r.contract_size)
          : null;
      out.push({
        id,
        symbol,
        canonical: typeof r.canonical === 'string' && r.canonical ? r.canonical : symbol,
        name: typeof r.name === 'string' ? r.name : null,
        category: typeof r.category === 'string' ? r.category : 'crypto',
        priceDecimals: pd,
        qtyDecimals: qd,
        contractSize: cs,
        lotDecimals: Number.isInteger(r.lot_decimals) ? Number(r.lot_decimals) : null,
        bid: numPx(r.bid),
        ask: numPx(r.ask),
        last: numPx(r.last),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function amendTerminalPosition(params: {
  userId: string;
  kind: AccountKind;
  positionId: string;
  instrumentId?: number;
  side?: 'buy' | 'sell';
  volume?: number;
  entryPrice?: number;
  stopLoss: number | null;
  takeProfit: number | null;
  leverage?: number;
  operator: string;
  reason: string;
}): Promise<
  TerminalCallResult<{
    ok: true;
    seq: number | null;
    balance_minor: number;
    before: PositionSnapshotDto;
    after: PositionSnapshotDto;
  }>
> {
  const base = posBasePath(params.userId, params.kind);
  if (!base) return { ok: false, error: 'terminal_not_configured' };
  return postInternal(`${base}/${encodeURIComponent(params.positionId)}/amend`, {
    instrument_id: params.instrumentId,
    side: params.side,
    volume: params.volume,
    entry_price: params.entryPrice,
    stop_loss: params.stopLoss,
    take_profit: params.takeProfit,
    leverage: params.leverage,
    operator: params.operator,
    reason: params.reason,
  });
}

export async function closeTerminalPosition(params: {
  userId: string;
  kind: AccountKind;
  positionId: string;
  mode: 'market' | 'breakeven' | 'custom';
  exitPrice?: number;
  operator: string;
  reason: string;
}): Promise<
  TerminalCallResult<{
    ok: true;
    seq: number | null;
    exit_raw: number;
    exit_price: number;
    pnl_minor: number;
    closed_idx: number;
    balance_minor: number;
    before: PositionSnapshotDto;
  }>
> {
  const base = posBasePath(params.userId, params.kind);
  if (!base) return { ok: false, error: 'terminal_not_configured' };
  return postInternal(`${base}/${encodeURIComponent(params.positionId)}/close`, {
    mode: params.mode,
    exit_price: params.exitPrice,
    operator: params.operator,
    reason: params.reason,
  });
}

export async function voidTerminalPosition(params: {
  userId: string;
  kind: AccountKind;
  positionId: string;
  operator: string;
  reason: string;
}): Promise<
  TerminalCallResult<{
    ok: true;
    seq: number | null;
    refund_minor: number;
    balance_minor: number;
    before: PositionSnapshotDto;
  }>
> {
  const base = posBasePath(params.userId, params.kind);
  if (!base) return { ok: false, error: 'terminal_not_configured' };
  return postInternal(`${base}/${encodeURIComponent(params.positionId)}/void`, {
    operator: params.operator,
    reason: params.reason,
  });
}

export async function restoreTerminalPosition(params: {
  userId: string;
  kind: AccountKind;
  position: PositionSnapshotDto;
  balanceDeltaMinor: number;
  removeClosedIdx: number | null;
  operator: string;
  reason: string;
}): Promise<
  TerminalCallResult<{
    ok: true;
    seq: number | null;
    balance_minor: number;
    restored: PositionSnapshotDto;
  }>
> {
  const base = posBasePath(params.userId, params.kind);
  if (!base) return { ok: false, error: 'terminal_not_configured' };
  return postInternal(`${base}/restore`, {
    position: params.position,
    balance_delta_minor: params.balanceDeltaMinor,
    remove_closed_idx: params.removeClosedIdx,
    operator: params.operator,
    reason: params.reason,
  });
}
