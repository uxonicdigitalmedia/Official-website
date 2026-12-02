import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { resetSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Field, Input, useToast } from '@/components/ui';
import { AuthHeading } from '@/app/layouts/AuthLayout';
import { FullPageSpinner } from '@/app/guards';

/** Reached from the reset email (via /auth/callback, which signs the user in for this purpose). */
export function ResetPage() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(resetSchema, { defaultValues: { password: '', confirm: '' } });

  if (loading) return <FullPageSpinner />;
  if (!user) {
    return (
      <>
        <AuthHeading title={t('auth.reset_expired_title')} subtitle={t('auth.reset_expired_body')} />
        <Link to="/forgot" className="text-sm font-semibold text-brand hover:underline">{t('auth.forgot_cta')}</Link>
      </>
    );
  }

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const { error } = await supabase.auth.updateUser({ password: v.password });
    if (error) {
      setFormError(errorMessage(error, t));
      return;
    }
    toast.success(t('auth.reset_done'));
    nav('/', { replace: true });
  });

  return (
    <>
      <AuthHeading title={t('auth.reset_title')} subtitle={user.email ?? undefined} />
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('fields.new_password')} error={fe(formState.errors.password)} hint={t('auth.password_hint')}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        <Field label={t('fields.confirm_password')} error={fe(formState.errors.confirm)}>
          <Input type="password" autoComplete="new-password" {...register('confirm')} />
        </Field>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <Button type="submit" loading={formState.isSubmitting} className="w-full">{t('auth.reset_cta')}</Button>
      </form>
    </>
  );
}
