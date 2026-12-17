'use client';

import { useEffect, useMemo, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Money, Select, cn } from '@broker/ui';
import type { AccountKind, TerminalOpenPosition } from '@broker/money';
import type { TerminalInstrumentItem } from '@/lib/positions/client';
import {
  amendClientPositionAction,
  closeClientPositionAction,
  type PositionActionResult,
} from '@/lib/positions/actions';

const POSITION_ERRORS: Record<string, string> = {
  forbidden: 'Доступно только администраторам.',
  bad_request: 'Некорректные параметры запроса.',
  missing_reason: 'Укажите основание — оно обязательно пишется в журнал.',
  unknown_position: 'Позиция уже закрыта или не найдена в терминале.',
  unknown_instrument: 'Выбранный инструмент не найден в каталоге терминала.',
  invalid_side: 'Некорректное направление сделки.',
  invalid_volume: 'Объём должен быть положительным числом.',
  invalid_entry_price: 'Цена входа должна быть положительным числом.',
  invalid_exit_price: 'Цена закрытия должна быть положительным числом.',
  invalid_stop_loss: 'Stop Loss должен быть положительным числом или пустым.',
  invalid_take_profit: 'Take Profit должен быть положительным числом или пустым.',
  invalid_leverage: 'Плечо должно быть целым числом от 1 до 1000.',
  invalid_close_mode: 'Выберите способ закрытия позиции.',
  no_market_price: 'Нет актуальной рыночной цены по этому инструменту.',
  no_conversion_rate: 'Нет курса конвертации валюты котировки в USD.',
  terminal_not_configured: 'Не настроено внутреннее подключение к терминалу.',
  terminal_unreachable: 'Терминал не ответил — повторите через пару секунд.',
  position_already_exists: 'Позиция с таким ID уже открыта.',
  already_restored: 'Эта запись уже была восстановлена ранее.',
  action_not_found: 'Запись о правке не найдена.',
};

function fmtNum(v: number | null | undefined, max = 6): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  return String(Number(v.toFixed(max)));
}

function ModalSubmit({
  children,
  variant = 'primary',
  disabled,
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'danger';
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={cn(
        'inline-flex h-9 items-center justify-center rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'danger'
          ? 'bg-negative text-white hover:bg-negative/90'
          : 'bg-accent text-on-accent hover:bg-accent/90',
      )}
    >
      {pending ? 'Выполняется…' : children}
    </button>
  );
}

