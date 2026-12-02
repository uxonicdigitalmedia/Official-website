import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { useOrg } from '@/lib/org';
import type { ModuleDefinition } from '@/app/moduleRegistry';
import { Badge, Card, LinkButton } from '@/components/ui';

/** Shown for modules that are not live yet, or live but not on the plan. Never a broken screen. */
export function ComingSoonPage({ module: m, notInPlan = false }: { module: ModuleDefinition; notInPlan?: boolean }) {
  const { t } = useTranslation();
  const { org, can } = useOrg();
  return (
    <Card className="mx-auto max-w-2xl p-8 text-center sm:p-12">
      <span className="mx-auto grid size-14 place-items-center rounded-xl bg-brand-soft text-brand"><m.icon className="size-6" aria-hidden /></span>
      <Badge tone={notInPlan ? 'brand' : 'neutral'} className="mt-5">{notInPlan ? t('shell.not_in_plan') : t('shell.coming_soon')}</Badge>
      <h1 className="mt-3 text-3xl">{t(m.nameKey)}</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted">{t(m.descriptionKey)}</p>
      <ul className="mx-auto mt-8 grid max-w-sm gap-2.5 text-left text-sm text-text">
        {m.plannedKeys.map((k) => (
          <li key={k} className="flex items-start gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden />{t(k)}</li>
        ))}
      </ul>
      <p className="mt-8 text-xs text-muted">{notInPlan ? (can('org.billing.manage') ? t('shell.not_in_plan_note') : t('shell.not_in_plan_ask')) : t('shell.coming_soon_note')}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {notInPlan && can('org.billing.manage') && <LinkButton to={`/${org.slug}/settings/subscription`}>{t('shell.get_books')}</LinkButton>}
        <LinkButton to={`/${org.slug}`} variant="secondary">{t('shell.back_to_overview')}</LinkButton>
      </div>
    </Card>
  );
}
