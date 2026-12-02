import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Download, Plus, Search, Upload, UserPlus } from 'lucide-react';
import { LEAD_STATUSES, OPEN_LEAD_STATUSES, PRIORITIES } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import type { CrmPriority, LeadStatus } from '@/lib/database.types';
import {
  Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, Skeleton, SortHeader, Table, Td, Th, cn, useToast,
} from '@/components/ui';
import { PAGE_SIZE, useBulkUpdateLeads, useExport, useLeadSources, useLeads, usePersonName, useSoftDelete, type LeadFilters } from '../api';
import { LeadStatusBadge, PriorityBadge } from '../components/badges';
import { OwnerSelect } from '../components/OwnerSelect';
import { QuickActions } from '../components/QuickActions';
import { printCsvPdf, toCsv } from '../csv';
import { useUrlState } from '../useUrlState';
import { ImportLeadsDialog } from './ImportLeadsDialog';
import { LeadFormDialog } from './LeadFormDialog';

type SortKey = NonNullable<LeadFilters['sort']>;

export function LeadsPage() {
  const { t } = useTranslation();
  const { org, can, writable, hasFeature } = useOrg();
  const toast = useToast();
  const [f, setF] = useUrlState({ q: '', status: '', source: '', owner: '', priority: '', followUp: '', from: '', to: '', sort: 'created_at', dir: 'desc', page: 1 });
  const [qInput, setQInput] = useState(f.q);
  const filters: LeadFilters = { ...f, status: f.status as LeadStatus | '', priority: f.priority as CrmPriority | '', followUp: f.followUp as LeadFilters['followUp'], sort: f.sort as SortKey, dir: f.dir as 'asc' | 'desc' };
  const q = useLeads(filters);
  const sources = useLeadSources();
  const name = usePersonName();
  const bulk = useBulkUpdateLeads();
  const del = useSoftDelete('leads');
  const exp = useExport();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [newOpen, setNewOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const base = `/${org.slug}/crm`;
  const rows = q.data?.rows ?? [];
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const sourceName = (id: string | null) => sources.data?.find((s) => s.id === id)?.name ?? '—';
  const canManage = can('crm.assign');
  const filtered = !!(f.q || f.status || f.source || f.owner || f.priority || f.followUp || f.from || f.to);

  const onSort = (field: SortKey) => setF({ sort: field, dir: f.sort === field && f.dir === 'asc' ? 'desc' : 'asc' });
  const runBulk = async (values: { owner_id?: string; status?: LeadStatus }) => {
    try {
      const n = await bulk.mutateAsync({ ids: [...selected], values });
      toast.success(t('crm.bulk_done', { count: n }));
      setSelected(new Set());
    } catch (e) { toast.error(errorMessage(e, t)); }
  };
  const doExport = async () => {
    try {
      const data = await exp.mutateAsync('leads');
      printCsvPdf(`leads-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(data, ['name', 'phone', 'email', 'company_name', 'source', 'status', 'priority', 'owner', 'follow_up_at', 'created_at', 'notes']));
    } catch (e) { toast.error(errorMessage(e, t)); }
  };

  return (
    <>
      <PageHeader
        title={t('crm.leads')}
        description={q.data ? t('crm.leads_count', { count: q.data.total }) : undefined}
        actions={
          <>
            {can('data.export') && (
              <Button variant="secondary" onClick={doExport} loading={exp.isPending} disabled={!hasFeature('export')} title={hasFeature('export') ? undefined : t('crm.export_plan')}>
                <Download className="size-4" aria-hidden />{t('crm.export_pdf')}
              </Button>
            )}
            {can('crm.import') && writable && <Button variant="secondary" onClick={() => setImportOpen(true)}><Upload className="size-4" aria-hidden />{t('crm.import')}</Button>}
            {writable && <Button onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_lead')}</Button>}
          </>
        }
      />

      <Card>
        <div className="grid gap-3 border-b border-border p-4">
          <form className="relative" onSubmit={(e) => { e.preventDefault(); setF({ q: qInput.trim() }); }}>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input type="search" value={qInput} onChange={(e) => setQInput(e.target.value)} onBlur={() => qInput !== f.q && setF({ q: qInput.trim() })}
              placeholder={t('crm.search_leads')} aria-label={t('crm.search_leads')} className="pl-10" />
          </form>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-9">
              <option value="">{t('crm.all_open_statuses')}</option>
              {LEAD_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.lead_status.${s}`)}</option>)}
            </Select>
            <Select aria-label={t('crm.f.source')} value={f.source} onChange={(e) => setF({ source: e.target.value })} className="h-9">
              <option value="">{t('crm.all_sources')}</option>
              {(sources.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            {can('crm.leads.read_all') && <OwnerSelect aria-label={t('crm.f.owner')} allowAll={t('crm.all_owners')} value={f.owner} onChange={(e) => setF({ owner: e.target.value })} className="h-9" />}
            <Select aria-label={t('crm.f.priority')} value={f.priority} onChange={(e) => setF({ priority: e.target.value })} className="h-9">
              <option value="">{t('crm.all_priorities')}</option>
              {PRIORITIES.map((p) => <option key={p} value={p}>{t(`crm.priority.${p}`)}</option>)}
            </Select>
            <Select aria-label={t('crm.f.follow_up')} value={f.followUp} onChange={(e) => setF({ followUp: e.target.value })} className="h-9">
              <option value="">{t('crm.any_follow_up')}</option>
              <option value="overdue">{t('crm.follow_overdue')}</option>
              <option value="today">{t('crm.follow_today')}</option>
              <option value="week">{t('crm.follow_week')}</option>
            </Select>
            <div className="col-span-2 flex items-center gap-1 sm:col-span-1 lg:col-span-1">
              <Input type="date" aria-label={t('crm.created_from')} value={f.from} onChange={(e) => setF({ from: e.target.value })} className="h-9 min-w-0 px-2 text-xs" />
              <Input type="date" aria-label={t('crm.created_to')} value={f.to} onChange={(e) => setF({ to: e.target.value })} className="h-9 min-w-0 px-2 text-xs" />
            </div>
          </div>
          {filtered && (
            <button type="button" className="justify-self-start text-xs font-semibold text-brand hover:underline"
              onClick={() => { setQInput(''); setF({ q: '', status: '', source: '', owner: '', priority: '', followUp: '', from: '', to: '' }); }}>
              {t('crm.clear_filters')}
            </button>
          )}
        </div>

        {selected.size > 0 && writable && (
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-brand-soft/50 px-4 py-2.5 text-sm" role="region" aria-label={t('crm.bulk_actions')}>
            <span className="font-semibold text-text">{t('crm.selected', { count: selected.size })}</span>
            {canManage && (
              <OwnerSelect aria-label={t('crm.bulk_assign')} allowAll={t('crm.bulk_assign')} value="" className="h-9 w-48"
                onChange={(e) => e.target.value && runBulk({ owner_id: e.target.value })} />
            )}
            <Select aria-label={t('crm.bulk_status')} value="" className="h-9 w-44" onChange={(e) => e.target.value && runBulk({ status: e.target.value as LeadStatus })}>
              <option value="">{t('crm.bulk_status')}</option>
              {OPEN_LEAD_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.lead_status.${s}`)}</option>)}
            </Select>
            {can('crm.leads.delete') && <Button variant="ghost" size="sm" className="text-danger" onClick={() => setConfirmDelete(true)}>{t('common.delete')}</Button>}
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>{t('crm.clear_selection')}</Button>
          </div>
        )}

        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : rows.length === 0 ? (
            <EmptyState icon={UserPlus} title={filtered ? t('crm.no_leads_match') : t('crm.no_leads')} description={filtered ? t('crm.no_leads_match_body') : t('crm.no_leads_body')}
              action={!filtered && writable && <Button onClick={() => setNewOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_lead')}</Button>} />
          ) : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead>
                  <tr>
                    {writable && (
                      <Th className="w-10">
                        <input type="checkbox" className="size-4 accent-[var(--brand)]" aria-label={t('crm.select_all')} checked={allSelected}
                          onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))} />
                      </Th>
                    )}
                    <SortHeader label={t('crm.f.name')} field="name" sort={filters.sort!} dir={filters.dir!} onSort={onSort} />
                    <SortHeader label={t('crm.f.status')} field="status" sort={filters.sort!} dir={filters.dir!} onSort={onSort} />
                    <Th className="hidden md:table-cell">{t('crm.f.source')}</Th>
                    <SortHeader label={t('crm.f.priority')} field="priority" sort={filters.sort!} dir={filters.dir!} onSort={onSort} className="hidden md:table-cell" />
                    <Th className="hidden lg:table-cell">{t('crm.f.owner')}</Th>
                    <SortHeader label={t('crm.f.follow_up')} field="follow_up_at" sort={filters.sort!} dir={filters.dir!} onSort={onSort} className="hidden sm:table-cell" />
                    <SortHeader label={t('crm.f.created')} field="created_at" sort={filters.sort!} dir={filters.dir!} onSort={onSort} className="hidden xl:table-cell" />
                    <Th><span className="sr-only">{t('common.actions')}</span></Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l) => {
                    const overdue = l.follow_up_at && new Date(l.follow_up_at) < new Date();
                    return (
                      <tr key={l.id} className="hover:bg-surface-2/50">
                        {writable && (
                          <Td className="w-10">
                            <input type="checkbox" className="size-4 accent-[var(--brand)]" aria-label={t('crm.select_row', { name: l.name })} checked={selected.has(l.id)}
                              onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); return n; })} />
                          </Td>
                        )}
                        <Td>
                          <Link to={`${base}/leads/${l.id}`} className="font-medium text-text hover:text-brand hover:underline">{l.name}</Link>
                          <div className="max-w-56 truncate text-xs text-muted">{l.company_name || l.phone || l.email}</div>
                        </Td>
                        <Td><LeadStatusBadge status={l.status} /></Td>
                        <Td className="hidden text-body md:table-cell">{sourceName(l.source_id)}</Td>
                        <Td className="hidden md:table-cell"><PriorityBadge priority={l.priority} /></Td>
                        <Td className="hidden text-body lg:table-cell">{name(l.owner_id)}</Td>
                        <Td className={cn('hidden whitespace-nowrap sm:table-cell', overdue ? 'font-semibold text-danger' : 'text-body')}>{l.follow_up_at ? formatDateTime(l.follow_up_at, org.timezone) : '—'}</Td>
                        <Td className="hidden whitespace-nowrap text-muted xl:table-cell">{formatDate(l.created_at, org.timezone)}</Td>
                        <Td className="text-right"><QuickActions phone={l.phone} email={l.email} name={l.name} compact /></Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
              <Pagination page={q.data!.page} pageSize={PAGE_SIZE} total={q.data!.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>

      <LeadFormDialog open={newOpen} onClose={() => setNewOpen(false)} />
      <ImportLeadsDialog open={importOpen} onClose={() => setImportOpen(false)} />
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} loading={del.isPending}
        title={t('crm.delete_leads_title', { count: selected.size })} description={t('crm.delete_leads_body')} confirmLabel={t('common.delete')}
        onConfirm={async () => {
          try { await del.mutateAsync([...selected]); toast.success(t('crm.deleted')); setSelected(new Set()); } catch (e) { toast.error(errorMessage(e, t)); }
          setConfirmDelete(false);
        }} />
    </>
  );
}
