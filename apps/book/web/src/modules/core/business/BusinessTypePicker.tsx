import { useTranslation } from 'react-i18next';
import { Briefcase, Cake, Check, Pill, Shirt, ShoppingCart, Smartphone, Store, Wrench, type LucideIcon } from 'lucide-react';
import { useBusinessTypes } from '@/lib/business';
import { ErrorState, Skeleton, cn } from '@/components/ui';

const ICONS: Record<string, LucideIcon> = { shirt: Shirt, 'shopping-cart': ShoppingCart, pill: Pill, smartphone: Smartphone, wrench: Wrench, briefcase: Briefcase, store: Store, cake: Cake };
export const businessIcon = (icon: string | null | undefined): LucideIcon => ICONS[icon ?? ''] ?? Store;

/** Cards to choose a business type (onboarding, Settings, the first-visit prompt). */
export function BusinessTypePicker({ value, onChange, disabled }: { value: string | null; onChange: (code: string) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  const types = useBusinessTypes();
  if (types.isPending) return <div className="grid gap-3 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>;
  if (types.isError) return <ErrorState error={types.error} onRetry={() => types.refetch()} />;
  return (
    <div role="radiogroup" aria-label={t('business.pick_label')} className="grid gap-3 sm:grid-cols-2">
      {types.data.map((bt) => {
        const Icon = businessIcon(bt.icon);
        const on = value === bt.code;
        return (
          <button key={bt.code} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(bt.code)}
            className={cn('flex items-start gap-3 rounded-lg border p-4 text-left transition-colors disabled:opacity-60',
              on ? 'border-primary bg-surface-2 ring-2 ring-primary/20' : 'border-border hover:border-border-strong')}>
            <span className={cn('grid size-10 shrink-0 place-items-center rounded-md', on ? 'bg-primary text-on-primary' : 'bg-surface-2 text-text')}><Icon className="size-5" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2 font-semibold text-text">{bt.name}{on && <Check className="size-4 text-brand" aria-hidden />}</span>
              {bt.description && <span className="mt-0.5 block text-xs text-muted">{bt.description}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
