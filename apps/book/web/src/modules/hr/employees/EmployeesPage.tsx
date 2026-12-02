import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IdCard, Plus, UserRound } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate } from '@/lib/format';
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Select, Skeleton, Table, Td, Th, cn } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { SearchBox } from '@/modules/erp/components/SearchBox';
import { PAGE_SIZE, useDepartments, useEmployees } from '../api';
import { EmployeeDialog } from './EmployeeDialog';

export function EmployeesPage() {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const [f, setF] = useUrlState({ q: '', department: '', status: '', page: 1 });
  const q = useEmployees(f);
  const depts = useDepartments();
  const [create, setCreate] = useState(false);
  const manage = writable && can('hr.employees.manage');
  const deptName = (id: string | null) => (id ? depts.data?.find((d) => d.id === id)?.name : null) ?? '—';
  return (
    <>
      <PageHeader title={t('hr.employees')} description={t('hr.employees_subtitle')}
        actions={manage && <Button onClick={() => setCreate(true)}><Plus className="size-4" aria-hidden />{t('hr.new_employee')}</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <SearchBox value={f.q} onSearch={(v) => setF({ q: v })} label={t('hr.search_employees')} />
          <Select aria-label={t('hr.f.department')} value={f.department} onChange={(e) => setF({ department: e.target.value })} className="h-10 w-44">
            <option value="">{t('hr.all_departments')}</option>
            {(depts.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-10 w-40">
            <option value="">{t('hr.active')}</option><option value="inactive">{t('hr.former')}</option>
          </Select>
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={IdCard} title={t('hr.no_employees')} description={t('hr.no_employees_body')}
              action={manage && !f.q && <Button onClick={() => setCreate(true)}><Plus className="size-4" aria-hidden />{t('hr.new_employee')}</Button>} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('hr.employee')}</Th><Th className="hidden md:table-cell">{t('hr.f.department')}</Th><Th className="hidden sm:table-cell">{t('fields.phone')}</Th><Th className="hidden lg:table-cell">{t('hr.f.doj')}</Th><Th className="hidden md:table-cell">{t('hr.f.login')}</Th></tr></thead>
                <tbody>
                  {q.data.rows.map((e) => (
                    <tr key={e.id}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={e.full_name} size="sm" />
                          <div className="min-w-0">
                            <Link to={`/${org.slug}/hr/employees/${e.id}`} className="font-medium text-text hover:text-brand hover:underline">{e.full_name}</Link>
                            <div className="truncate text-xs text-muted">{[e.employee_code, e.designation].filter(Boolean).join(' · ') || t(`hr.types.${e.employment_type}`)}</div>
                          </div>
                        </div>
                      </Td>
                      <Td className="hidden md:table-cell">{deptName(e.department_id)}</Td>
                      <Td className="hidden sm:table-cell">{e.phone ? <a className="hover:underline" href={`tel:${e.phone}`}>{e.phone}</a> : '—'}</Td>
                      <Td className="hidden whitespace-nowrap lg:table-cell">{e.date_of_joining ? formatDate(e.date_of_joining, org.timezone) : '—'}</Td>
                      <Td className="hidden md:table-cell">{e.user_id ? <Badge tone="brand"><UserRound className="size-3" aria-hidden />{t('hr.has_login')}</Badge> : <span className="text-xs text-muted">{t('hr.no_login_short')}</span>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
      {create && <EmployeeDialog employee={null} onClose={() => setCreate(false)} />}
    </>
  );
}
