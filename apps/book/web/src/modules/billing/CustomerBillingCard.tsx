import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Card, CardHeader, ErrorState, LinkButton, Skeleton } from '@/components/ui';
import { useDocuments } from './api';
import { DocStatusBadge } from './components/badges';

/** Invoices for a CRM contact or company, shown on their profile page. */
export default function CustomerBillingCard({ contactId, companyId }: { contactId?: string; companyId?: string }) {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const filter = contactId ? { contactId } : { companyId: companyId! };
  const q = useDocuments('invoice', filter);
  const base = `/${org.slug}/billing`;
  const qs = contactId ? `contact=${contactId}` : `company=${companyId}`;
  const outstanding = (q.data?.rows ?? []).filter((d) => ['sent', 'partially_paid', 'overdue'].includes(d.status)).reduce((a, d) => a + Number((d as { balance: number }).balance), 0);
  return (
    <Card>
      <CardHeader title={t('billing.invoices')} description={outstanding > 0 ? t('billing.outstanding_is', { amount: formatINR(outstanding) }) : undefined}
        actions={writable && <LinkButton size="sm" variant="secondary" to={`${base}/invoices/new?${qs}`}><Plus className="size-4" aria-hidden />{t('billing.new_invoice')}</LinkButton>} />
      {q.isPending ? <div className="p-4"><Skeleton className="h-10" /></div>
        : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.rows.length === 0 ? <p className="px-4 py-5 text-sm text-muted">{t('billing.no_invoices')}</p>
        : (
          <ul className="divide-y divide-border">
            {q.data.rows.slice(0, 6).map((d) => (
              <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <Link to={`${base}/invoices/${d.id}`} className="text-sm font-medium text-text hover:text-brand hover:underline">{d.number ?? t('billing.draft_title')}</Link>
                  <div className="text-xs text-muted">{formatDate(d.issue_date, org.timezone)} · {formatINR(Number(d.total), 0)}</div>
                </div>
                <DocStatusBadge status={d.status} />
              </li>
            ))}
          </ul>
        )}
      <div className="flex flex-wrap gap-3 border-t border-border px-4 py-3 text-sm">
        <Link to={`${base}/quotations/new?${qs}`} className="font-semibold text-brand hover:underline">{t('billing.new_quote')}</Link>
        <Link to={`${base}/statement?${qs}`} className="font-semibold text-brand hover:underline">{t('billing.statement')}</Link>
      </div>
    </Card>
  );
}
