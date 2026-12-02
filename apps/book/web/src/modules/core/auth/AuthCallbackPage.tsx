import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { safeNext } from '@/lib/errors';
import { FullPageSpinner } from '@/app/guards';
import { AuthHeading } from '@/app/layouts/AuthLayout';

/**
 * Landing page for email links (sign-up confirmation, password reset).
 * supabase-js exchanges the ?code= (PKCE) automatically on load; we wait for the session.
 */
export function AuthCallbackPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const linkError = params.get('error_description');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (linkError) return;
    let done = false;
    const go = () => { if (!done) { done = true; nav(next, { replace: true }); } };
    supabase.auth.getSession().then(({ data }) => { if (data.session) go(); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { if (s) go(); });
    const timer = window.setTimeout(() => { if (!done) setFailed(true); }, 8000);
    return () => { sub.subscription.unsubscribe(); window.clearTimeout(timer); };
  }, [linkError, nav, next]);

  if (linkError || failed) {
    return (
      <>
        <AuthHeading title={t('auth.link_failed_title')} subtitle={t('auth.link_failed_body')} />
        <Link to="/login" className="text-sm font-semibold text-brand hover:underline">{t('auth.back_to_login')}</Link>
      </>
    );
  }
  return <FullPageSpinner />;
}
