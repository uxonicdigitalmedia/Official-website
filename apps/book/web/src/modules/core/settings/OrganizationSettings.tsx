import { useTranslation } from 'react-i18next';
import { orgProfileSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Card, CardHeader, Field, Input, Select, useToast } from '@/components/ui';
import { StateSelect } from '../onboarding/StateSelect';
import { LogoUpload } from './LogoUpload';
import { useUpdateOrg } from './api';

const TIMEZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Europe/London', 'America/New_York'];

export function OrganizationSettings() {
  const { t } = useTranslation();
  const { org, can, writable, hasModule } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const update = useUpdateOrg(org.id, org.slug);
  const editable = can('org.settings.manage') && writable;
  const { register, handleSubmit, formState, reset } = useZodForm(orgProfileSchema, {
    defaultValues: {
      name: org.name, phone: org.phone ?? '', email: org.email ?? '', stateCode: org.state_code ?? '', gstin: org.gstin ?? '',
      timezone: org.timezone,
      address: { line1: org.address.line1 ?? '', line2: org.address.line2 ?? '', city: org.address.city ?? '', pincode: org.address.pincode ?? '' },
    },
  });

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({
        name: v.name, phone: v.phone ?? null, email: v.email ?? null, state_code: v.stateCode, gstin: v.gstin ?? null,
        timezone: v.timezone, address: v.address,
      });
      reset(undefined, { keepValues: true });
      toast.success(t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  });

  return (
    <Card>
      <CardHeader title={t('settings.org_title')} description={editable ? (hasModule('billing') ? t('settings.org_subtitle') : t('settings.org_subtitle_plain')) : t('settings.admins_only')} />
      <form onSubmit={onSubmit} noValidate className="grid gap-5 p-5">
        <LogoUpload org={org} disabled={!editable} />
        <fieldset disabled={!editable} className="grid gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.business_name')} error={fe(formState.errors.name)}><Input {...register('name')} /></Field>
            <Field label={t('fields.business_email')} optional={t('common.optional')} error={fe(formState.errors.email)}><Input type="email" {...register('email')} /></Field>
            <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" {...register('phone')} /></Field>
            <Field label={t('fields.state')} error={fe(formState.errors.stateCode)}><StateSelect {...register('stateCode')} /></Field>
            <Field label={t('fields.gstin')} optional={t('common.optional')} error={fe(formState.errors.gstin)}><Input className="uppercase" maxLength={15} {...register('gstin')} /></Field>
            <Field label={t('fields.timezone')}>
              <Select {...register('timezone')}>{TIMEZONES.map((z) => <option key={z} value={z}>{z}</option>)}</Select>
            </Field>
          </div>
          <Field label={t('fields.address_line1')} error={fe(formState.errors.address?.line1)}><Input {...register('address.line1')} /></Field>
          <Field label={t('fields.address_line2')} optional={t('common.optional')} error={fe(formState.errors.address?.line2)}><Input {...register('address.line2')} /></Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('fields.city')} error={fe(formState.errors.address?.city)}><Input {...register('address.city')} /></Field>
            <Field label={t('fields.pincode')} error={fe(formState.errors.address?.pincode)}><Input inputMode="numeric" maxLength={6} {...register('address.pincode')} /></Field>
          </div>
        </fieldset>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">{t('settings.currency_fixed')}</span>
          {editable && <Button type="submit" loading={formState.isSubmitting} disabled={!formState.isDirty}>{t('common.save')}</Button>}
        </div>
      </form>
    </Card>
  );
}
