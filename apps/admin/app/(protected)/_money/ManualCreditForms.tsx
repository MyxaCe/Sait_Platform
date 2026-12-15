'use client';

import { useState, type ReactNode } from 'react';
import { Input, Money } from '@broker/ui';
import { parseUsdtAmountToCents } from '@broker/money/amounts';
import {
  approveCreditAction,
  declineCreditAction,
  manualCreditAction,
  manualDebitAction,
  retryCreditAction,
} from '@/lib/money/credit-actions';
import { ActionForm, ConfirmFacts } from './ActionForm';

export interface CreditFacts {
  commandId: string;
  type: 'credit' | 'debit';
  userId: string;
  clientName: string;
  clientEmail: string;
  amountMinor: number;
  basis: string;
  initiatorName: string;
}

const BigMoney = ({ minor }: { minor: number | null }) => (
  <Money minor={minor} currency="USDT" className="text-xl font-semibold" />
);

function clientFact(name: string, email: string): [string, ReactNode] {
  return [
    'Клиент',
    <>
      {name}
      <span className="text-secondary block text-xs font-normal">{email}</span>
    </>,
  ];
}

const ACCOUNT_FACT: [string, ReactNode] = ['Счёт', 'Реальный счёт клиента, USDT (демо-счёт не затрагивается)'];

const CREDIT_CONSEQUENCE =
  'Сумма зачислится на реальный счёт клиента в терминале. Обратного действия нет — только списание отдельной командой.';

const DEBIT_CONSEQUENCE =
  'Сумма спишется с реального счёта клиента в терминале и появится у клиента в истории операций с указанным основанием. Если не хватает свободной маржи — терминал откажет.';

