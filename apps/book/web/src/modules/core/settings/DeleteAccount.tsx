import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { queryClient } from '@/lib/queryClient';
import { errorMessage } from '@/lib/errors';
import { Badge, Button, Card, CardHeader, Dialog, Field, Input, Skeleton, useToast } from '@/components/ui';

type Plan = { org_id: string; name: string; slug: string; action: 'delete' | 'leave' | 'blocked' }[];

/** Settings → Security: delete my account (and the workspaces where I'm the only member). */
export function DeleteAccount() {
  const { t } = useTranslation();
  const toast = useToast();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const plan = useQuery({
    queryKey: ['account-deletion-preview'],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_account_deletion_preview');
      if (error) throw error;
      return (data ?? []) satisfies Plan;
    },
  });
  const blocked = plan.data?.filter((w) => w.action === 'blocked') ?? [];
  const canDelete = !!plan.data && blocked.length === 0 && typed.trim().toUpperCase() === 'DELETE';

  const remove = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('delete_my_account', { p_confirm: typed });
    if (error) {
      setBusy(false);
      toast.error(error.message === 'transfer_admin_first' ? t('settings.delete_transfer_first', { names: error.hint ?? '' }) : errorMessage(error, t));
      void plan.refetch();
      return;
    }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined); // the account is gone; just clear this device
    queryClient.clear();
    try { Object.keys(localStorage).filter((k) => k.startsWith('uxonic.')).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
    nav('/login?deleted=1', { replace: true });
  };

  return (
    <>
      <Card className="border-danger/40">
        <CardHeader title={t('settings.delete_title')} description={t('settings.delete_subtitle')}
          actions={<Button variant="danger" size="sm" onClick={() => { setTyped(''); setOpen(true); }}><Trash2 className="size-4" aria-hidden />{t('settings.delete_button')}</Button>} />
      </Card>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} size="md" title={t('settings.delete_title')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>{t('common.cancel')}</Button>
          <Button variant="danger" onClick={remove} loading={busy} disabled={!canDelete}>{t('settings.delete_confirm_button')}</Button>
        </>}>
        <div className="grid gap-4">
          <p className="flex gap-2 rounded-md bg-danger-soft px-3 py-2.5 text-sm text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />{t('settings.delete_warning')}
          </p>
          {plan.isPending ? <Skeleton className="h-16" /> : plan.isError ? <p className="text-sm text-danger">{errorMessage(plan.error, t)}</p> : (
            plan.data.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-medium text-text">{t('settings.delete_workspaces')}</p>
                <ul className="grid gap-2">
                  {plan.data.map((w) => (
                    <li key={w.org_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm">
                      <span className="font-medium text-text">{w.name}</span>
                      <Badge tone={w.action === 'delete' ? 'danger' : w.action === 'blocked' ? 'warning' : 'neutral'}>{t(`settings.delete_action_${w.action}`)}</Badge>
                    </li>
                  ))}
                </ul>
                {blocked.length > 0 && <p className="mt-2 text-sm text-warning">{t('settings.delete_transfer_first', { names: blocked.map((w) => w.name).join(', ') })}</p>}
              </div>
            )
          )}
          <Field label={t('settings.delete_type')}>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="DELETE" autoComplete="off" disabled={blocked.length > 0} />
          </Field>
        </div>
      </Dialog>
    </>
  );
}
