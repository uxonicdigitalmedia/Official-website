import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui';
import { shiftMonth } from '../time';

export function MonthNav({ month, onChange, max }: { month: string; onChange: (m: string) => void; max?: string }) {
  const { t, i18n } = useTranslation();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const label = new Intl.DateTimeFormat(i18n.language === 'ta' ? 'ta-IN' : 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="icon" className="size-9" aria-label={t('hr.prev_month')} onClick={() => onChange(shiftMonth(month, -1))}><ChevronLeft className="size-4" aria-hidden /></Button>
      <span className="min-w-36 text-center text-sm font-semibold text-text" aria-live="polite">{label}</span>
      <Button variant="ghost" size="icon" className="size-9" aria-label={t('hr.next_month')} disabled={!!max && month >= max} onClick={() => onChange(shiftMonth(month, 1))}><ChevronRight className="size-4" aria-hidden /></Button>
    </div>
  );
}
