import { Card } from '@/features/ui/Card';
import { getFormatter, getTranslations } from 'next-intl/server';
import { EmptyState, StatusBadge, ToneBadge, cn, statusKeyOf } from '@broker/ui';
import { Money } from '@/features/ui/Money';
import type { DepositView, WithdrawalView } from '@/lib/money';
import { NavIcon } from '@/features/shell/NavIcon';
import { REAL_ACCOUNT_CURRENCY } from '@broker/money/display-currency';
import { MachineValue } from './TxLink';

export type MoneyOp =
  | { kind: 'deposit'; at: Date; item: DepositView }
  | { kind: 'withdrawal'; at: Date; item: WithdrawalView };

export function toMoneyOps(deposits: DepositView[], withdrawals: WithdrawalView[]): MoneyOp[] {
  return [
    ...deposits.map((d) => ({ kind: 'deposit' as const, at: d.claimedAt, item: d })),
    ...withdrawals.map((w) => ({ kind: 'withdrawal' as const, at: w.requestedAt, item: w })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());
}

const VOID = new Set(['rejected', 'cancelled']);

export async function moneyOpRenderer() {
  const t = await getTranslations('money');
  const tc = await getTranslations('common');
  const format = await getFormatter();
  const when = (d: Date) => format.dateTime(d, { dateStyle: 'short', timeStyle: 'short' });
  const status = (domain: 'deposit' | 'withdrawal', s: string) => {
    const own = `status.${domain}_${s}`;
    const label = t.has(own) ? t(own) : t.has(`status.${s}`) ? t(`status.${s}`) : s;
    const key = statusKeyOf(`${domain}_${s}`);
    return key ? <StatusBadge status={key} label={label} /> : <ToneBadge tone="neutral">{label}</ToneBadge>;
  };
  const copy = (what: string) => `${tc('copy')}: ${what}`;

  return function render(op: MoneyOp) {
    const isDep = op.kind === 'deposit';
    const st = op.item.status;
    const minor = op.item.amountMinor;
    return (
      <li key={`${op.kind}-${op.item.id}`} className="flex items-start gap-3 px-4 py-3" data-op={op.kind}>
        <span
          aria-hidden
          className={cn(
            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full',
            isDep ? 'bg-positive/10 text-positive' : 'bg-primary/[0.06] text-secondary',
          )}
        >
          <NavIcon name={isDep ? 'deposit' : 'withdraw'} className="size-4" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm font-medium">
            {op.kind === 'deposit'
              ? t(op.item.source === 'admin' ? 'opAdminCredit' : 'opDeposit')
              : op.item.source === 'admin'
                ? (op.item.label ?? t('opAdminDebit'))
                : t('opWithdrawal')}
          </span>
          <span className="text-xs tabular-nums text-secondary">{when(op.at)}</span>
          {op.item.source === 'admin' ? null : op.kind === 'deposit' ? (
            <>
              <MachineValue
                value={op.item.txHash}
                label={t('txLabel')}
                copyLabel={copy(t('copyHash'))}
                copiedLabel={tc('copied')}
                tronscanLabel={t('openTronscan')}
                tx
              />
              {st === 'rejected' && op.item.rejectReason && t.has(`rejectReason.${op.item.rejectReason}`) ? (
                <span className="text-xs text-negative">{t(`rejectReason.${op.item.rejectReason}`)}</span>
              ) : null}
            </>
          ) : (
            <>
              <MachineValue
                value={op.item.toAddress}
                label={t('toLabel')}
                copyLabel={copy(t('copyAddressLabel'))}
                copiedLabel={tc('copied')}
              />
              {op.item.payoutTxHash ? (
                <MachineValue
                  value={op.item.payoutTxHash}
                  label={t('payoutLabel')}
                  copyLabel={copy(t('copyHash'))}
                  copiedLabel={tc('copied')}
                  tronscanLabel={t('openTronscan')}
                  tx
                />
              ) : null}
              {st === 'rejected' && op.item.rejectReason && t.has(`errors.terminal_${op.item.rejectReason}`) ? (
                <span className="text-xs text-negative">{t(`errors.terminal_${op.item.rejectReason}`)}</span>
              ) : null}
            </>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
          <span className="text-sm font-medium">
            <Money
              minor={minor === null ? null : isDep ? minor : -minor}
              currency={REAL_ACCOUNT_CURRENCY}
              signed
              className={cn(VOID.has(st) && 'text-muted line-through')}
            />
          </span>
          {status(isDep ? 'deposit' : 'withdrawal', st)}
        </div>
      </li>
    );
  };
}

export async function OperationsHistory({
  deposits,
  withdrawals,
  titleId = 'ops-title',
}: {
  deposits: DepositView[];
  withdrawals: WithdrawalView[];
  titleId?: string;
}) {
  const t = await getTranslations('money');
  const render = await moneyOpRenderer();
  const ops = toMoneyOps(deposits, withdrawals);
  return (
    <Card title={t('historyOperations')} titleId={titleId} count={ops.length > 0 ? ops.length : undefined} flush data-money-history>
      {ops.length === 0 ? (
        <EmptyState size="compact" title={t('historyEmptyOps')} description={t('historyEmptyOpsHint')} />
      ) : (
        <ul className="divide-y divide-border">{ops.map(render)}</ul>
      )}
    </Card>
  );
}
