import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { addressSchema } from '@uxonic/shared';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, ErrorState, Field, Input, useToast } from '@/components/ui';
import { FullPageSpinner } from '@/app/guards';
import { WorkspaceNotFound } from '../home/WorkspaceNotFound';
import { useUpdateOrg } from '../settings/api';
import { LogoUpload } from '../settings/LogoUpload';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingOrg } from './useOnboardingOrg';
import type { OrganizationRow } from '@/lib/database.types';

export function CompanyStepPage() {
  const { q } = useOnboardingOrg();
  if (q.isPending) return <FullPageSpinner />;
  if (q.isError) return <div className="p-8"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  if (!q.data) return <WorkspaceNotFound />;
  return <CompanyForm org={q.data.org} />;
}

function CompanyForm({ org }: { org: OrganizationRow }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const update = useUpdateOrg(org.id, org.slug);
  const { register, handleSubmit, formState } = useZodForm(addressSchema, {
    defaultValues: { line1: org.address.line1 ?? '', line2: org.address.line2 ?? '', city: org.address.city ?? '', pincode: org.address.pincode ?? '' },
  });
  const next = `/onboarding/${org.slug}/team`;

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({ address: v });
      nav(next);
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  });

  return (
    <OnboardingFrame step={2} title={t('onboarding.company_title')} subtitle={t('onboarding.company_subtitle', { name: org.name })}>
      <div className="mb-6"><LogoUpload org={org} /></div>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('fields.address_line1')} error={fe(formState.errors.line1)}>
          <Input autoComplete="address-line1" {...register('line1')} />
        </Field>
        <Field label={t('fields.address_line2')} optional={t('common.optional')} error={fe(formState.errors.line2)}>
          <Input autoComplete="address-line2" {...register('line2')} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('fields.city')} error={fe(formState.errors.city)}>
            <Input autoComplete="address-level2" {...register('city')} />
          </Field>
          <Field label={t('fields.pincode')} error={fe(formState.errors.pincode)}>
            <Input inputMode="numeric" autoComplete="postal-code" maxLength={6} {...register('pincode')} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button variant="ghost" onClick={() => nav(next)}>{t('onboarding.skip')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{t('onboarding.continue')}</Button>
        </div>
      </form>
    </OnboardingFrame>
  );
}

