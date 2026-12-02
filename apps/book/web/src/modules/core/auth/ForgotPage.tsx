import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { forgotSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Field, Input } from '@/components/ui';
import { AuthHeading } from '@/app/layouts/AuthLayout';

export function ForgotPage() {
  const { t } = useTranslation();
  const fe = useFieldError();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(forgotSchema, { defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(v.email, {
      redirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent('/reset')}`,
    });
    // Same message whether or not the account exists (no account enumeration).
    if (error && (error as { code?: string }).code?.startsWith('over_')) setFormError(errorMessage(error, t));
    else setSent(true);
  });

  if (sent) {
    return (
      <>
        <AuthHeading title={t('auth.forgot_sent_title')} subtitle={t('auth.forgot_sent_body')} />
        <Link to="/login" className="text-sm font-semibold text-brand hover:underline">{t('auth.back_to_login')}</Link>
      </>
    );
  }
  return (
    <>
      <AuthHeading title={t('auth.forgot_title')} subtitle={t('auth.forgot_subtitle')} />
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('fields.email')} error={fe(formState.errors.email)}>
          <Input type="email" autoComplete="email" inputMode="email" {...register('email')} />
        </Field>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <Button type="submit" loading={formState.isSubmitting} className="w-full">{t('auth.forgot_cta')}</Button>
      </form>
      <p className="mt-6 text-center text-sm"><Link to="/login" className="font-semibold text-brand hover:underline">{t('auth.back_to_login')}</Link></p>
    </>
  );
}
