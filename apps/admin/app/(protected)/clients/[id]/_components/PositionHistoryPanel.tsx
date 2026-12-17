'use client';

import { useEffect, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { EmptyState, Money, Panel, ToneBadge } from '@broker/ui';
import type { AdminPositionActionRow } from '@/lib/positions/store';
import type { PositionSnapshotDto } from '@/lib/positions/client';
import { restoreClientPositionAction, type PositionActionResult } from '@/lib/positions/actions';

const RESTORE_ERRORS: Record<string, string> = {
  forbidden: 'Доступно только администраторам.',
  missing_reason: 'Укажите основание для восстановления.',
  action_not_found: 'Запись не найдена.',
  already_restored: 'Эта позиция уже восстановлена.',
  position_already_exists: 'Позиция с этим ID уже снова открыта.',
  unknown_position: 'Позиция уже закрыта — откатить правку невозможно.',
  terminal_unreachable: 'Терминал не ответил — повторите позже.',
};

const CLOSE_MODE_LABEL: Record<string, string> = {
  market: 'по рынку',
  breakeven: 'в 0',
  custom: 'по заданной цене',
  void: 'аннулирована',
};

function fmtSnap(s: PositionSnapshotDto): string {
  const side = s.side === 'buy' ? 'BUY' : 'SELL';
  const sl = s.stop_loss !== null ? ` SL ${s.stop_loss}` : '';
  const tp = s.take_profit !== null ? ` TP ${s.take_profit}` : '';
  return `${s.symbol} ${side} ${s.volume.toLocaleString('ru-RU')} @ ${s.entry_price} (1:${s.leverage})${sl}${tp}`;
}

function fmtDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function RestoreSubmit({ disabled }: { disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="bg-accent text-on-accent hover:bg-accent/90 inline-flex h-8 items-center rounded-md px-3 text-xs font-medium disabled:opacity-50"
    >
      {pending ? 'Восстанавливаем…' : 'Подтвердить восстановление'}
    </button>
  );
}

function RestoreRowButton({ row }: { row: AdminPositionActionRow }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, formAction] = useFormState<PositionActionResult, FormData>(restoreClientPositionAction, {});

  useEffect(() => {
    if (state.ok) {
      setOpen(false);
      setReason('');
      router.refresh();
    }
  }, [state.ok, router]);

  if (row.restoredAt) {
    return (
      <div className="text-right text-xs">
        <ToneBadge tone="positive" plain>
          Восстановлена
        </ToneBadge>
        <p className="text-muted mt-1 text-[11px]">
          {row.restoredByName ?? '—'} · {fmtDate(row.restoredAt)}
        </p>
        {row.restoreReason ? <p className="text-muted text-[11px]">{row.restoreReason}</p> : null}
      </div>
    );
  }

  return (
    <div className="text-right">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border-accent/50 text-accent hover:bg-accent/10 inline-flex h-7 items-center rounded border px-2.5 text-xs font-medium transition-colors"
        >
          Восстановить
        </button>
      ) : (
        <form action={formAction} className="border-border bg-elevated mt-1 w-72 space-y-2 rounded-lg border p-3 text-left">
          <input type="hidden" name="actionId" value={row.id} />
          <p className="text-secondary text-[11px]">
            {row.action === 'amend'
              ? 'Вернёт прежние параметры открытой позиции.'
              : row.action === 'close'
                ? 'Уберёт запись из закрытых сделок, откатит P&L и вернёт позицию в открытые.'
                : 'Вернёт аннулированную позицию обратно в открытые у клиента.'}
          </p>
          {state.error ? (
            <p className="text-negative text-[11px]">
              {RESTORE_ERRORS[state.error] ?? `Ошибка: ${state.error}`}
            </p>
          ) : null}
          <input
            type="text"
            name="reason"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Основание восстановления (обязательно)"
            className="border-border bg-surface text-primary placeholder:text-muted h-8 w-full rounded border px-2 text-xs focus:border-accent focus:outline-none"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="border-border-strong text-muted hover:text-primary h-8 rounded border px-2.5 text-xs"
            >
              Отмена
            </button>
            <RestoreSubmit disabled={!reason.trim()} />
          </div>
        </form>
      )}
    </div>
  );
}

export function PositionHistoryPanel({ rows }: { rows: AdminPositionActionRow[] }) {
  return (
    <Panel
      title="Правки и аннулированные позиции (админ)"
      count={rows.length}
      description="Снимки всех изменённых, вручную закрытых и аннулированных позиций. Видны только администраторам; любую запись можно восстановить."
    >
      {rows.length === 0 ? (
        <EmptyState
          size="compact"
          title="Правок и аннулирований не было"
          description="Когда администратор изменит, закроет или аннулирует позицию, её снимок появится здесь с кнопкой восстановления."
        />
      ) : (
        <div className="divide-border divide-y">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-wrap items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1 space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <ToneBadge
                    tone={r.action === 'void' ? 'negative' : 'warning'}
                    plain
                  >
                    {r.action === 'amend'
                      ? 'Изменена'
                      : r.action === 'void'
                        ? 'Аннулирована'
                        : `Закрыта (${CLOSE_MODE_LABEL[r.closeMode ?? ''] ?? 'вручную'})`}
                  </ToneBadge>
                  <ToneBadge tone={r.accountKind === 'real' ? 'info' : 'neutral'} plain>
                    {r.accountKind === 'real' ? 'реальный' : 'демо'}
                  </ToneBadge>
                  <span className="text-primary font-semibold">Позиция #{r.positionId}</span>
                  <span className="text-muted tabular-nums">
                    {fmtDate(r.createdAt)} · {r.operatorName}
                  </span>
                </div>

                <div className="text-secondary">
                  <span className="text-muted">Было: </span>
                  <span className="font-mono text-[11px]">{fmtSnap(r.beforeSnapshot)}</span>
                </div>

                {r.action === 'amend' && r.afterSnapshot ? (
                  <div className="text-primary">
                    <span className="text-muted">Стало: </span>
                    <span className="font-mono text-[11px]">{fmtSnap(r.afterSnapshot)}</span>
                  </div>
                ) : null}

                {r.action === 'close' ? (
                  <div className="text-primary flex flex-wrap items-center gap-2">
                    <span className="text-muted">Выход:</span>
                    <span className="font-mono text-[11px]">{r.exitPrice ?? '—'}</span>
                    <span className="text-muted">P&amp;L:</span>
                    <Money minor={r.pnlMinor} currency="USD" signed tone="auto" />
                  </div>
                ) : null}

                <p className="text-muted">
                  Основание: <span className="text-secondary">{r.reason}</span>
                </p>
              </div>

              <RestoreRowButton row={r} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
