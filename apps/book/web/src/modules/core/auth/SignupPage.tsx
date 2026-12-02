import { Link, useNavigate, useSearchParams } from 'react-router';
import { Trans, useTranslation } from 'react-i18next';
import { useState } from 'react';
import { signUpSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { errorMessage, safeNext } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Field, Input } from '@/components/ui';
import { AuthHeading } from '@/app/layouts/AuthLayout';
import { GoogleButton, OrDivider } from './GoogleButton';

export function SignupPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const fe = useFieldError();
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(signUpSchema, {
    defaultValues: { fullName: '', email: params.get('email') ?? '', password: '' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const { data, error } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: {
        data: { full_name: v.fullName },
        emailRedirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });
    if (error) {
      setFormError(errorMessage(error, t));
      return;
    }
    // With email confirmation on (production), there is no session until the link is clicked.
    if (data.session) nav(next, { replace: true });
    else nav(`/check-email?email=${encodeURIComponent(v.email)}`, { replace: true });
  });

  return (
    <>
      <AuthHeading title={t('auth.signup_title')} subtitle={t('auth.signup_subtitle')} />
      <GoogleButton next={next} label={t('auth.google_signup')} onError={setFormError} autoStart={params.get('with') === 'google'} />
      <OrDivider />
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('fields.full_name')} error={fe(formState.errors.fullName)}>
          <Input autoComplete="name" {...register('fullName')} />
        </Field>
        <Field label={t('fields.work_email')} error={fe(formState.errors.email)}>
          <Input type="email" autoComplete="email" inputMode="email" {...register('email')} />
        </Field>
        <Field label={t('fields.password')} error={fe(formState.errors.password)} hint={t('auth.password_hint')}>
          <Input type="password" autoComplete="new-password" {...register('password')} />
        </Field>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <Button type="submit" variant="accent" loading={formState.isSubmitting} className="w-full">{t('auth.signup_cta')}</Button>
        <p className="text-center text-xs text-muted">{t('auth.trial_note')}</p>
        <p className="text-center text-xs text-muted">
          <Trans i18nKey="auth.agree" components={{
            terms: <a href="https://www.uxonicdigital.com/terms/" target="_blank" rel="noopener noreferrer" className="underline hover:text-text" />,
            privacy: <a href="https://www.uxonicdigital.com/privacy/" target="_blank" rel="noopener noreferrer" className="underline hover:text-text" />,
          }} />
        </p>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        {t('auth.have_account')}{' '}
        <Link to={`/login${params.toString() ? `?${params}` : ''}`} className="font-semibold text-brand hover:underline">{t('auth.login_link')}</Link>
      </p>
    </>
  );
}
