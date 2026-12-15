'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Select } from '@broker/ui';
import { assignClientManagerAction, type ManagerActionState } from '@/lib/managers/actions';
import { managerOptionLabel, type ManagerChoice } from '@/lib/managers/policy';
import { ActionResult, Field, ReasonField, SubmitButton } from '@/components/control/forms';
import { MANAGER_ERRORS } from './messages';

export type { ManagerChoice };

export function AssignManagerForm({
  userId,
  currentManagerId,
  managers,
}: {
  userId: string;
  currentManagerId: string | null;
  managers: ManagerChoice[];
}) {
  const [state, action] = useFormState<ManagerActionState, FormData>(assignClientManagerAction, {});
  const options = managers.filter((m) => m.id !== currentManagerId);
  const [managerId, setManagerId] = useState('');
  const [reason, setReason] = useState('');

  return (
    <form action={action} className="space-y-3">
      <ActionResult state={state} okText="Ответственный сохранён, запись в журнале." messages={MANAGER_ERRORS} />
      <input type="hidden" name="userId" value={userId} />
      <Field
        label={currentManagerId ? 'Новый ответственный' : 'Ответственный сотрудник'}
        htmlFor="managerId"
        hint={options.length === 0 && !currentManagerId ? 'Нет активных сотрудников — создаются в разделе «Операторы».' : undefined}
      >
        <Select
          id="managerId"
          name="managerId"
          controlSize="compact"
          value={managerId}
          onChange={(e) => setManagerId(e.target.value)}
        >
          <option value="">— выберите —</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {managerOptionLabel(m)}
            </option>
          ))}
          {currentManagerId ? <option value="none">Снять менеджера</option> : null}
        </Select>
      </Field>
      <ReasonField
        id="manager-reason"
        value={reason}
        onChange={setReason}
        placeholder="Почему клиент закрепляется за этим менеджером (обязательно)"
      />
      <SubmitButton variant={managerId === 'none' ? 'danger-outline' : 'primary'} disabled={!managerId || reason.trim().length === 0}>
        {managerId === 'none' ? 'Снять менеджера' : 'Сохранить'}
      </SubmitButton>
    </form>
  );
}
