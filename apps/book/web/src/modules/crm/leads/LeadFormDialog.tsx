import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { OPEN_LEAD_STATUSES, PRIORITIES, leadSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { toLocalInput } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { LeadRow } from '@/lib/database.types';
import { Button, Dialog, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { useLeadSources, useSaveLead } from '../api';
import { OwnerSelect } from '../components/OwnerSelect';

export function LeadFormDialog({ open, onClose, lead }: { open: boolean; onClose: () => void; lead?: LeadRow | null }) {
  return open ? <LeadForm onClose={onClose} lead={lead ?? null} /> : null;
}

function LeadForm({ onClose, lead }: { onClose: () => void; lead: LeadRow | null }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, can } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const sources = useLeadSources();
  const save = useSaveLead();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(leadSchema, {
    defaultValues: {
      name: lead?.name ?? '', phone: lead?.phone ?? '', email: lead?.email ?? '', companyName: lead?.company_name ?? '',
      sourceId: lead?.source_id ?? '', status: lead && lead.status !== 'converted' ? lead.status : 'new', priority: lead?.priority ?? 'medium',
      ownerId: lead?.owner_id ?? user!.id, followUpAt: toLocalInput(lead?.follow_up_at), notes: lead?.notes ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const saved = await save.mutateAsync({
        id: lead?.id,
        values: {
          name: v.name, phone: v.phone ?? null, email: v.email ?? null, company_name: v.companyName ?? null, source_id: v.sourceId ?? null,
          status: v.status, priority: v.priority, owner_id: v.ownerId, follow_up_at: v.followUpAt ?? null, notes: v.notes ?? null,
        },
      });
      toast.success(lead ? t('common.saved') : t('crm.lead_created'));
      onClose();
      if (!lead) nav(`/${org.slug}/crm/leads/${saved.id}`);
    } catch (e) {
      setFormError(errorMessage(e, t));
    }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={lead ? t('crm.edit_lead') : t('crm.new_lead')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('crm.f.name')} error={fe(formState.errors.name)} className="sm:col-span-2"><Input autoFocus autoComplete="off" {...register('name')} /></Field>
          <Field label={t('fields.phone')} error={fe(formState.errors.phone)}><Input type="tel" inputMode="tel" placeholder="+91" {...register('phone')} /></Field>
          <Field label={t('fields.email')} error={fe(formState.errors.email)}><Input type="email" inputMode="email" {...register('email')} /></Field>
          <Field label={t('crm.f.company')} optional={t('common.optional')} error={fe(formState.errors.companyName)}><Input {...register('companyName')} /></Field>
          <Field label={t('crm.f.source')} optional={t('common.optional')}>
            <Select {...register('sourceId')}>
              <option value="">{t('crm.no_source')}</option>
              {(sources.data ?? []).filter((s) => s.is_active || s.id === lead?.source_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label={t('crm.f.status')}>
            <Select {...register('status')}>{OPEN_LEAD_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.lead_status.${s}`)}</option>)}</Select>
          </Field>
          <Field label={t('crm.f.priority')}>
            <Select {...register('priority')}>{PRIORITIES.map((p) => <option key={p} value={p}>{t(`crm.priority.${p}`)}</option>)}</Select>
          </Field>
          <Field label={t('crm.f.owner')} error={fe(formState.errors.ownerId)} hint={can('crm.assign') ? undefined : t('crm.assign_hint')}>
            <OwnerSelect disabled={!can('crm.assign')} includeId={lead?.owner_id} {...register('ownerId')} />
          </Field>
          <Field label={t('crm.f.follow_up')} optional={t('common.optional')} error={fe(formState.errors.followUpAt)} hint={t('crm.follow_up_hint')}>
            <Input type="datetime-local" {...register('followUpAt')} />
          </Field>
        </div>
        <Field label={t('crm.f.notes')} optional={t('common.optional')} error={fe(formState.errors.notes)}><Textarea rows={3} {...register('notes')} /></Field>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{lead ? t('common.save') : t('crm.create_lead')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
