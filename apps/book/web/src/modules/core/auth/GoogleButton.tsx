import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { env } from '@/lib/env';
import { errorMessage, safeNext } from '@/lib/errors';
import { Button } from '@/components/ui';

/**
 * "Continue with Google" — Supabase OAuth (PKCE). Google returns to /auth/callback, which finishes sign-in
 * and continues to `next` (e.g. an invitation link). New Google users get an account automatically.
 */
export function GoogleButton({ next, label, onError, autoStart = false }: { next?: string | null; label: string; onError: (msg: string) => void; autoStart?: boolean }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const go = async () => {
    setBusy(true);
    try {
      // Fail with a clear message if Google isn't switched on in Supabase yet (instead of a raw error page).
      const res = await fetch(`${env.supabaseUrl}/auth/v1/settings`, { headers: { apikey: env.supabaseAnonKey } });
      const settings = (await res.json().catch(() => ({}))) as { external?: { google?: boolean } };
      if (!settings.external?.google) {
        onError(t('auth.google_not_enabled'));
        setBusy(false);
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${env.appUrl}/auth/callback?next=${encodeURIComponent(safeNext(next))}`,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) throw error;
      // The browser is now leaving for Google.
    } catch (e) {
      onError(errorMessage(e, t));
      setBusy(false);
    }
  };

  // Website "Sign up with Google" links (?with=google) go straight to Google.
  useEffect(() => {
    if (autoStart && !started.current) { started.current = true; void go(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart]);

  return (
    <Button variant="secondary" className="w-full" onClick={go} loading={busy}>
      {!busy && <img src="/google-g.svg" alt="" width={18} height={18} />}
      {label}
    </Button>
  );
}

export function OrDivider() {
  const { t } = useTranslation();
  return (
    <div className="my-5 flex items-center gap-3 text-xs text-muted" role="separator">
      <span className="h-px flex-1 bg-border" />
      {t('auth.or')}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
