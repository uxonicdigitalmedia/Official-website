import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Printer, ScrollText } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Button, Card, EmptyState, ErrorState, PageSkeleton, Table, Td, Th } from '@/components/ui';
import { useCompany, useContact } from '@/modules/crm/api';
import { useStatement } from './api';

/** Printable customer statement: invoices and payments with a running balance. */
export function StatementPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [params] = useSearchParams();
  const contactId = params.get('contact') ?? undefined;
  const companyId = params.get('company') ?? undefined;
  const contact = useContact(contactId);
  const company = useCompany(companyId);
  const q = useStatement(contactId, companyId);
  const name = contact.data?.name ?? company.data?.name ?? '';
  const back = contactId ? `/${org.slug}/crm/contacts/${contactId}` : companyId ? `/${org.slug}/crm/companies/${companyId}` : `/${org.slug}/billing/invoices`;
  if (q.isPending && (contactId || companyId)) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const rows = q.data ?? [];
  const balance = rows.length ? Number(rows[rows.length - 1]!.balance) : 0;
  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link to={back} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('common.back')}</Link>
        <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('billing.print')}</Button>
      </div>
      <Card className="p-6 sm:p-8 print:border-0 print:shadow-none">
        <div className="flex flex-wrap justify-between gap-4">
          <div><div className="font-display text-lg font-semibold text-text">{org.name}</div>{org.gstin && <div className="text-xs text-muted">GSTIN {org.gstin}</div>}</div>
          <div className="text-right"><h1 className="text-xl">{t('billing.statement')}</h1><div className="text-sm text-muted">{name}</div><div className="text-xs text-muted">{formatDate(new Date(), org.timezone)}</div></div>
        </div>
        {rows.length === 0 ? <EmptyState icon={ScrollText} title={t('billing.statement_empty')} /> : (
          <div className="-mx-6 mt-6 sm:-mx-8">
            <Table>
              <thead><tr><Th>{t('billing.date')}</Th><Th>{t('billing.particulars')}</Th><Th className="text-right">{t('billing.debit')}</Th><Th className="text-right">{t('billing.credit')}</Th><Th className="text-right">{t('billing.balance')}</Th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <Td className="whitespace-nowrap">{formatDate(r.entry_date, org.timezone)}</Td>
                    <Td>{r.kind === 'invoice' ? <Link className="text-brand hover:underline" to={`/${org.slug}/billing/invoices/${r.invoice_id}`}>{t('billing.invoice')} {r.ref}</Link> : <span>{t('billing.payment_ref', { ref: r.ref })}</span>}</Td>
                    <Td className="text-right tabular-nums">{Number(r.debit) ? formatINR(Number(r.debit)) : ''}</Td>
                    <Td className="text-right tabular-nums">{Number(r.credit) ? formatINR(Number(r.credit)) : ''}</Td>
                    <Td className="text-right font-semibold tabular-nums">{formatINR(Number(r.balance))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-4 flex justify-end px-6 sm:px-8"><div className="font-display text-lg font-semibold text-text">{t('billing.balance_due')}: {formatINR(balance)}</div></div>
          </div>
        )}
      </Card>
    </>
  );
}
