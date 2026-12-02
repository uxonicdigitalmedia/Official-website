import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Download } from 'lucide-react';
import Papa from 'papaparse';
import { ATTENDANCE_STATUSES, formatDuration } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import type { AttendanceStatus, DayCode } from '@/lib/database.types';
import { Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Select, Skeleton, Textarea, cn, useToast } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { useAttendanceDay, useHrMonth, useSetAttendance } from '../api';
import { DAY_CLASS } from '../components/badges';
import { MonthNav } from '../components/MonthNav';
import { monthDays, thisMonth, zonedIso, zonedTime } from '../time';

const CODES: DayCode[] = ['P', 'H', 'A', 'L', 'HO', 'WO'];

export function AttendancePage() {
  const { t } = useTranslation();
  const { org, can, writable, hasFeature } = useOrg();
  const now = thisMonth(org.timezone);
  const [f, setF] = useUrlState({ month: now });
  const q = useHrMonth(f.month);
  const [cell, setCell] = useState<{ employeeId: string; name: string; date: string } | null>(null);
  const manage = writable && can('hr.attendance.manage');
  const days = monthDays(f.month);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: org.timezone });

  const exportCsv = () => {
    if (!q.data) return;
    const rows = q.data.employees.map((e) => ({
      employee: e.name, code: e.code ?? '', department: e.department ?? '',
      ...Object.fromEntries(days.map((d, i) => [d.slice(8), e.cells[i] ?? ''])),
      present: e.present, half_days: e.half, absent: e.absent, leave: e.leave, late: e.late, hours: Math.round(e.worked_minutes / 6) / 10,
    }));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([Papa.unparse(rows)], { type: 'text/csv' }));
    a.download = `attendance-${f.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHeader title={t('hr.attendance')} description={manage ? t('hr.attendance_subtitle_manager') : t('hr.attendance_subtitle')}
        actions={<div className="flex flex-wrap items-center gap-2">
          <MonthNav month={f.month} onChange={(m) => setF({ month: m })} max={now} />
          {can('data.export') && hasFeature('export') && <Button variant="secondary" onClick={exportCsv} disabled={!q.data?.employees.length}><Download className="size-4" aria-hidden />{t('crm.export')}</Button>}
        </div>} />
      <Card>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-border px-4 py-3 text-xs text-muted" aria-label={t('hr.legend')}>
          {CODES.map((c) => <span key={c} className="inline-flex items-center gap-1.5"><span className={cn('grid size-5 place-items-center rounded text-[10px] font-semibold', DAY_CLASS[c])}>{c}</span>{t(`hr.code.${c}`)}</span>)}
        </div>
        {q.isPending ? <div className="p-4"><Skeleton className="h-40" /></div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.employees.length === 0 ? <EmptyState icon={CalendarCheck} title={t('hr.no_register')} description={t('hr.no_register_body')} />
          : (
            <div className={cn('overflow-x-auto', q.isFetching && 'opacity-70')}>
              <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr className="text-muted">
                    <th scope="col" className="sticky left-0 z-10 min-w-44 border-b border-border bg-surface px-3 py-2 text-left font-medium">{t('hr.employee')}</th>
                    {days.map((d) => {
                      const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
                      return <th key={d} scope="col" className={cn('w-8 border-b border-border px-0.5 py-2 text-center font-medium', d === today && 'text-brand')}>
                        <span className="block text-[10px] opacity-70">{t(`hr.days_short.${dow}`)}</span>{Number(d.slice(8))}</th>;
                    })}
                    {(['P', 'H', 'A', 'L'] as const).map((c) => <th key={c} scope="col" className="w-10 border-b border-border px-1 py-2 text-center font-medium">{c}</th>)}
                    <th scope="col" className="w-12 border-b border-border px-2 py-2 text-center font-medium">{t('hr.late_short')}</th>
                    <th scope="col" className="w-16 border-b border-border px-2 py-2 text-right font-medium">{t('hr.hours')}</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.employees.map((e) => (
                    <tr key={e.id}>
                      <th scope="row" className="sticky left-0 z-10 border-b border-border bg-surface px-3 py-1.5 text-left font-normal">
                        <Link to={`/${org.slug}/hr/employees/${e.id}`} className="block max-w-44 truncate text-sm font-medium text-text hover:text-brand hover:underline">{e.name}</Link>
                        {e.department && <span className="block truncate text-[11px] text-muted">{e.department}</span>}
                      </th>
                      {e.cells.map((c, i) => {
                        const d = days[i]!;
                        const label = `${e.name}, ${formatDate(d, org.timezone)}: ${c ? t(`hr.code.${c}`) : '—'}`;
                        const canEdit = manage && d <= today;
                        return (
                          <td key={d} className="border-b border-border p-0.5 text-center">
                            {canEdit ? (
                              <button type="button" aria-label={label} onClick={() => setCell({ employeeId: e.id, name: e.name, date: d })}
                                className={cn('grid size-7 place-items-center rounded text-[10px] font-semibold outline-offset-1 hover:ring-2 hover:ring-ring/50', DAY_CLASS[c])}>{c || '·'}</button>
                            ) : <span aria-label={label} className={cn('grid size-7 place-items-center rounded text-[10px] font-semibold', DAY_CLASS[c])}>{c}</span>}
                          </td>
                        );
                      })}
                      <td className="border-b border-border px-1 text-center font-semibold text-success tabular-nums">{e.present}</td>
                      <td className="border-b border-border px-1 text-center tabular-nums">{e.half}</td>
                      <td className="border-b border-border px-1 text-center text-danger tabular-nums">{e.absent}</td>
                      <td className="border-b border-border px-1 text-center tabular-nums">{e.leave}</td>
                      <td className="border-b border-border px-2 text-center text-warning tabular-nums">{e.late}</td>
                      <td className="border-b border-border px-2 text-right tabular-nums">{formatDuration(e.worked_minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
      {q.data && q.data.holidays.length > 0 && (
        <p className="mt-3 text-xs text-muted">{t('hr.holidays_this_month')}: {q.data.holidays.map((h) => `${Number(h.date.slice(8))} — ${h.name}`).join(' · ')}</p>
      )}
      {cell && <AttendanceDialog {...cell} onClose={() => setCell(null)} />}
    </>
  );
}

function AttendanceDialog({ employeeId, name, date, onClose }: { employeeId: string; name: string; date: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const q = useAttendanceDay(employeeId, date);
  const set = useSetAttendance();
  return (
    <Dialog open onClose={onClose} size="sm" title={name} description={formatDate(date, org.timezone)}>
      {q.isPending ? <Skeleton className="h-40" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <DayForm key={q.data?.id ?? 'new'} initial={{ status: q.data?.status ?? 'present', checkIn: zonedTime(q.data?.check_in, org.timezone), checkOut: zonedTime(q.data?.check_out, org.timezone), note: q.data?.note ?? '' }}
          exists={!!q.data} busy={set.isPending} onClose={onClose}
          onSave={async (v) => {
            try {
              await set.mutateAsync({
                employeeId, date, status: v.status,
                checkIn: v.status === 'present' || v.status === 'half_day' ? (v.checkIn ? zonedIso(date, v.checkIn, org.timezone) : null) : null,
                checkOut: v.status === 'present' || v.status === 'half_day' ? (v.checkOut ? zonedIso(date, v.checkOut, org.timezone) : null) : null,
                note: v.note || null,
              });
              toast.success(v.status ? t('hr.attendance_saved') : t('hr.attendance_cleared'));
              onClose();
            } catch (e) { toast.error(errorMessage(e, t)); }
          }} />
      )}
    </Dialog>
  );
}

type DayValues = { status: AttendanceStatus | null; checkIn: string; checkOut: string; note: string };
function DayForm({ initial, exists, busy, onSave, onClose }: { initial: DayValues; exists: boolean; busy: boolean; onSave: (v: DayValues) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState(initial);
  const timed = v.status === 'present' || v.status === 'half_day';
  const invalid = timed && !!v.checkOut && (!v.checkIn || v.checkOut < v.checkIn);
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!invalid) onSave(v); }}>
      <Field label={t('crm.f.status')}>
        <Select value={v.status ?? ''} onChange={(e) => setV({ ...v, status: e.target.value as AttendanceStatus })}>
          {ATTENDANCE_STATUSES.map((s) => <option key={s} value={s}>{t(`hr.att.${s}`)}</option>)}
        </Select>
      </Field>
      {timed && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.check_in')}><Input type="time" value={v.checkIn} onChange={(e) => setV({ ...v, checkIn: e.target.value })} /></Field>
          <Field label={t('hr.check_out')} error={invalid ? t('validation.time') : undefined}><Input type="time" value={v.checkOut} onChange={(e) => setV({ ...v, checkOut: e.target.value })} /></Field>
        </div>
      )}
      <Field label={t('erp.reason')} optional={t('common.optional')}><Textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder={t('hr.correction_placeholder')} /></Field>
      <div className="flex flex-wrap justify-between gap-2">
        {exists ? <Button variant="ghost" onClick={() => onSave({ ...v, status: null })} disabled={busy}>{t('hr.clear_day')}</Button> : <span />}
        <div className="flex gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={busy} disabled={invalid}>{t('common.save')}</Button></div>
      </div>
    </form>
  );
}
