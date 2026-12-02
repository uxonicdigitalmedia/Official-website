import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, MessageCircle } from 'lucide-react';
import { ROLES, inviteSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Dialog, Field, Input, Select, useToast } from '@/components/ui';
import { useInvite, type InviteResult } from './api';

export function InviteDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { org, access } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const invite = useInvite(org.id, org.slug);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const { register, handleSubmit, formState, reset } = useZodForm(inviteSchema, { defaultValues: { email: '', role: 'employee' } });
  const seatsLeft = Math.max(0, access.limits.max_users - access.usage.seats);

  const close = () => { setResult(null); setFormError(null); reset(); onClose(); };

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      setResult(await invite.mutateAsync(v));
    } catch (e) {
      setFormError(errorMessage(e, t));
    }
  });

  const copy = async () => {
    if (!result) return;
    try { await navigator.clipboard.writeText(result.link); toast.success(t('team.link_copied')); }
    catch { toast.error(t('team.copy_failed')); }
  };

  return (
    <Dialog open={open} onClose={close} title={result ? t('team.invite_sent_title') : t('team.invite_title')}
      description={result ? undefined : t('team.invite_subtitle', { count: seatsLeft })}>
      {result ? (
        <div className="grid gap-4">
          <p className="text-sm">{result.emailed ? t('team.invite_emailed') : t('team.invite_not_emailed')}</p>
          <Field label={t('team.invite_link')} hint={t('team.invite_link_hint')}>
            <Input value={result.link} readOnly onFocus={(e) => e.currentTarget.select()} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={copy}><Copy className="size-4" aria-hidden />{t('team.copy_link')}</Button>
            <a className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] font-semibold text-text hover:border-border-strong"
              href={`https://wa.me/?text=${encodeURIComponent(t('team.whatsapp_text', { org: org.name, link: result.link }))}`} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="size-4" aria-hidden />{t('team.share_whatsapp')}
            </a>
          </div>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={() => { setResult(null); reset(); }}>{t('team.invite_another')}</Button>
            <Button onClick={close}>{t('common.done')}</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label={t('fields.email')} error={fe(formState.errors.email)}>
            <Input type="email" inputMode="email" autoComplete="off" {...register('email')} />
          </Field>
          <Field label={t('fields.role')} hint={t('team.role_hint')}>
            <Select {...register('role')}>{ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}</Select>
          </Field>
          {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={close}>{t('common.cancel')}</Button>
            <Button type="submit" loading={formState.isSubmitting} disabled={seatsLeft === 0}>{t('team.send_invite')}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
