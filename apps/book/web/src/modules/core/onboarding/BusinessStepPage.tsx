import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { errorMessage, unwrap } from '@/lib/errors';
import { businessKey } from '@/lib/business';
import { Button, ErrorState, useToast } from '@/components/ui';
import { FullPageSpinner } from '@/app/guards';
import { WorkspaceNotFound } from '../home/WorkspaceNotFound';
import { BusinessTypePicker } from '../business/BusinessTypePicker';
import { OnboardingFrame } from './OnboardingFrame';
import { useOnboardingOrg } from './useOnboardingOrg';

/** Onboarding step 2: what kind of business? Switches on the right product features. */
export function BusinessStepPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const { slug, q } = useOnboardingOrg();
  const [type, setType] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (q.isPending) return <FullPageSpinner />;
  if (q.isError) return <div className="p-8"><ErrorState error={q.error} onRetry={() => q.refetch()} /></div>;
  if (!q.data) return <WorkspaceNotFound />;
  const org = q.data.org;
  const next = `/onboarding/${slug}/company`;

  const save = async () => {
    if (!type) return;
    setSaving(true);
    try {
      unwrap(await supabase.rpc('set_business_type', { p_org: org.id, p_type: type }));
      await qc.invalidateQueries({ queryKey: businessKey(org.id) });
      nav(next);
    } catch (e) { toast.error(errorMessage(e, t)); setSaving(false); }
  };

  return (
    <OnboardingFrame step={1} title={t('business.onboarding_title')} subtitle={t('business.onboarding_subtitle', { name: org.name })}>
      <BusinessTypePicker value={type} onChange={setType} disabled={saving} />
      <p className="mt-4 text-xs text-muted">{t('business.change_later')}</p>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => nav(next)}>{t('business.skip')}</Button>
        <Button onClick={save} loading={saving} disabled={!type}>{t('onboarding.continue')}</Button>
      </div>
    </OnboardingFrame>
  );
}
