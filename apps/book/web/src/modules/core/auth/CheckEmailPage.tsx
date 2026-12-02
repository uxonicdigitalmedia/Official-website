import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { errorMessage } from '@/lib/errors';
import { Button, useToast } from '@/components/ui';

export function CheckEmailPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const email = params.get('email') ?? '';
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const resend = async () => {
    if (!email) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${env.appUrl}/auth/callback` } });
    setBusy(false);
    if (error) toast.error(errorMessage(error, t));
    else toast.success(t('auth.resent'));
  };

  return (
    <div className="text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-on-accent"><MailCheck className="size-6" aria-hidden /></span>
      <h1 className="mt-6 text-3xl">{t('auth.check_email_title')}</h1>
      <p className="mt-3 text-sm text-muted">{t('auth.check_email_body', { email: email || t('auth.your_email') })}</p>
      <div className="mt-8 flex flex-col items-center gap-3">
        {email && <Button variant="secondary" onClick={resend} loading={busy}>{t('auth.resend')}</Button>}
        <Link to="/login" className="text-sm font-semibold text-brand hover:underline">{t('auth.back_to_login')}</Link>
      </div>
    </div>
  );
}
