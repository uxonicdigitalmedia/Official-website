import { Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { billingDefaultsSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { OrgSettingsRow } from '@/lib/database.types';
import { Button, Card, CardHeader, ErrorState, Field, Input, PageSkeleton, PermissionDenied, Switch, Textarea, useToast } from '@/components/ui';
import { useOrgSettings, useUpdateOrgSettings } from './api';

export function BillingDefaultsSettings() {
  const { org, can, hasModule } = useOrg();
  const q = useOrgSettings(org.id);
  if (!hasModule('billing')) return <Navigate to={`/${org.slug}/settings`} replace />;
  if (!can('billing.settings.manage')) return <PermissionDenied />;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <BillingDefaultsForm settings={q.data} />;
}

function BillingDefaultsForm({ settings }: { settings: OrgSettingsRow }) {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const update = useUpdateOrgSettings(org.id);
  const { register, handleSubmit, formState, reset } = useZodForm(billingDefaultsSchema, {
    defaultValues: {
      invoicePrefix: settings.invoice_prefix, quotePrefix: settings.quote_prefix,
      defaultTermsDays: settings.default_terms_days, defaultTaxRate: Number(settings.default_tax_rate),
      upiId: settings.upi_id ?? '', invoiceNotes: settings.invoice_notes ?? '', invoiceTerms: settings.invoice_terms ?? '',
      quoteValidDays: settings.quote_valid_days, autoReminders: settings.auto_reminders, reminderEveryDays: settings.reminder_every_days,
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({
        invoice_prefix: v.invoicePrefix, quote_prefix: v.quotePrefix, default_terms_days: v.defaultTermsDays,
        default_tax_rate: v.defaultTaxRate, upi_id: v.upiId ?? null, invoice_notes: v.invoiceNotes ?? null, invoice_terms: v.invoiceTerms ?? null,
        quote_valid_days: v.quoteValidDays, auto_reminders: v.autoReminders, reminder_every_days: v.reminderEveryDays,
      });
      reset(undefined, { keepValues: true });
      toast.success(t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  });

  return (
    <Card>
      <CardHeader title={t('settings.billing_title')} description={t('settings.billing_subtitle')} />
      <form onSubmit={onSubmit} noValidate className="grid gap-4 p-5">
        <fieldset disabled={!writable} className="grid gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.invoice_prefix')} error={fe(formState.errors.invoicePrefix)} hint={t('settings.prefix_hint', { example: 'INV/2026-27/0001' })}>
              <Input className="uppercase" maxLength={12} {...register('invoicePrefix')} />
            </Field>
            <Field label={t('fields.quote_prefix')} error={fe(formState.errors.quotePrefix)}><Input className="uppercase" maxLength={12} {...register('quotePrefix')} /></Field>
            <Field label={t('fields.payment_terms')} error={fe(formState.errors.defaultTermsDays)} hint={t('settings.terms_hint')}>
              <Input type="number" min={0} max={365} inputMode="numeric" {...register('defaultTermsDays')} />
            </Field>
            <Field label={t('fields.default_tax')} error={fe(formState.errors.defaultTaxRate)}><Input type="number" step="0.01" min={0} max={100} {...register('defaultTaxRate')} /></Field>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.quote_valid_days')} error={fe(formState.errors.quoteValidDays)}><Input type="number" min={1} max={365} {...register('quoteValidDays')} /></Field>
            <Field label={t('fields.reminder_every_days')} error={fe(formState.errors.reminderEveryDays)} hint={t('settings.reminder_hint')}><Input type="number" min={1} max={60} {...register('reminderEveryDays')} /></Field>
          </div>
          <Switch label={t('settings.auto_reminders')} {...register('autoReminders')} />
          <Field label={t('fields.upi_id')} optional={t('common.optional')} error={fe(formState.errors.upiId)} hint={t('settings.upi_hint')}>
            <Input placeholder="yourbusiness@okicici" {...register('upiId')} />
          </Field>
          <Field label={t('fields.invoice_notes')} optional={t('common.optional')} error={fe(formState.errors.invoiceNotes)}><Textarea rows={3} {...register('invoiceNotes')} /></Field>
          <Field label={t('fields.invoice_terms')} optional={t('common.optional')} error={fe(formState.errors.invoiceTerms)}><Textarea rows={4} {...register('invoiceTerms')} /></Field>
        </fieldset>
        <div className="flex justify-end">
          {writable && <Button type="submit" loading={formState.isSubmitting} disabled={!formState.isDirty}>{t('common.save')}</Button>}
        </div>
      </form>
    </Card>
  );
}
