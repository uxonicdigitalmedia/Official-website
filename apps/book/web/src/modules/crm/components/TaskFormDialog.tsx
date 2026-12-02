import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { PRIORITIES, TASK_STATUSES, taskSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { toLocalInput } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { TaskRow } from '@/lib/database.types';
import { Button, Dialog, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { useSaveTask, type EntityRef } from '../api';
import { OwnerSelect } from './OwnerSelect';

export function TaskFormDialog({ open, onClose, task, link, linkLabel }: {
  open: boolean; onClose: () => void; task?: TaskRow | null; link?: EntityRef; linkLabel?: string;
}) {
  return open ? <TaskForm onClose={onClose} task={task ?? null} link={link} linkLabel={linkLabel} /> : null;
}

function TaskForm({ onClose, task, link, linkLabel }: { onClose: () => void; task: TaskRow | null; link?: EntityRef | undefined; linkLabel?: string | undefined }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { can } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const save = useSaveTask();
  const [formError, setFormError] = useState<string | null>(null);
  const canAssign = can('crm.assign');
  const { register, handleSubmit, formState } = useZodForm(taskSchema, {
    defaultValues: {
      title: task?.title ?? '', description: task?.description ?? '', assigneeId: task?.assignee_id ?? user!.id,
      dueAt: toLocalInput(task?.due_at), remindAt: toLocalInput(task?.remind_at), priority: task?.priority ?? 'medium', status: task?.status ?? 'todo',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await save.mutateAsync({
        id: task?.id,
        values: {
          title: v.title, description: v.description ?? null, assignee_id: v.assigneeId, due_at: v.dueAt ?? null,
          remind_at: v.remindAt ?? null, priority: v.priority, status: v.status,
          ...(task ? {} : { lead_id: link?.lead_id ?? null, contact_id: link?.contact_id ?? null, deal_id: link?.deal_id ?? null }),
        },
      });
      toast.success(task ? t('common.saved') : t('crm.task_created'));
      onClose();
    } catch (e) {
      setFormError(errorMessage(e, t));
    }
  });

  return (
    <Dialog open onClose={onClose} title={task ? t('crm.edit_task') : t('crm.new_task')} description={linkLabel ? t('crm.linked_to', { name: linkLabel }) : undefined}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('crm.f.task_title')} error={fe(formState.errors.title)}><Input autoFocus {...register('title')} /></Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('crm.f.due')} error={fe(formState.errors.dueAt)}><Input type="datetime-local" {...register('dueAt')} /></Field>
          <Field label={t('crm.f.remind')} optional={t('common.optional')} hint={t('crm.remind_hint')} error={fe(formState.errors.remindAt)}><Input type="datetime-local" {...register('remindAt')} /></Field>
          <Field label={t('crm.f.assignee')} error={fe(formState.errors.assigneeId)} hint={canAssign ? undefined : t('crm.assign_hint')}>
            <OwnerSelect disabled={!canAssign} includeId={task?.assignee_id} {...register('assigneeId')} />
          </Field>
          <Field label={t('crm.f.priority')}>
            <Select {...register('priority')}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`crm.priority.${p}`)}</option>)}</Select>
          </Field>
          {task && (
            <Field label={t('crm.f.status')}>
              <Select {...register('status')}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.task_status.${s}`)}</option>)}</Select>
            </Field>
          )}
        </div>
        <Field label={t('crm.f.details')} optional={t('common.optional')} error={fe(formState.errors.description)}><Textarea rows={3} {...register('description')} /></Field>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{task ? t('common.save') : t('crm.create_task')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