export function ManualCreditForm({
  userId,
  clientName,
  clientEmail,
}: {
  userId: string;
  clientName: string;
  clientEmail: string;
}) {
  const [amount, setAmount] = useState('');
  const raw = amount.trim();
  const parsed = raw ? parseUsdtAmountToCents(raw) : null;
  const cents = parsed && parsed.ok ? parsed.cents : null;
  return (
    <ActionForm
      action={manualCreditAction}
      submitLabel="Зачислить вручную"
      okText="Зачислено на реальный счёт клиента."
      extraValid={cents !== null}
      disarmOn={raw}
      reasonPlaceholder="Напр.: клиент оплатил банковским переводом, платёжка №…"
      reasonHint="Обязательно. Пишется в неизменяемый журнал и в команду вместе с вашим логином."
      confirm={{
        tone: 'primary',
        title: 'Зачислить деньги клиенту вручную?',
        summary: (
          <ConfirmFacts rows={[clientFact(clientName, clientEmail), ['Сумма', <BigMoney key="m" minor={cents} />], ACCOUNT_FACT]} />
        ),
        consequence: CREDIT_CONSEQUENCE,
        confirmLabel: 'Да, зачислить',
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <div className="space-y-1.5">
        <label htmlFor={`credit-amount-${userId}`} className="text-muted block text-xs">
          Сумма, USDT
        </label>
        <Input
          id={`credit-amount-${userId}`}
          name="amount"
          controlSize="compact"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Напр.: 250.00"
          inputMode="decimal"
          autoComplete="off"
          invalid={raw.length > 0 && cents === null}
          className="w-48 text-right tabular-nums"
        />
        {raw.length > 0 && cents === null ? (
          <p className="text-negative text-xs">Положительная сумма, не больше двух знаков после запятой.</p>
        ) : (
          <p className="text-muted text-xs">1 USDT = 1 USD. Зачисление проходит через денежную команду с подписью.</p>
        )}
      </div>
    </ActionForm>
  );
}

export function ManualDebitForm({
  userId,
  clientName,
  clientEmail,
}: {
  userId: string;
  clientName: string;
  clientEmail: string;
}) {
  const [amount, setAmount] = useState('');
  const raw = amount.trim();
  const parsed = raw ? parseUsdtAmountToCents(raw) : null;
  const cents = parsed && parsed.ok ? parsed.cents : null;
  return (
    <ActionForm
      action={manualDebitAction}
      submitLabel="Вывести вручную"
      variant="danger"
      danger
      okText="Списано с реального счёта клиента."
      extraValid={cents !== null}
      disarmOn={raw}
      reasonPlaceholder="Напр.: P2P Withdrawal"
      reasonHint="Обязательно. Показывается клиенту в истории операций и пишется в неизменяемый журнал вместе с вашим логином."
      confirm={{
        tone: 'danger',
        title: 'Списать деньги у клиента вручную?',
        summary: (
          <ConfirmFacts rows={[clientFact(clientName, clientEmail), ['Сумма списания', <BigMoney key="m" minor={cents} />], ACCOUNT_FACT]} />
        ),
        consequence: DEBIT_CONSEQUENCE,
        confirmLabel: 'Да, списать',
      }}
    >
      <input type="hidden" name="userId" value={userId} />
      <div className="space-y-1.5">
        <label htmlFor={`debit-amount-${userId}`} className="text-muted block text-xs">
          Сумма, USDT
        </label>
        <Input
          id={`debit-amount-${userId}`}
          name="amount"
          controlSize="compact"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="Напр.: 500.00"
          inputMode="decimal"
          autoComplete="off"
          invalid={raw.length > 0 && cents === null}
          className="w-48 text-right tabular-nums"
        />
        {raw.length > 0 && cents === null ? (
          <p className="text-negative text-xs">Положительная сумма, не больше двух знаков после запятой.</p>
        ) : (
          <p className="text-muted text-xs">1 USDT = 1 USD. Списание проходит через денежную команду с подписью (без хэша TRON).</p>
        )}
      </div>
    </ActionForm>
  );
}

function Hidden({ c }: { c: CreditFacts }) {
  return (
    <>
      <input type="hidden" name="commandId" value={c.commandId} />
      <input type="hidden" name="userId" value={c.userId} />
    </>
  );
}

function commandFacts(c: CreditFacts): Array<[string, ReactNode]> {
  return [
    clientFact(c.clientName, c.clientEmail),
    [c.type === 'debit' ? 'Сумма списания' : 'Сумма', <BigMoney key="m" minor={c.amountMinor} />],
    ACCOUNT_FACT,
    ['Основание инициатора', c.basis],
    ['Инициатор', c.initiatorName],
  ];
}

export function ApproveCreditForm({ c }: { c: CreditFacts }) {
  const isDebit = c.type === 'debit';
  return (
    <ActionForm
      action={approveCreditAction}
      submitLabel={isDebit ? 'Подтвердить и списать' : 'Подтвердить и зачислить'}
      variant={isDebit ? 'danger' : 'primary'}
      okText={isDebit ? 'Подтверждено и списано с реального счёта клиента.' : 'Подтверждено и зачислено на реальный счёт клиента.'}
      reasonLabel="Основание подтверждения"
      reasonPlaceholder={isDebit ? 'Что проверено: выплата, сумма, клиент' : 'Что проверено: платёжка, сумма, клиент'}
      confirm={{
        tone: isDebit ? 'danger' : 'primary',
        title: isDebit ? 'Подтвердить ручной вывод (списание)?' : 'Подтвердить ручное зачисление?',
        summary: <ConfirmFacts rows={commandFacts(c)} />,
        consequence: isDebit ? DEBIT_CONSEQUENCE : CREDIT_CONSEQUENCE,
        confirmLabel: isDebit ? 'Да, подтвердить и списать' : 'Да, подтвердить и зачислить',
      }}
    >
      <Hidden c={c} />
    </ActionForm>
  );
}

export function DeclineCreditForm({ c }: { c: CreditFacts }) {
  const isDebit = c.type === 'debit';
  return (
    <ActionForm
      action={declineCreditAction}
      submitLabel="Отклонить"
      okText="Команда отклонена, деньги не двигались."
      reasonLabel="Причина отказа"
      reasonPlaceholder={isDebit ? 'Почему списание не проводится' : 'Почему зачисление не проводится'}
      confirm={{
        tone: 'danger',
        title: isDebit ? 'Отклонить ручной вывод?' : 'Отклонить ручное зачисление?',
        summary: <ConfirmFacts rows={[clientFact(c.clientName, c.clientEmail), ['Сумма', <BigMoney key="m" minor={c.amountMinor} />]]} />,
        consequence: isDebit
          ? 'Команда закроется со статусом «Отклонено», деньги у клиента не списываются.'
          : 'Команда закроется со статусом «Отклонено», деньги клиенту не зачисляются.',
        confirmLabel: 'Да, отклонить',
      }}
    >
      <Hidden c={c} />
    </ActionForm>
  );
}

export function RetryCreditForm({ c }: { c: CreditFacts }) {
  const isDebit = c.type === 'debit';
  return (
    <ActionForm
      action={retryCreditAction}
      submitLabel="Повторить отправку в терминал"
      variant="secondary"
      okText={isDebit ? 'Терминал подтвердил списание.' : 'Терминал подтвердил зачисление.'}
      reasonLabel="Комментарий к повтору"
      reasonPlaceholder="Напр.: терминал снова доступен"
      confirm={{
        tone: isDebit ? 'danger' : 'primary',
        title: isDebit ? 'Повторить списание в терминале?' : 'Повторить зачисление в терминале?',
        summary: <ConfirmFacts rows={[clientFact(c.clientName, c.clientEmail), ['Сумма', <BigMoney key="m" minor={c.amountMinor} />], ACCOUNT_FACT]} />,
        consequence: isDebit
          ? 'Повтор идёт с тем же ключом команды: если терминал уже провёл списание, второй раз деньги не спишутся.'
          : 'Повтор идёт с тем же ключом команды: если терминал уже провёл зачисление, второй раз деньги не придут.',
        confirmLabel: 'Да, повторить',
      }}
    >
      <Hidden c={c} />
    </ActionForm>
  );
}
