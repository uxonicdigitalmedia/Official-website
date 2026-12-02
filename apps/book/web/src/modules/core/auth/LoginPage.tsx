import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { signInSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { errorMessage, safeNext } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Field, Input } from '@/components/ui';
import { AuthHeading } from '@/app/layouts/AuthLayout';
import { GoogleButton, OrDivider } from './GoogleButton';

export function LoginPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const fe = useFieldError();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useZodForm(signInSchema, { defaultValues: { email: params.get('email') ?? '', password: '' } });
  const { register, handleSubmit, formState } = form;

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: v.email, password: v.password });
    if (error) {
      setFormError(errorMessage(error, t));
      return;
    }
    nav(next, { replace: true });
  });

  return (
    <>
      <AuthHeading title={t('auth.login_title')} subtitle={t('auth.login_subtitle')} />
      {params.get('deleted') === '1' && <p role="status" className="mb-4 rounded-md bg-success-soft px-3 py-2 text-sm text-success">{t('auth.account_deleted')}</p>}
      <GoogleButton next={next} label={t('auth.google_continue')} onError={setFormError} />
      <OrDivider />
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('fields.email')} error={fe(formState.errors.email)}>
          <Input type="email" autoComplete="email" inputMode="email" {...register('email')} />
        </Field>
        <Field label={t('fields.password')} error={fe(formState.errors.password)}>
          <Input type="password" autoComplete="current-password" {...register('password')} />
        </Field>
        <div className="-mt-1 text-right">
          <Link to="/forgot" className="text-[13px] font-medium text-brand hover:underline">{t('auth.forgot_link')}</Link>
        </div>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <Button type="submit" loading={formState.isSubmitting} className="w-full">{t('auth.login_cta')}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        {t('auth.no_account')}{' '}
        <Link to={`/signup${params.toString() ? `?${params}` : ''}`} className="font-semibold text-brand hover:underline">{t('auth.signup_link')}</Link>
      </p>
    </>
  );
}
