import { useTranslation } from 'react-i18next';
import { Badge, type Tone } from '@/components/ui';
import type { ExpenseStatus, InvoiceStatus, QuoteStatus } from '@/lib/database.types';

const TONES: Record<string, Tone> = {
  draft: 'neutral', sent: 'brand', partially_paid: 'warning', paid: 'success', overdue: 'danger', void: 'neutral',
  accepted: 'success', rejected: 'danger', expired: 'neutral', submitted: 'warning', approved: 'success',
};

export function DocStatusBadge({ status }: { status: InvoiceStatus | QuoteStatus }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[status] ?? 'neutral'} dot className={status === 'void' ? 'line-through' : undefined}>{t(`billing.status.${status}`)}</Badge>;
}
export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  const { t } = useTranslation();
  return <Badge tone={TONES[status] ?? 'neutral'} dot>{t(`billing.expense_status.${status}`)}</Badge>;
}
