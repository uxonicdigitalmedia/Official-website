import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { errorMessage, unwrap } from '@/lib/errors';
import { useOrg } from '@/lib/org';
import { FEATURE_KEYS, businessKey, useOrgBusiness, type FeatureKey, type Features } from '@/lib/business';
import { Badge, Card, CardHeader, ErrorState, Skeleton, Switch, useToast } from '@/components/ui';
import { BusinessTypePicker } from '../business/BusinessTypePicker';

// Features whose screens are still being built (switching them on is saved; they appear when ready).
const SOON = new Set<FeatureKey>([]);

/** Settings → Business & features: the business type and the product features it switched on. */
export function BusinessSettings() {
  const { t } = useTranslation();
  const { org, can } = useOrg();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useOrgBusiness(org.id);
  const [busy, setBusy] = useState(false);
  const editable = can('org.settings.manage');

  const run = async (fn: () => PromiseLike<{ data: unknown; error: unknown }>, ok: string) => {
    setBusy(true);
    try {
      const data = unwrap((await fn()) as never);
      qc.setQueryData(businessKey(org.id), data);
      toast.success(ok);
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  };
  const pick = (code: string) => {
    if (code === q.data?.business_type) return;
    if (q.data?.customised && !window.confirm(t('business.reset_confirm'))) return;
    void run(() => supabase.rpc('set_business_type', { p_org: org.id, p_type: code }), t('business.type_saved'));
  };
  const toggle = (key: FeatureKey, on: boolean) => {
    const features: Features = { ...(q.data?.features ?? {}), [key]: on };
    void run(() => supabase.rpc('save_product_features', { p_org: org.id, p_features: features }), t('common.saved'));
  };

  if (q.isPending) return <Skeleton className="h-64" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const b = q.data;
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader title={t('business.settings_title')} description={t('business.settings_subtitle')} />
        <div className="p-5"><BusinessTypePicker value={b?.business_type ?? null} onChange={pick} disabled={!editable || busy} /></div>
      </Card>
      <Card>
        <CardHeader title={t('business.features_title')}
          description={b?.customised ? t('business.features_customised') : t('business.features_subtitle', { type: b?.business_type_name ?? t('business.general') })}
          actions={b?.customised ? <Badge tone="warning">{t('business.customised')}</Badge> : undefined} />
        <ul className="divide-y divide-border">
          {FEATURE_KEYS.map((k) => (
            <li key={k} className="flex items-start justify-between gap-4 px-5 py-4">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-medium text-text">{t(`business.f.${k}`)}{SOON.has(k) && <Badge tone="neutral">{t('business.soon')}</Badge>}</p>
                <p className="text-sm text-muted">{t(`business.f.${k}_hint`)}</p>
              </div>
              <Switch label={<span className="sr-only">{t(`business.f.${k}`)}</span>} checked={b?.features?.[k] === true}
                disabled={!editable || busy} onChange={(e) => toggle(k, e.currentTarget.checked)} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