function AmendModal({
  userId,
  accountKind,
  position,
  instruments,
  onClose,
}: {
  userId: string;
  accountKind: AccountKind;
  position: TerminalOpenPosition;
  instruments: TerminalInstrumentItem[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction] = useFormState<PositionActionResult, FormData>(amendClientPositionAction, {});

  const currentInst = useMemo(
    () =>
      instruments.find(
        (i) =>
          (position.instrumentId != null && i.id === position.instrumentId) ||
          i.canonical.toUpperCase() === position.symbol.toUpperCase() ||
          i.symbol.toUpperCase() === position.symbol.toUpperCase(),
      ) ?? null,
    [instruments, position.instrumentId, position.symbol],
  );

  const [search, setSearch] = useState('');
  const [instrumentId, setInstrumentId] = useState<string>(
    currentInst ? String(currentInst.id) : position.instrumentId ? String(position.instrumentId) : '',
  );
  const [side, setSide] = useState<'buy' | 'sell'>(position.side);
  const selectedInst = useMemo(
    () => instruments.find((i) => String(i.id) === instrumentId) ?? currentInst,
    [instruments, instrumentId, currentInst],
  );
  const contractSize = selectedInst?.contractSize ?? (position.contractSize ? Number(position.contractSize) : null);
  const hasLots = contractSize !== null && Number.isFinite(contractSize) && contractSize > 0;
  const [useLots, setUseLots] = useState<boolean>(hasLots);
  const [sizeText, setSizeText] = useState<string>(
    hasLots && contractSize ? fmtNum(position.volume / contractSize, 4) : fmtNum(position.volume, 8),
  );
  const [entryPrice, setEntryPrice] = useState<string>(fmtNum(position.entryPrice, 6));
  const [stopLoss, setStopLoss] = useState<string>(fmtNum(position.stopLoss, 6));
  const [takeProfit, setTakeProfit] = useState<string>(fmtNum(position.takeProfit, 6));
  const [leverage, setLeverage] = useState<string>(position.leverage ? String(position.leverage) : '50');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onClose();
    }
  }, [state.ok, router, onClose]);

  const filteredInstruments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return instruments;
    return instruments.filter(
      (i) =>
        i.symbol.toLowerCase().includes(q) ||
        i.canonical.toLowerCase().includes(q) ||
        (i.name ?? '').toLowerCase().includes(q),
    );
  }, [instruments, search]);

  const parsedSize = Number(sizeText.trim().replace(',', '.'));
  const volumeUnits =
    Number.isFinite(parsedSize) && parsedSize > 0
      ? useLots && contractSize
        ? parsedSize * contractSize
        : parsedSize
      : 0;

  function onSelectInstrument(nextId: string) {
    setInstrumentId(nextId);
    const next = instruments.find((i) => String(i.id) === nextId);
    if (next) {
      const nextHasLots = next.contractSize !== null && next.contractSize > 0;
      setUseLots(nextHasLots);
      if (next.last !== null) {
        setEntryPrice(fmtNum(next.last, next.priceDecimals));
      }
      setStopLoss('');
      setTakeProfit('');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Изменить открытую позицию"
    >
      <div className="border-border-strong bg-card max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border p-5 shadow-2xl">
        <div className="border-border mb-4 flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-primary text-base font-semibold">
              Изменить позицию #{position.id} · {position.symbol}
            </h3>
            <p className="text-muted text-xs">
              Можно поменять любой параметр, включая инструмент. Прежний снимок сохранится для восстановления.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-primary rounded p-1 text-sm"
            aria-label="Закрыть окно"
          >
            ✕
          </button>
        </div>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="accountKind" value={accountKind} />
          <input type="hidden" name="positionId" value={position.id} />
          <input type="hidden" name="instrumentId" value={instrumentId} />
          <input type="hidden" name="side" value={side} />
          <input type="hidden" name="volume" value={volumeUnits > 0 ? String(volumeUnits) : ''} />

          {state.error ? (
            <div className="border-negative/40 bg-negative/10 text-negative rounded-md border px-3 py-2 text-xs">
              {POSITION_ERRORS[state.error] ?? `Ошибка: ${state.error}`}
              {state.detail ? ` (${state.detail})` : ''}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label className="text-secondary block text-xs font-medium">Инструмент</label>
            {instruments.length > 0 ? (
              <>
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Поиск по тикеру или названию (напр. AUDNZD, BTC, AAPL)…"
                  className="border-border bg-elevated text-primary placeholder:text-muted h-8 w-full rounded-md border px-2.5 text-xs focus:border-accent focus:outline-none"
                />
                <Select
                  controlSize="compact"
                  value={instrumentId}
                  onChange={(e) => onSelectInstrument(e.target.value)}
                >
                  {selectedInst && !filteredInstruments.some((i) => i.id === selectedInst.id) ? (
                    <option value={String(selectedInst.id)}>
                      {selectedInst.canonical} ({selectedInst.category})
                    </option>
                  ) : null}
                  {filteredInstruments.map((i) => (
                    <option key={i.id} value={String(i.id)}>
                      {i.canonical}
                      {i.name ? ` — ${i.name}` : ''}
                      {i.last !== null ? ` · ${fmtNum(i.last, i.priceDecimals)}` : ''}
                    </option>
                  ))}
                </Select>
              </>
            ) : (
              <p className="text-muted text-xs">Текущий инструмент: {position.symbol} (каталог недоступен)</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-secondary block text-xs font-medium">Направление</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSide('buy')}
                  className={cn(
                    'h-8 rounded-md border text-xs font-semibold transition-colors',
                    side === 'buy'
                      ? 'border-positive bg-positive/20 text-positive'
                      : 'border-border bg-elevated text-muted hover:text-primary',
                  )}
                >
                  ▲ Покупка
                </button>
                <button
                  type="button"
                  onClick={() => setSide('sell')}
                  className={cn(
                    'h-8 rounded-md border text-xs font-semibold transition-colors',
                    side === 'sell'
                      ? 'border-negative bg-negative/20 text-negative'
                      : 'border-border bg-elevated text-muted hover:text-primary',
                  )}
                >
                  ▼ Продажа
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="amend-size" className="text-secondary text-xs font-medium">
                  Объём ({useLots && hasLots ? 'лоты' : 'единицы'})
                </label>
                {hasLots && contractSize ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (Number.isFinite(parsedSize) && parsedSize > 0) {
                        setSizeText(useLots ? fmtNum(parsedSize * contractSize, 6) : fmtNum(parsedSize / contractSize, 4));
                      }
                      setUseLots((v) => !v);
                    }}
                    className="text-accent text-[11px] hover:underline"
                  >
                    {useLots ? 'в единицы' : 'в лоты'}
                  </button>
                ) : null}
              </div>
              <input
                id="amend-size"
                type="text"
                inputMode="decimal"
                value={sizeText}
                onChange={(e) => setSizeText(e.target.value)}
                className="border-border bg-elevated text-primary h-8 w-full rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
              {hasLots && contractSize && volumeUnits > 0 ? (
                <p className="text-muted text-[11px] tabular-nums">
                  {useLots
                    ? `= ${volumeUnits.toLocaleString('ru-RU')} ед.`
                    : `= ${(volumeUnits / contractSize).toLocaleString('ru-RU', { maximumFractionDigits: 4 })} лота`}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="amend-entry" className="text-secondary text-xs font-medium">
                  Цена входа
                </label>
                {selectedInst?.last !== null && selectedInst?.last !== undefined ? (
                  <button
                    type="button"
                    onClick={() => setEntryPrice(fmtNum(selectedInst.last, selectedInst.priceDecimals))}
                    className="text-accent text-[11px] hover:underline"
                  >
                    Текущая ({fmtNum(selectedInst.last, selectedInst.priceDecimals)})
                  </button>
                ) : null}
              </div>
              <input
                id="amend-entry"
                name="entryPrice"
                type="text"
                inputMode="decimal"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="border-border bg-elevated text-primary h-8 w-full rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="amend-lev" className="text-secondary block text-xs font-medium">
                Плечо (1:N)
              </label>
              <input
                id="amend-lev"
                name="leverage"
                type="number"
                min={1}
                max={1000}
                step={1}
                value={leverage}
                onChange={(e) => setLeverage(e.target.value)}
                className="border-border bg-elevated text-primary h-8 w-full rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="amend-sl" className="text-secondary block text-xs font-medium">
                Stop Loss (пусто = снять)
              </label>
              <input
                id="amend-sl"
                name="stopLoss"
                type="text"
                inputMode="decimal"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="Не задан"
                className="border-border bg-elevated text-primary placeholder:text-muted h-8 w-full rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="amend-tp" className="text-secondary block text-xs font-medium">
                Take Profit (пусто = снять)
              </label>
              <input
                id="amend-tp"
                name="takeProfit"
                type="text"
                inputMode="decimal"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder="Не задан"
                className="border-border bg-elevated text-primary placeholder:text-muted h-8 w-full rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="amend-reason" className="text-secondary block text-xs font-medium">
              Основание (обязательно)
            </label>
            <textarea
              id="amend-reason"
              name="reason"
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Напр.: клиент случайно открыл не тот инструмент / ошибся в TP"
              className="border-border bg-elevated text-primary placeholder:text-muted w-full rounded-md border px-2.5 py-2 text-xs focus:border-accent focus:outline-none"
            />
          </div>

          <div className="border-border flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              className="border-border-strong text-secondary hover:text-primary h-9 rounded-md border px-3.5 text-sm"
            >
              Отмена
            </button>
            <ModalSubmit disabled={volumeUnits <= 0 || !entryPrice.trim() || !reason.trim()}>
              Сохранить изменения
            </ModalSubmit>
          </div>
        </form>
      </div>
    </div>
  );
}

function CloseModal({
  userId,
  accountKind,
  currency,
  position,
  onClose,
}: {
  userId: string;
  accountKind: AccountKind;
  currency: string;
  position: TerminalOpenPosition;
  onClose: () => void;
}) {
  const router = useRouter();
  const [state, formAction] = useFormState<PositionActionResult, FormData>(closeClientPositionAction, {});
  const [mode, setMode] = useState<'market' | 'breakeven' | 'custom' | 'void'>('market');
  const [exitPrice, setExitPrice] = useState<string>(
    fmtNum(position.markPrice ?? position.entryPrice, 6),
  );
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (state.ok) {
      router.refresh();
      onClose();
    }
  }, [state.ok, router, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Закрыть или аннулировать позицию"
    >
      <div className="border-border-strong bg-card max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border p-5 shadow-2xl">
        <div className="border-border mb-4 flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-primary text-base font-semibold">
              Закрыть позицию #{position.id} · {position.symbol}
            </h3>
            <p className="text-muted text-xs">
              {position.side === 'buy' ? 'Покупка' : 'Продажа'} · объём {position.volume.toLocaleString('ru-RU')} · вход{' '}
              {fmtNum(position.entryPrice, 6)}
              {position.markPrice !== null ? ` · рынок ${fmtNum(position.markPrice, 6)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-primary rounded p-1 text-sm"
            aria-label="Закрыть окно"
          >
            ✕
          </button>
        </div>

        <form action={formAction} className="space-y-4">
          <input type="hidden" name="userId" value={userId} />
          <input type="hidden" name="accountKind" value={accountKind} />
          <input type="hidden" name="positionId" value={position.id} />
          <input type="hidden" name="mode" value={mode} />

          {state.error ? (
            <div className="border-negative/40 bg-negative/10 text-negative rounded-md border px-3 py-2 text-xs">
              {POSITION_ERRORS[state.error] ?? `Ошибка: ${state.error}`}
              {state.detail ? ` (${state.detail})` : ''}
            </div>
          ) : null}

          <div className="space-y-2">
            <label
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors',
                mode === 'market' ? 'border-accent bg-accent/10' : 'border-border bg-elevated hover:border-border-strong',
              )}
            >
              <input
                type="radio"
                checked={mode === 'market'}
                onChange={() => setMode('market')}
                className="accent-accent mt-0.5"
              />
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-primary font-semibold">По рынку (сейчас)</div>
                <div className="text-muted mt-0.5">
                  Закрыть по текущей рыночной цене ({position.markPrice !== null ? fmtNum(position.markPrice, 6) : '—'}),
                  ориентир P&amp;L:{' '}
                  <Money minor={position.unrealizedPnlMinor} currency={currency} signed tone="auto" />.
                </div>
              </div>
            </label>

            <label
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors',
                mode === 'breakeven' ? 'border-accent bg-accent/10' : 'border-border bg-elevated hover:border-border-strong',
              )}
            >
              <input
                type="radio"
                checked={mode === 'breakeven'}
                onChange={() => setMode('breakeven')}
                className="accent-accent mt-0.5"
              />
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-primary font-semibold">Закрыть в 0 (по цене входа)</div>
                <div className="text-muted mt-0.5">
                  Закроется ровно по {fmtNum(position.entryPrice, 6)} с P&amp;L 0,00 {currency}. Запись попадёт в историю сделок.
                </div>
              </div>
            </label>

            <label
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors',
                mode === 'custom' ? 'border-accent bg-accent/10' : 'border-border bg-elevated hover:border-border-strong',
              )}
            >
              <input
                type="radio"
                checked={mode === 'custom'}
                onChange={() => setMode('custom')}
                className="accent-accent mt-0.5"
              />
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-primary font-semibold">По заданной цене закрытия</div>
                <div className="text-muted mt-0.5">
                  Указать свою цену выхода (P&amp;L и баланс пересчитаются по ней).
                </div>
                {mode === 'custom' ? (
                  <div className="mt-2 flex items-center gap-2">
                    <input
                      name="exitPrice"
                      type="text"
                      inputMode="decimal"
                      value={exitPrice}
                      onChange={(e) => setExitPrice(e.target.value)}
                      placeholder="Цена закрытия"
                      className="border-border bg-sunken text-primary h-8 w-40 rounded-md border px-2.5 text-sm tabular-nums focus:border-accent focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setExitPrice(fmtNum(position.entryPrice, 6))}
                      className="text-accent text-[11px] hover:underline"
                    >
                      Цена входа
                    </button>
                    {position.markPrice !== null ? (
                      <button
                        type="button"
                        onClick={() => setExitPrice(fmtNum(position.markPrice, 6))}
                        className="text-accent text-[11px] hover:underline"
                      >
                        Рынок
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </label>

            <label
              className={cn(
                'flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors',
                mode === 'void'
                  ? 'border-negative bg-negative/10'
                  : 'border-border bg-elevated hover:border-negative/50',
              )}
            >
              <input
                type="radio"
                checked={mode === 'void'}
                onChange={() => setMode('void')}
                className="accent-negative mt-0.5"
              />
              <div className="min-w-0 flex-1 text-xs">
                <div className="text-negative font-semibold">Аннулировать и стереть у клиента</div>
                <div className="text-muted mt-0.5">
                  Позиция исчезнет у клиента полностью (без записи в закрытые сделки), маржа освободится. В админке сохранится снимок с кнопкой «Восстановить».
                </div>
              </div>
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="close-reason" className="text-secondary block text-xs font-medium">
              Основание (обязательно)
            </label>
            <textarea
              id="close-reason"
              name="reason"
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Почему закрываем / аннулируем эту сделку"
              className="border-border bg-elevated text-primary placeholder:text-muted w-full rounded-md border px-2.5 py-2 text-xs focus:border-accent focus:outline-none"
            />
          </div>

          <div className="border-border flex items-center justify-end gap-2 border-t pt-3">
            <button
              type="button"
              onClick={onClose}
              className="border-border-strong text-secondary hover:text-primary h-9 rounded-md border px-3.5 text-sm"
            >
              Отмена
            </button>
            <ModalSubmit
              variant={mode === 'void' ? 'danger' : 'primary'}
              disabled={!reason.trim() || (mode === 'custom' && !exitPrice.trim())}
            >
              {mode === 'void'
                ? 'Аннулировать позицию'
                : mode === 'breakeven'
                  ? 'Закрыть в 0'
                  : 'Закрыть позицию'}
            </ModalSubmit>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminPositionRowActions({
  userId,
  accountKind,
  currency,
  position,
  instruments,
}: {
  userId: string;
  accountKind: AccountKind;
  currency: string;
  position: TerminalOpenPosition;
  instruments: TerminalInstrumentItem[];
}) {
  const [openModal, setOpenModal] = useState<'amend' | 'close' | null>(null);

  return (
    <>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpenModal('amend')}
          className="border-border-strong text-primary hover:bg-primary/10 inline-flex h-7 items-center rounded border px-2.5 text-xs font-medium transition-colors"
        >
          Изменить
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('close')}
          className="border-negative/40 text-negative hover:bg-negative/10 inline-flex h-7 items-center rounded border px-2.5 text-xs font-medium transition-colors"
        >
          Закрыть
        </button>
      </div>
      {openModal === 'amend' ? (
        <AmendModal
          userId={userId}
          accountKind={accountKind}
          position={position}
          instruments={instruments}
          onClose={() => setOpenModal(null)}
        />
      ) : null}
      {openModal === 'close' ? (
        <CloseModal
          userId={userId}
          accountKind={accountKind}
          currency={currency}
          position={position}
          onClose={() => setOpenModal(null)}
        />
      ) : null}
    </>
  );
}
