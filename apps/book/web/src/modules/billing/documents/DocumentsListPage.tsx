import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FileText, Plus, Search } from 'lucide-react';
import { INVOICE_STATUSES, QUOTE_STATUSES } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Card, EmptyState, ErrorState, Input, LinkButton, PageHeader, Pagination, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, useDocuments, type DocKind } from '../api';
import { DocStatusBadge } from '../components/badges';

export function DocumentsListPage({ kind }: { kind: DocKind }) {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const [f, setF] = useUrlState({ q: '', status: '', from: '', to: '', page: 1 });
  const [qInput, setQInput] = useState(f.q);
  const q = useDocuments(kind, f);
  const path = kind === 'invoice' ? 'invoices' : 'quotations';
  const base = `/${org.slug}/billing/${path}`;
  const statuses = kind === 'invoice' ? INVOICE_STATUSES : QUOTE_STATUSES;
  const filtered = !!(f.q || f.status || f.from || f.to);
  const today = new Date().toLocaleDateString('en-CA');

  return (
    <>
      <PageHeader title={t(kind === 'invoice' ? 'billing.invoices' : 'billing.quotations')}
        description={q.data ? t(kind === 'invoice' ? 'billing.invoices_count' : 'billing.quotes_count', { count: q.data.total }) : undefined}
        actions={writable && <LinkButton to={`${base}/new`}><Plus className="size-4" aria-hidden />{t(kind === 'invoice' ? 'billing.new_invoice' : 'billing.new_quote')}</LinkButton>} />
      <Card>
        <div className="grid gap-2 border-b border-border p-4 sm:grid-cols-[1fr_180px_150px_150px]">
          <form className="relative" onSubmit={(e) => { e.preventDefault(); setF({ q: qInput.trim() }); }}>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} onBlur={() => qInput !== f.q && setF({ q: qInput.trim() })}
              placeholder={t('billing.search')} aria-label={t('billing.search')} className="h-10 pl-10" />
          </form>
          <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-10">
            <option value="">{t('billing.all_statuses')}</option>
            {statuses.map((s) => <option key={s} value={s}>{t(`billing.status.${s}`)}</option>)}
          </Select>
          <Input type="date" aria-label={t('crm.created_from')} value={f.from} onChange={(e) => setF({ from: e.target.value })} className="h-10" />
          <Input type="date" aria-label={t('crm.created_to')} value={f.to} onChange={(e) => setF({ to: e.target.value })} className="h-10" />
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? (
            <EmptyState icon={FileText} title={filtered ? t('crm.no_matches') : t(kind === 'invoice' ? 'billing.no_invoices' : 'billing.no_quotes')}
              description={filtered ? undefined : t(kind === 'invoice' ? 'billing.no_invoices_body' : 'billing.no_quotes_body')}
              action={!filtered && writable && <LinkButton to={`${base}/new`}><Plus className="size-4" aria-hidden />{t(kind === 'invoice' ? 'billing.new_invoice' : 'billing.new_quote')}</LinkButton>} />
          ) : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr>
                  <Th>{t('billing.number')}</Th><Th>{t('billing.customer')}</Th><Th className="hidden md:table-cell">{t('billing.issue_date')}</Th>
                  <Th className="hidden md:table-cell">{t(kind === 'invoice' ? 'billing.due_date' : 'billing.valid_until')}</Th>
                  <Th className="text-right">{t('billing.total')}</Th>{kind === 'invoice' && <Th className="hidden text-right sm:table-cell">{t('billing.balance')}</Th>}
                  <Th>{t('crm.f.status')}</Th>
                </tr></thead>
                <tbody>
                  {q.data.rows.map((d) => {
                    const late = kind === 'invoice' && ['sent', 'partially_paid', 'overdue'].includes(d.status) && d.end_date < today;
                    return (
                      <tr key={d.id} className="hover:bg-surface-2/50">
                        <Td><Link to={`${base}/${d.id}`} className="font-medium whitespace-nowrap text-text hover:text-brand hover:underline">{d.number ?? t('billing.draft_title')}</Link></Td>
                        <Td className="max-w-56 truncate">{d.bill_to.name}</Td>
                        <Td className="hidden whitespace-nowrap text-muted md:table-cell">{formatDate(d.issue_date, org.timezone)}</Td>
                        <Td className={cn('hidden whitespace-nowrap md:table-cell', late ? 'font-semibold text-danger' : 'text-muted')}>{formatDate(d.end_date, org.timezone)}</Td>
                        <Td className="text-right tabular-nums">{formatINR(Number(d.total), 0)}</Td>
                        {kind === 'invoice' && <Td className="hidden text-right tabular-nums sm:table-cell">{d.status === 'void' || d.status === 'draft' ? '—' : formatINR(Number((d as { balance: number }).balance))}</Td>}
                        <Td><DocStatusBadge status={d.status} /></Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
    </>
  );
}
