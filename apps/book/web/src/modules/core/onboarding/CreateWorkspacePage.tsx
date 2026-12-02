import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { workspaceSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { requestWelcomeEmail } from '@/lib/accountEmail';
import { errorMessage, unwrap } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { useWorkspaces } from '@/lib/workspaces';
import { clearPlanIntent, readPlanIntent } from '@/lib/planIntent';
import { usePlans } from '../settings/api';
import { Button, Field, Input } from '@/components/ui';
import { OnboardingFrame } from './OnboardingFrame';
import { StateSelect } from './StateSelect';

export function CreateWorkspacePage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const ws = useWorkspaces();
  const fe = useFieldError();
  const [formError, setFormError] = useState<string | null>(null);
  // The plan picked on the landing page (if any) — the trial starts on it.
  const [planCode] = useState(readPlanIntent);
  const plans = usePlans();
  const plan = plans.data?.find((p) => p.code === planCode);
  const { register, handleSubmit, formState } = useZodForm(workspaceSchema, {
    defaultValues: { name: '', phone: '', stateCode: '33', gstin: '', timezone: 'Asia/Kolkata' },
  });

  const onSubmit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      const res = unwrap(
        await supabase.rpc('create_organization', {
          p_name: v.name,
          p_phone: v.phone ?? null,
          p_state_code: v.stateCode,
          p_gstin: v.gstin ?? null,
          p_timezone: v.timezone,
          p_plan: planCode,
        }),
      );
      clearPlanIntent();
      const { data: me } = await supabase.auth.getUser();
      requestWelcomeEmail(me.user?.id);
      await qc.invalidateQueries({ queryKey: ['workspaces'] });
      nav(`/onboarding/${res.slug}/business`, { replace: true });
    } catch (e) {
      setFormError(errorMessage(e, t));
    }
  });

  return (
    <OnboardingFrame step={0} title={t('onboarding.workspace_title')} subtitle={t('onboarding.workspace_subtitle')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {plan && (
          <p className="flex items-center gap-2 rounded-md bg-brand-soft px-3 py-2 text-sm text-brand">
            <Sparkles className="size-4 shrink-0" aria-hidden />{ws.data && ws.data.length > 0 ? t('onboarding.trial_of_new', { plan: plan.name }) : t('onboarding.trial_of', { plan: plan.name })}
          </p>
        )}
        <Field label={t('fields.business_name')} error={fe(formState.errors.name)}>
          <Input autoComplete="organization" placeholder={t('onboarding.business_placeholder')} {...register('name')} />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('fields.state')} error={fe(formState.errors.stateCode)} hint={t('onboarding.state_hint')}>
            <StateSelect {...register('stateCode')} />
          </Field>
          <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}>
            <Input type="tel" autoComplete="tel" inputMode="tel" placeholder="+91" {...register('phone')} />
          </Field>
        </div>
        <Field label={t('fields.gstin')} optional={t('common.optional')} error={fe(formState.errors.gstin)} hint={t('onboarding.gstin_hint')}>
          <Input className="uppercase" maxLength={15} {...register('gstin')} />
        </Field>
        <p className="text-[13px] text-muted">{t('onboarding.currency_note')}</p>
        {formError && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{formError}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          {ws.data && ws.data.length > 0 ? (
            <Button variant="ghost" onClick={() => { clearPlanIntent(); nav('/', { replace: true }); }}>{plan ? t('onboarding.keep_current') : t('common.back')}</Button>
          ) : <span />}
          <Button type="submit" loading={formState.isSubmitting}>{t('onboarding.create_cta')}</Button>
        </div>
      </form>
    </OnboardingFrame>
  );
}
