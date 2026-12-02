import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resetSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Card, CardHeader, ConfirmDialog, Field, Input, useToast } from '@/components/ui';
import { DeleteAccount } from './DeleteAccount';

export function SecuritySettings() {
  const { t } = useTranslation();
  const toast = useToast();
  const fe = useFieldError();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState, reset } = useZodForm(resetSchema, { defaultValues: { password: '', confirm: '' } });

  const onSubmit = handleSubmit(async (v) => {
    const { error } = await supabase.auth.updateUser({ password: v.password });
    if (error) toast.error(errorMessage(error, t));
    else {
      reset();
      toast.success(t('settings.password_changed'));
    }
  });

  const signOutOthers = async () => {
    setBusy(true);
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    setBusy(false);
    setConfirm(false);
    if (error) toast.error(errorMessage(error, t));
    else toast.success(t('settings.signed_out_others'));
  };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader title={t('settings.password_title')} description={t('auth.password_hint')} />
        <form onSubmit={onSubmit} noValidate className="grid gap-4 p-5 sm:max-w-lg">
          <Field label={t('fields.new_password')} error={fe(formState.errors.password)}><Input type="password" autoComplete="new-password" {...register('password')} /></Field>
          <Field label={t('fields.confirm_password')} error={fe(formState.errors.confirm)}><Input type="password" autoComplete="new-password" {...register('confirm')} /></Field>
          <div><Button type="submit" loading={formState.isSubmitting}>{t('settings.change_password')}</Button></div>
        </form>
      </Card>
      <Card>
        <CardHeader title={t('settings.sessions_title')} description={t('settings.sessions_subtitle')}
          actions={<Button variant="secondary" size="sm" onClick={() => setConfirm(true)}>{t('settings.sign_out_others')}</Button>} />
      </Card>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={signOutOthers} loading={busy} tone="primary"
        title={t('settings.sign_out_others')} description={t('settings.sign_out_others_confirm')} confirmLabel={t('settings.sign_out_others')} />
      <DeleteAccount />
    </div>
  );
}
