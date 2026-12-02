import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { companySchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { CompanyRow } from '@/lib/database.types';
import { Button, Dialog, Field, Input, Textarea, useToast } from '@/components/ui';
import { useSaveCompany } from '../api';
import { OwnerSelect } from '../components/OwnerSelect';

export function CompanyFormDialog({ open, onClose, company }: { open: boolean; onClose: () => void; company?: CompanyRow | null }) {
  return open ? <CompanyForm onClose={onClose} company={company ?? null} /> : null;
}

function CompanyForm({ onClose, company }: { onClose: () => void; company: CompanyRow | null }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, can } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const save = useSaveCompany();
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(companySchema, {
    defaultValues: {
      name: company?.name ?? '', industry: company?.industry ?? '', phone: company?.phone ?? '', email: company?.email ?? '',
      website: company?.website ?? '', gstin: company?.gstin ?? '', ownerId: company?.owner_id ?? user!.id, notes: company?.notes ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const saved = await save.mutateAsync({
        id: company?.id,
        values: { name: v.name, industry: v.industry ?? null, phone: v.phone ?? null, email: v.email ?? null, website: v.website ?? null, gstin: v.gstin ?? null, owner_id: v.ownerId ?? null, notes: v.notes ?? null },
      });
      toast.success(company ? t('common.saved') : t('crm.company_created'));
      onClose();
      if (!company) nav(`/${org.slug}/crm/companies/${saved.id}`);
    } catch (e) {
      setErr(errorMessage(e, t));
    }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={company ? t('crm.edit_company') : t('crm.new_company')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('crm.f.company_name')} error={fe(formState.errors.name)}><Input autoFocus {...register('name')} /></Field>
          <Field label={t('crm.f.industry')} optional={t('common.optional')} error={fe(formState.errors.industry)}><Input {...register('industry')} /></Field>
          <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" {...register('phone')} /></Field>
          <Field label={t('fields.email')} optional={t('common.optional')} error={fe(formState.errors.email)}><Input type="email" {...register('email')} /></Field>
          <Field label={t('crm.f.website')} optional={t('common.optional')} error={fe(formState.errors.website)}><Input inputMode="url" {...register('website')} /></Field>
          <Field label={t('fields.gstin')} optional={t('common.optional')} error={fe(formState.errors.gstin)}><Input className="uppercase" maxLength={15} {...register('gstin')} /></Field>
          <Field label={t('crm.f.owner')} hint={can('crm.assign') ? undefined : t('crm.assign_hint')}>
            <OwnerSelect disabled={!can('crm.assign')} includeId={company?.owner_id ?? undefined} {...register('ownerId')} />
          </Field>
        </div>
        <Field label={t('crm.f.notes')} optional={t('common.optional')} error={fe(formState.errors.notes)}><Textarea rows={3} {...register('notes')} /></Field>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{company ? t('common.save') : t('crm.create_company')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
