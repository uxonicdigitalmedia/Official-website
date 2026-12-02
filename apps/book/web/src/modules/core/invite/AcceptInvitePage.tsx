import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MailOpen } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { errorMessage, unwrap, unwrapMaybe } from '@/lib/errors';
import { Button, Card, ErrorState, LinkButton } from '@/components/ui';
import { FullPageSpinner } from '@/app/guards';
import { Logo } from '@/app/layouts/Logo';

export function AcceptInvitePage() {
  const { token = '' } = useParams();
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const preview = useQuery({
    queryKey: ['invite-preview', token],
    queryFn: async () => unwrapMaybe(await supabase.rpc('invitation_preview', { p_token: token })),
  });
  const here = `/invite/${token}`;

  if (loading || preview.isPending) return <FullPageSpinner />;

  const accept = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = unwrap(await supabase.rpc('accept_invitation', { p_token: token }));
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      nav(`/${r.slug}`, { replace: true });
    } catch (e) {
      setErr(errorMessage(e, t));
      setBusy(false);
    }
  };

  const p = preview.data;
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-8">
      <Link to="/"><Logo /></Link>
      <div className="flex flex-1 items-center">
        <Card className="w-full p-6 sm:p-8">
          {preview.isError ? (
            <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
          ) : !p || !p.valid ? (
            <div className="text-center">
              <h1 className="text-2xl">{t('invite.invalid_title')}</h1>
              <p className="mt-2 text-sm text-muted">{t('invite.invalid_body')}</p>
            </div>
          ) : (
            <div className="text-center">
              <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-soft text-brand"><MailOpen className="size-6" aria-hidden /></span>
              <h1 className="mt-5 text-2xl">{t('invite.title', { org: p.org_name })}</h1>
              <p className="mt-2 text-sm text-muted">{t('invite.body', { role: t(`roles.${p.role}`), email: p.email_hint })}</p>
              {err && <p role="alert" className="mt-5 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
              <div className="mt-6 grid gap-3">
                {user ? (
                  <>
                    <Button onClick={accept} loading={busy} variant="accent">{t('invite.accept')}</Button>
                    <p className="text-xs text-muted">{t('invite.signed_in_as', { email: user.email })}</p>
                    <Button variant="ghost" size="sm" onClick={async () => { await supabase.auth.signOut(); }}>{t('invite.use_other_account')}</Button>
                  </>
                ) : (
                  <>
                    <LinkButton to={`/signup?next=${encodeURIComponent(here)}`} variant="accent" className="w-full">{t('invite.create_account')}</LinkButton>
                    <LinkButton to={`/login?next=${encodeURIComponent(here)}`} variant="secondary" className="w-full">{t('invite.have_account')}</LinkButton>
                  </>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
