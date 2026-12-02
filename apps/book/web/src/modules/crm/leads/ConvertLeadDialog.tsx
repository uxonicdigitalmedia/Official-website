import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { convertLeadSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { LeadRow } from '@/lib/database.types';
import { Button, Checkbox, Dialog, Field, Input, useToast } from '@/components/ui';
import { useConvertLead } from '../api';

export function ConvertLeadDialog({ lead, open, onClose }: { lead: LeadRow; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const convert = useConvertLead();
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, watch, formState } = useZodForm(convertLeadSchema, {
    defaultValues: { createCompany: !!lead.company_name, createDeal: true, dealTitle: lead.company_name ? `${lead.company_name} — ` : `${lead.name} — `, dealValue: '' },
  });
  const createDeal = watch('createDeal');

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const r = await convert.mutateAsync({ leadId: lead.id, createCompany: v.createCompany, dealTitle: v.createDeal ? v.dealTitle : undefined, dealValue: v.createDeal ? v.dealValue : undefined });
      toast.success(t('crm.converted'));
      onClose();
      nav(`/${org.slug}/crm/contacts/${r.contact_id}`);
    } catch (e) {
      setErr(errorMessage(e, t));
    }
  });

  return (
    <Dialog open={open} onClose={onClose} title={t('crm.convert_title', { name: lead.name })} description={t('crm.convert_subtitle')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Checkbox label={t('crm.convert_company', { company: lead.company_name || '—' })} disabled={!lead.company_name} {...register('createCompany')} />
        <Checkbox label={t('crm.convert_deal')} {...register('createDeal')} />
        {createDeal && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_160px]">
            <Field label={t('crm.f.deal_title')} error={fe(formState.errors.dealTitle)}><Input {...register('dealTitle')} /></Field>
            <Field label={t('crm.f.value')} error={fe(formState.errors.dealValue)}><Input type="number" min={0} step="1" inputMode="numeric" placeholder="₹" {...register('dealValue')} /></Field>
          </div>
        )}
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="accent" loading={formState.isSubmitting}>{t('crm.convert_cta')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
