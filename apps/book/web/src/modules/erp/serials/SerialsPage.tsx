import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Fingerprint, Search } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { useOrg } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Card, EmptyState, ErrorState, Input, PageHeader, Skeleton, Table, Td, Th } from '@/components/ui';

type Hit = { id: string; description: string; document_id: string; invoice: { id: string; number: string | null; issue_date: string; bill_to: { name?: string; phone?: string } } | null };

/** Warranty check: which bill sold this serial / IMEI? (Serials are printed on the invoice line.) */
export function SerialsPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const [text, setText] = useState('');
  const term = text.trim().replace(/[,()*\\%]/g, '');
  const q = useQuery({
    queryKey: ['serials', org.id, term],
    enabled: term.length >= 4,
    queryFn: async () => unwrap(await supabase.from('invoice_items').select('id, description, document_id, invoice:invoices(id, number, issue_date, bill_to)')
      .eq('org_id', org.id).ilike('description', `%${term}%`).limit(50)) as unknown as Hit[],
  });
  return (
    <>
      <PageHeader title={t('erp.serial.title')} description={t('erp.serial.subtitle')} />
      <Card className="p-5">
        <label className="relative block max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('erp.serial.search')} aria-label={t('erp.serial.search')} className="pl-9" autoFocus />
        </label>
      </Card>
      {term.length >= 4 && (
        <Card className="mt-6">
          {q.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
            : q.data.length === 0 ? <EmptyState icon={Fingerprint} title={t('erp.serial.none', { term })} /> : (
            <Table>
              <thead><tr><Th>{t('billing.invoice')}</Th><Th>{t('billing.customer')}</Th><Th>{t('billing.item')}</Th></tr></thead>
              <tbody>{q.data.map((h) => (
                <tr key={h.id}>
                  <Td>{h.invoice ? <Link to={`/${org.slug}/billing/invoices/${h.invoice.id}`} className="font-medium text-text hover:text-brand hover:underline">{h.invoice.number ?? t('billing.status.draft')}</Link> : '—'}
                    {h.invoice && <div className="text-xs text-muted">{formatDate(h.invoice.issue_date, org.timezone)}</div>}</Td>
                  <Td>{h.invoice?.bill_to?.name ?? '—'}{h.invoice?.bill_to?.phone && <div className="text-xs text-muted">{h.invoice.bill_to.phone}</div>}</Td>
                  <Td className="whitespace-pre-line text-sm">{h.description}</Td>
                </tr>
              ))}</tbody>
            </Table>
          )}
        </Card>
      )}
    </>
  );
}
