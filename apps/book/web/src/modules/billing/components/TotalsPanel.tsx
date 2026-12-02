import { useTranslation } from 'react-i18next';
import { amountInWords, type Totals } from '@uxonic/shared';
import { formatINR } from '@/lib/format';
import { cn } from '@/components/ui';

export function TotalsPanel({ totals, inter, paid, className }: { totals: Totals; inter: boolean; paid?: number; className?: string }) {
  const { t } = useTranslation();
  const row = (label: string, value: string, strong = false) => (
    <div className={cn('flex justify-between gap-4', strong && 'border-t border-text pt-2 font-display text-base font-semibold text-text')}>
      <span className={strong ? '' : 'text-muted'}>{label}</span>
      <span className="tabular-nums text-text">{value}</span>
    </div>
  );
  return (
    <div className={cn('grid gap-1.5 text-sm', className)}>
      {row(t('billing.subtotal'), formatINR(totals.subtotal))}
      {totals.discount_total > 0 && row(t('billing.discount'), `− ${formatINR(totals.discount_total)}`)}
      {row(t('billing.taxable'), formatINR(totals.taxable_total))}
      {inter ? row('IGST', formatINR(totals.igst)) : (<>{row('CGST', formatINR(totals.cgst))}{row('SGST', formatINR(totals.sgst))}</>)}
      {totals.round_off !== 0 && row(t('billing.round_off'), formatINR(totals.round_off))}
      {row(t('billing.total'), formatINR(totals.total, 0), true)}
      {paid !== undefined && paid > 0 && (
        <>
          {row(t('billing.paid'), `− ${formatINR(paid)}`)}
          {row(t('billing.balance_due'), formatINR(totals.total - paid), true)}
        </>
      )}
      <p className="pt-1 text-xs text-muted">{amountInWords(totals.total)}</p>
    </div>
  );
}
