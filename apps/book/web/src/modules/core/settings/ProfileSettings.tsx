import { useTranslation } from 'react-i18next';
import { profileSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { ProfileRow } from '@/lib/database.types';
import { Button, Card, CardHeader, ErrorState, Field, Input, PageSkeleton, useToast } from '@/components/ui';
import { useMyProfile, useUpdateProfile } from './api';

export function ProfileSettings() {
  const q = useMyProfile();
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <ProfileForm profile={q.data} />;
}

function ProfileForm({ profile }: { profile: ProfileRow }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const toast = useToast();
  const fe = useFieldError();
  const update = useUpdateProfile();
  const { register, handleSubmit, formState, reset } = useZodForm(profileSchema, {
    defaultValues: { fullName: profile.full_name ?? '', phone: profile.phone ?? '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({ full_name: v.fullName, phone: v.phone ?? null });
      reset(undefined, { keepValues: true });
      toast.success(t('common.saved'));
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  });

  return (
    <Card>
      <CardHeader title={t('settings.profile_title')} description={t('settings.profile_subtitle')} />
      <form onSubmit={onSubmit} noValidate className="grid gap-4 p-5 sm:max-w-lg">
        <Field label={t('fields.full_name')} error={fe(formState.errors.fullName)}><Input autoComplete="name" {...register('fullName')} /></Field>
        <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" autoComplete="tel" {...register('phone')} /></Field>
        <Field label={t('fields.email')} hint={t('settings.email_hint')}><Input value={user?.email ?? ''} readOnly disabled /></Field>
        <div><Button type="submit" loading={formState.isSubmitting} disabled={!formState.isDirty}>{t('common.save')}</Button></div>
      </form>
    </Card>
  );
}
