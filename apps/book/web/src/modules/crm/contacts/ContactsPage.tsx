import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BookUser, Building2, Download, Plus, Search } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Skeleton, Table, Td, Th, cn, useToast } from '@/components/ui';
import { PAGE_SIZE, useCompanies, useContacts, useExport, usePersonName } from '../api';
import { QuickActions } from '../components/QuickActions';
import { printCsvPdf, toCsv } from '../csv';
import { useUrlState } from '../useUrlState';
import { CompanyFormDialog } from './CompanyFormDialog';
import { ContactFormDialog } from './ContactFormDialog';

function SearchBar({ value, onSearch, label }: { value: string; onSearch: (q: string) => void; label: string }) {
  const [q, setQ] = useState(value);
  return (
    <form className="relative border-b border-border p-4" onSubmit={(e) => { e.preventDefault(); onSearch(q.trim()); }}>
      <Search className="pointer-events-none absolute top-1/2 left-7.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => q !== value && onSearch(q.trim())} placeholder={label} aria-label={label} className="pl-10" />
    </form>
  );
}

export function ContactsPage() {
  const { t } = useTranslation();
  const { org, writable, can, hasFeature } = useOrg();
  const toast = useToast();
  const [f, setF] = useUrlState({ q: '', page: 1 });
  const q = useContacts(f);
  const name = usePersonName();
  const exp = useExport();
  const [open, setOpen] = useState(false);
  const base = `/${org.slug}/crm`;

  const doExport = async () => {
    try {
      const data = await exp.mutateAsync('contacts');
      printCsvPdf(`contacts-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(data, ['name', 'phone', 'email', 'designation', 'company', 'owner', 'created_at', 'notes']));
    } catch (e) { toast.error(errorMessage(e, t)); }
  };

  return (
    <>
      <PageHeader title={t('crm.contacts')} description={q.data ? t('crm.contacts_count', { count: q.data.total }) : undefined}
        actions={<>
          {can('data.export') && <Button variant="secondary" onClick={doExport} loading={exp.isPending} disabled={!hasFeature('export')} title={hasFeature('export') ? undefined : t('crm.export_plan')}><Download className="size-4" aria-hidden />{t('crm.export_pdf')}</Button>}
          {writable && <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_contact')}</Button>}
        </>} />
      <Card>
        <SearchBar value={f.q} onSearch={(v) => setF({ q: v })} label={t('crm.search_contacts')} />
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={BookUser} title={f.q ? t('crm.no_matches') : t('crm.no_contacts')} description={f.q ? undefined : t('crm.no_contacts_body')} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('crm.f.name')}</Th><Th className="hidden md:table-cell">{t('crm.f.company')}</Th><Th className="hidden lg:table-cell">{t('crm.f.owner')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
                <tbody>
                  {q.data.rows.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-2/50">
                      <Td>
                        <Link to={`${base}/contacts/${c.id}`} className="font-medium text-text hover:text-brand hover:underline">{c.name}</Link>
                        <div className="max-w-64 truncate text-xs text-muted">{[c.designation, c.email ?? c.phone].filter(Boolean).join(' · ')}</div>
                      </Td>
                      <Td className="hidden md:table-cell">{c.company ? <Link className="text-body hover:text-brand hover:underline" to={`${base}/companies/${c.company.id}`}>{c.company.name}</Link> : <span className="text-muted">—</span>}</Td>
                      <Td className="hidden text-body lg:table-cell">{name(c.owner_id)}</Td>
                      <Td className="text-right"><QuickActions phone={c.phone} email={c.email} name={c.name} compact /></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
      <ContactFormDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function CompaniesPage() {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const [f, setF] = useUrlState({ q: '', page: 1 });
  const q = useCompanies(f);
  const [open, setOpen] = useState(false);
  const base = `/${org.slug}/crm`;
  return (
    <>
      <PageHeader title={t('crm.companies')} description={q.data ? t('crm.companies_count', { count: q.data.total }) : undefined}
        actions={writable && <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_company')}</Button>} />
      <Card>
        <SearchBar value={f.q} onSearch={(v) => setF({ q: v })} label={t('crm.search_companies')} />
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={Building2} title={f.q ? t('crm.no_matches') : t('crm.no_companies')} description={f.q ? undefined : t('crm.no_companies_body')} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('crm.f.company_name')}</Th><Th className="hidden md:table-cell">{t('crm.f.industry')}</Th><Th className="text-right">{t('crm.contacts')}</Th><Th className="text-right">{t('crm.deals')}</Th></tr></thead>
                <tbody>
                  {q.data.rows.map((c) => (
                    <tr key={c.id} className="hover:bg-surface-2/50">
                      <Td><Link to={`${base}/companies/${c.id}`} className="font-medium text-text hover:text-brand hover:underline">{c.name}</Link><div className="text-xs text-muted">{c.phone ?? c.email}</div></Td>
                      <Td className="hidden text-body md:table-cell">{c.industry ?? '—'}</Td>
                      <Td className="text-right tabular-nums">{c.contacts[0]?.count ?? 0}</Td>
                      <Td className="text-right tabular-nums">{c.deals[0]?.count ?? 0}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
      <CompanyFormDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
