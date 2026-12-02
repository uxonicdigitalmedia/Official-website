import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { errorMessage, unwrap } from '@/lib/errors';
import { useOrg } from '@/lib/org';
import { businessKey, useOrgBusiness } from '@/lib/business';
import { Button, Dialog, useToast } from '@/components/ui';
import { BusinessTypePicker } from './BusinessTypePicker';

/** Workspaces made before business types existed: ask the admin once (per browser session). */
export function BusinessPrompt() {
  const { t } = useTranslation();
  const { org, can } = useOrg();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useOrgBusiness(org.id);
  const key = `uxonic.business-later.${org.id}`;
  const [later, setLater] = useState(() => { try { return sessionStorage.getItem(key) === '1'; } catch { return false; } });
  const [type, setType] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const open = can('org.settings.manage') && q.isSuccess && !!q.data && !q.data.business_type && !later;
  const close = () => { try { sessionStorage.setItem(key, '1'); } catch { /* ignore */ } setLater(true); };
  const save = async () => {
    if (!type) return;
    setSaving(true);
    try {
      qc.setQueryData(businessKey(org.id), unwrap(await supabase.rpc('set_business_type', { p_org: org.id, p_type: type })));
      toast.success(t('business.type_saved'));
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setSaving(false); }
  };
  if (!open) return null;
  return (
    <Dialog open onClose={close} size="lg" title={t('business.prompt_title')} description={t('business.prompt_subtitle', { name: org.name })}
      footer={<><Button variant="ghost" onClick={close}>{t('business.later')}</Button><Button onClick={save} loading={saving} disabled={!type}>{t('business.save_type')}</Button></>}>
      <BusinessTypePicker value={type} onChange={setType} disabled={saving} />
    </Dialog>
  );
}
