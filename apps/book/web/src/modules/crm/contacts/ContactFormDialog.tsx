import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Controller } from 'react-hook-form';
import { contactSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Dialog, Field, Input, Textarea, useToast } from '@/components/ui';
import { useSaveContact, type ContactWithCompany } from '../api';
import { OwnerSelect } from '../components/OwnerSelect';
import { CompanyPicker } from '../components/Pickers';

export function ContactFormDialog({ open, onClose, contact, companyId, companyName }: {
  open: boolean; onClose: () => void; contact?: ContactWithCompany | null; companyId?: string; companyName?: string;
}) {
  return open ? <ContactForm onClose={onClose} contact={contact ?? null} companyId={companyId} companyName={companyName} /> : null;
}

function ContactForm({ onClose, contact, companyId, companyName }: { onClose: () => void; contact: ContactWithCompany | null; companyId?: string | undefined; companyName?: string | undefined }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, can } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const save = useSaveContact();
  const [companyLabel, setCompanyLabel] = useState(contact?.company?.name ?? companyName);
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, control, formState } = useZodForm(contactSchema, {
    defaultValues: {
      name: contact?.name ?? '', phone: contact?.phone ?? '', email: contact?.email ?? '', designation: contact?.designation ?? '',
      companyId: contact?.company_id ?? companyId ?? '', ownerId: contact?.owner_id ?? user!.id, notes: contact?.notes ?? '',
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const saved = await save.mutateAsync({
        id: contact?.id,
        values: { name: v.name, phone: v.phone ?? null, email: v.email ?? null, designation: v.designation ?? null, company_id: v.companyId ?? null, owner_id: v.ownerId ?? null, notes: v.notes ?? null },
      });
      toast.success(contact ? t('common.saved') : t('crm.contact_created'));
      onClose();
      if (!contact && !companyId) nav(`/${org.slug}/crm/contacts/${saved.id}`);
    } catch (e) {
      setErr(errorMessage(e, t));
    }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={contact ? t('crm.edit_contact') : t('crm.new_contact')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('crm.f.name')} error={fe(formState.errors.name)}><Input autoFocus {...register('name')} /></Field>
          <Field label={t('crm.f.designation')} optional={t('common.optional')} error={fe(formState.errors.designation)}><Input {...register('designation')} /></Field>
          <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" placeholder="+91" {...register('phone')} /></Field>
          <Field label={t('fields.email')} optional={t('common.optional')} error={fe(formState.errors.email)}><Input type="email" {...register('email')} /></Field>
          <Field label={t('crm.f.company')} optional={t('common.optional')}>
            <Controller control={control} name="companyId" render={({ field }) => (
              <CompanyPicker value={field.value || undefined} label={companyLabel} onChange={(id, label) => { field.onChange(id ?? ''); setCompanyLabel(label); }} />
            )} />
          </Field>
          <Field label={t('crm.f.owner')} hint={can('crm.assign') ? undefined : t('crm.assign_hint')}>
            <OwnerSelect disabled={!can('crm.assign')} includeId={contact?.owner_id ?? undefined} {...register('ownerId')} />
          </Field>
        </div>
        <Field label={t('crm.f.notes')} optional={t('common.optional')} error={fe(formState.errors.notes)}><Textarea rows={3} {...register('notes')} /></Field>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{contact ? t('common.save') : t('crm.create_contact')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
