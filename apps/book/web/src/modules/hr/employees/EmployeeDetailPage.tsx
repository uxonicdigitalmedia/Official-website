import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, IdCard, Pencil, UserMinus, UserPlus } from 'lucide-react';
import { formatDuration } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { Avatar, Button, Card, CardHeader, Dialog, EmptyState, ErrorState, Field, Input, LinkButton, PageSkeleton, Skeleton, Table, Td, Th, useToast } from '@/components/ui';
import { usePersonName } from '@/modules/crm/api';
import { useAttendanceList, useDepartments, useEmployee, useSaveEmployee, useShifts } from '../api';
import { AttendanceBadge } from '../components/badges';
import { Balances } from '../components/Balances';
import { MonthNav } from '../components/MonthNav';
import { clock, thisMonth } from '../time';
import { EmployeeDialog } from './EmployeeDialog';
import { SalaryCard } from './SalaryCard';

export function EmployeeDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const toast = useToast();
  const q = useEmployee(id);
  const depts = useDepartments();
  const shifts = useShifts();
  const person = usePersonName();
  const save = useSaveEmployee();
  const [edit, setEdit] = useState(false);
  const [exit, setExit] = useState(false);
  const [exitDate, setExitDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [month, setMonth] = useState(thisMonth(org.timezone));
  const att = useAttendanceList(id, month);
  const base = `/${org.slug}/hr`;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={IdCard} title={t('hr.employee_not_found')} action={<LinkButton variant="secondary" to={`${base}/employees`}>{t('hr.employees')}</LinkButton>} />;
  const e = q.data;
  const manage = writable && can('hr.employees.manage');
  const shift = shifts.data?.find((s) => s.id === e.shift_id) ?? shifts.data?.find((s) => s.is_default);
  const run = async (values: Parameters<typeof save.mutateAsync>[0]['values'], ok: string) => {
    try { await save.mutateAsync({ id: e.id, values }); toast.success(ok); setExit(false); } catch (err) { toast.error(errorMessage(err, t)); }
  };

  return (
    <>
      <Link to={`${base}/employees`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('hr.employees')}</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar name={e.full_name} size="lg" />
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[28px]">{e.full_name}</h1>
            <p className="mt-1 text-sm text-muted">{[e.designation, depts.data?.find((d) => d.id === e.department_id)?.name, e.employee_code].filter(Boolean).join(' · ') || t(`hr.types.${e.employment_type}`)}
              {!e.is_active && <span className="ml-2 font-semibold text-danger">{t('hr.left_on', { date: e.exit_date ? formatDate(e.exit_date, org.timezone) : '—' })}</span>}</p>
          </div>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>
            {e.is_active ? <Button variant="ghost" onClick={() => setExit(true)}><UserMinus className="size-4" aria-hidden />{t('hr.mark_left')}</Button>
              : <Button variant="ghost" loading={save.isPending} onClick={() => run({ is_active: true, exit_date: null }, t('hr.restored'))}><UserPlus className="size-4" aria-hidden />{t('hr.restore')}</Button>}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <Card className="min-w-0">
          <CardHeader title={t('hr.attendance')} actions={<MonthNav month={month} onChange={setMonth} max={thisMonth(org.timezone)} />} />
          {att.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : att.isError ? <ErrorState error={att.error} onRetry={() => att.refetch()} />
            : att.data.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('hr.no_attendance_month')}</p> : (
            <Table>
              <thead><tr><Th>{t('billing.date')}</Th><Th>{t('crm.f.status')}</Th><Th className="text-right">{t('hr.check_in')}</Th><Th className="text-right">{t('hr.check_out')}</Th><Th className="hidden text-right sm:table-cell">{t('hr.worked')}</Th></tr></thead>
              <tbody>
                {att.data.map((a) => (
                  <tr key={a.id}>
                    <Td className="whitespace-nowrap">{formatDate(a.date, org.timezone)}{a.source === 'manager' && <span className="block text-xs text-muted">{t('hr.corrected')}</span>}</Td>
                    <Td><AttendanceBadge status={a.status} />{a.late_minutes > 0 && <span className="ml-1.5 text-xs text-warning">{t('hr.late_by', { time: formatDuration(a.late_minutes) })}</span>}
                      {a.check_in_outside && <span className="mt-0.5 block text-xs font-medium text-danger">{a.check_in_distance_m ? t('hr.away_km', { km: (a.check_in_distance_m / 1000).toFixed(1) }) : t('hr.away_from_office')}</span>}</Td>
                    <Td className="text-right tabular-nums">{clock(a.check_in, org.timezone)}</Td>
                    <Td className="text-right tabular-nums">{clock(a.check_out, org.timezone)}</Td>
                    <Td className="hidden text-right tabular-nums sm:table-cell">{formatDuration(a.worked_minutes)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <div className="grid content-start gap-6">
          <Card className="grid gap-3 p-5 text-sm">
            <Row label={t('fields.phone')} value={e.phone ? <a className="hover:underline" href={`tel:${e.phone}`}>{e.phone}</a> : '—'} />
            <Row label={t('fields.email')} value={e.email ?? '—'} />
            <Row label={t('hr.f.doj')} value={e.date_of_joining ? formatDate(e.date_of_joining, org.timezone) : '—'} />
            <Row label={t('hr.f.shift')} value={shift ? `${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)}` : '—'} />
            <Row label={t('hr.f.weekly_off')} value={e.weekly_offs.map((d) => t(`hr.days.${d}`)).join(', ') || '—'} />
            <Row label={t('hr.f.login')} value={e.user_id ? person(e.user_id) : t('hr.no_login_short')} />
            {e.emergency_contact && <Row label={t('hr.f.emergency')} value={e.emergency_contact} />}
          </Card>
          <SalaryCard employeeId={e.id} />
          <Balances employeeId={e.id} />
        </div>
      </div>

      {edit && <EmployeeDialog employee={e} onClose={() => setEdit(false)} />}
      <Dialog open={exit} onClose={() => setExit(false)} size="sm" title={t('hr.mark_left_title', { name: e.full_name })} description={t('hr.mark_left_body')}>
        <form className="grid gap-4" onSubmit={(ev) => { ev.preventDefault(); void run({ exit_date: exitDate, is_active: false }, t('hr.marked_left')); }}>
          <Field label={t('hr.f.exit_date')}><Input type="date" value={exitDate} onChange={(ev) => setExitDate(ev.target.value)} required /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setExit(false)}>{t('common.cancel')}</Button><Button type="submit" variant="danger" loading={save.isPending}>{t('hr.mark_left')}</Button></div>
        </form>
      </Dialog>
    </>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex justify-between gap-4"><span className="text-muted">{label}</span><span className="min-w-0 truncate text-right font-medium text-text">{value}</span></div>;
}
