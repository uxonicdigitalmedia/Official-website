import { Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useOrg } from '@/lib/org';
import { NavTabs, PageHeader } from '@/components/ui';

export function SettingsLayout() {
  const { t } = useTranslation();
  const { org, can, hasModule } = useOrg();
  const base = `/${org.slug}/settings`;
  const items = [
    { to: base, label: t('settings.tab_organization'), end: true },
    { to: `${base}/business`, label: t('settings.tab_business') },
    ...(hasModule('billing') && can('billing.settings.manage') ? [{ to: `${base}/billing-defaults`, label: t('settings.tab_billing_defaults') }] : []),
    { to: `${base}/subscription`, label: t('settings.tab_subscription') },
    { to: `${base}/profile`, label: t('settings.tab_profile') },
    { to: `${base}/security`, label: t('settings.tab_security') },
  ];
  return (
    <>
      <PageHeader title={t('settings.title')} description={t('settings.subtitle')} />
      <NavTabs items={items} label={t('settings.title')} />
      <Outlet />
    </>
  );
}
