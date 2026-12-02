import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarPlus, ChevronLeft, ChevronRight, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { TN_HOLIDAYS } from './tnHolidays';
import { CheckInPlaces } from './CheckInPlaces';
import { shiftSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { ShiftRow } from '@/lib/database.types';
import { Badge, Button, Card, CardHeader, ConfirmDialog, Dialog, ErrorState, Field, Input, PageHeader, PermissionDenied, Skeleton, Switch, useToast } from '@/components/ui';
import { useDepartments, useHolidays, useHrSetting, useLeaveTypes, useShifts } from '../api';

function useRun() {
  const { t } = useTranslation();
  const toast = useToast();
  return async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); return true; } catch (e) { toast.error(errorMessage(e, t)); return false; } };
}

export function HrSettingsPage() {
  const { t } = useTranslation();
  const { can } = useOrg();
  if (!can('hr.employees.manage')) return <PermissionDenied />;
  return (
    <>
      <PageHeader title={t('hr.settings')} description={t('hr.settings_subtitle')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Shifts />
        <LeaveTypes />
        <Holidays />
        <Departments />
        <CheckInPlaces />
      </div>
    </>
  );
}

function Departments() {
  const { t } = useTranslation();
  const { writable } = useOrg();
  const q = useDepartments();
  const m = useHrSetting('departments');
  const run = useRun();
  const [name, setName] = useState('');
  const [remove, setRemove] = useState<{ id: string; name: string } | null>(null);
  return (
    <Card>
      <CardHeader title={t('hr.departments')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t('hr.no_departments')}</p> : (
        <ul className="divide-y divide-border">{q.data.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm"><span className="text-text">{d.name}</span>
            {writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.delete_named', { name: d.name })} onClick={() => setRemove(d)}><Trash2 className="size-4" aria-hidden /></Button>}</li>
        ))}</ul>
      )}
      {writable && (
        <form className="flex gap-2 border-t border-border p-4" onSubmit={(e) => { e.preventDefault(); const v = name.trim(); if (v) void run(() => m.mutateAsync({ values: { name: v } }), t('hr.department_added')).then((ok) => ok && setName('')); }}>
          <Input aria-label={t('hr.new_department')} placeholder={t('hr.new_department_placeholder')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-10" />
          <Button type="submit" variant="secondary" loading={m.isPending}><Plus className="size-4" aria-hidden />{t('common.add')}</Button>
        </form>
      )}
      <ConfirmDialog open={!!remove} onClose={() => setRemove(null)} loading={m.isPending} title={t('hr.delete_named', { name: remove?.name ?? '' })} description={t('hr.delete_department_body')} confirmLabel={t('common.delete')}
        onConfirm={async () => { await run(() => m.mutateAsync({ id: remove!.id, remove: true }), t('crm.deleted')); setRemove(null); }} />
    </Card>
  );
}

function Shifts() {
  const { t } = useTranslation();
  const { writable } = useOrg();
  const q = useShifts();
  const [edit, setEdit] = useState<ShiftRow | 'new' | null>(null);
  return (
    <Card>
      <CardHeader title={t('hr.shifts')} description={t('hr.shifts_hint')} actions={writable && <Button variant="ghost" size="sm" onClick={() => setEdit('new')}><Plus className="size-4" aria-hidden />{t('common.add')}</Button>} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ul className="divide-y divide-border">{q.data.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
            <span className="min-w-0 flex-1"><span className="font-medium text-text">{s.name}</span> {s.is_default && <Badge tone="brand"><Star className="size-3" aria-hidden />{t('erp.default')}</Badge>}
              <span className="block text-xs text-muted">{s.start_time.slice(0, 5)} – {s.end_time.slice(0, 5)} · {t('hr.grace_n', { count: s.grace_minutes })}</span></span>
            {writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.edit_named', { name: s.name })} onClick={() => setEdit(s)}><Pencil className="size-4" aria-hidden /></Button>}
          </li>
        ))}</ul>
      )}
      {edit && <ShiftDialog shift={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function ShiftDialog({ shift, onClose }: { shift: ShiftRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const fe = useFieldError();
  const m = useHrSetting('shifts');
  const run = useRun();
  const { register, handleSubmit, formState } = useZodForm(shiftSchema, {
    defaultValues: { name: shift?.name ?? '', startTime: shift?.start_time.slice(0, 5) ?? '09:30', endTime: shift?.end_time.slice(0, 5) ?? '18:30', graceMinutes: shift?.grace_minutes ?? 10 },
  });
  const onSubmit = handleSubmit(async (v) => {
    const ok = await run(() => m.mutateAsync({ id: shift?.id, values: { name: v.name, start_time: v.startTime, end_time: v.endTime, grace_minutes: v.graceMinutes } }), t('common.saved'));
    if (ok) onClose();
  });
  return (
    <Dialog open onClose={onClose} size="sm" title={shift ? shift.name : t('hr.new_shift')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('hr.shift_name')} error={fe(formState.errors.name)}><Input autoFocus placeholder={t('hr.shift_placeholder')} {...register('name')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.starts')} error={fe(formState.errors.startTime)}><Input type="time" {...register('startTime')} /></Field>
          <Field label={t('hr.ends')} error={fe(formState.errors.endTime)}><Input type="time" {...register('endTime')} /></Field>
        </div>
        <Field label={t('hr.grace')} hint={t('hr.grace_hint')} error={fe(formState.errors.graceMinutes)}><Input type="number" min={0} max={240} {...register('graceMinutes')} /></Field>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={formState.isSubmitting}>{t('common.save')}</Button></div>
      </form>
    </Dialog>
  );
}

function LeaveTypes() {
  const { t } = useTranslation();
  const { writable } = useOrg();
  const q = useLeaveTypes();
  const m = useHrSetting('leave_types');
  const run = useRun();
  const [n, setN] = useState({ name: '', code: '', quota: '12' });
  return (
    <Card>
      <CardHeader title={t('hr.leave_types')} description={t('hr.leave_types_hint')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ul className="divide-y divide-border">{q.data.map((lt) => (
          <li key={lt.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
            <span className="min-w-0 flex-1"><span className="font-medium text-text">{lt.name}</span> <span className="text-xs text-muted">{lt.code}{!lt.is_paid && ` · ${t('hr.unpaid')}`}</span></span>
            <label className="flex items-center gap-2 text-xs text-muted">{t('hr.per_year')}
              <Input type="number" min={0} max={365} step="0.5" defaultValue={Number(lt.annual_quota)} disabled={!writable} className="h-9 w-20"
                onBlur={(e) => { const v = Number(e.target.value); if (v !== Number(lt.annual_quota) && v >= 0) void run(() => m.mutateAsync({ id: lt.id, values: { annual_quota: v } }), t('common.saved')); }} /></label>
            <Switch label={<span className="sr-only">{t('erp.active')}</span>} checked={lt.is_active} disabled={!writable} onChange={(e) => void run(() => m.mutateAsync({ id: lt.id, values: { is_active: e.target.checked } }), t('common.saved'))} />
          </li>
        ))}</ul>
      )}
      <p className="px-5 pb-3 text-xs text-muted">{t('hr.quota_zero')}</p>
      {writable && (
        <form className="grid grid-cols-[1fr_80px_80px_auto] gap-2 border-t border-border p-4"
          onSubmit={(e) => { e.preventDefault(); if (!n.name.trim() || !/^[A-Z]{1,6}$/.test(n.code)) return; void run(() => m.mutateAsync({ values: { name: n.name.trim(), code: n.code, annual_quota: Number(n.quota) || 0 } }), t('hr.leave_type_added')).then((ok) => ok && setN({ name: '', code: '', quota: '12' })); }}>
          <Input aria-label={t('hr.leave_type_name')} placeholder={t('hr.leave_type_placeholder')} value={n.name} maxLength={60} onChange={(e) => setN({ ...n, name: e.target.value })} className="h-10" />
          <Input aria-label={t('hr.code_label')} placeholder="EL" value={n.code} maxLength={6} onChange={(e) => setN({ ...n, code: e.target.value.toUpperCase().replace(/[^A-Z]/g, '') })} className="h-10" />
          <Input aria-label={t('hr.per_year')} type="number" min={0} max={365} value={n.quota} onChange={(e) => setN({ ...n, quota: e.target.value })} className="h-10" />
          <Button type="submit" variant="secondary" loading={m.isPending}><Plus className="size-4" aria-hidden /><span className="sr-only sm:not-sr-only">{t('common.add')}</span></Button>
        </form>
      )}
    </Card>
  );
}

/** Review the Tamil Nadu Government list for a year, untick or change dates, then add in one go. */
function TnHolidaysDialog({ year, existing, onClose }: { year: number; existing: Set<string>; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const qc = useQueryClient();
  const [rows, setRows] = useState(() => (TN_HOLIDAYS[year] ?? []).map((h) => ({ ...h, on: !existing.has(h.date) })));
  const [busy, setBusy] = useState(false);
  const chosen = rows.filter((r) => r.on && !existing.has(r.date) && r.date.startsWith(`${year}-`));
  const add = async () => {
    setBusy(true);
    try {
      const unique = [...new Map(chosen.map((r) => [r.date, r])).values()];
      unwrap(await supabase.from('holidays').insert(unique.map((r) => ({ org_id: org.id, date: r.date, name: r.name.trim().slice(0, 80) }))).select('id'));
      await qc.invalidateQueries({ queryKey: ['hr'] });
      await qc.invalidateQueries();
      toast.success(t('hr.tn_added', { count: unique.length }));
      onClose();
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  };
  return (
    <Dialog open onClose={onClose} title={t('hr.tn_title', { year })} description={t('hr.tn_body')}>
      <ul className="grid max-h-[55vh] gap-1 overflow-y-auto pr-1">
        {rows.map((r, i) => {
          const done = existing.has(r.date);
          return (
            <li key={i} className="grid grid-cols-[auto_150px_1fr] items-center gap-2 text-sm">
              <input type="checkbox" aria-label={r.name} className="size-4 accent-brand" checked={r.on && !done} disabled={done} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, on: e.target.checked } : x))} />
              <Input type="date" aria-label={t('billing.date')} value={r.date} disabled={done} min={`${year}-01-01`} max={`${year}-12-31`} className="h-9"
                onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, date: e.target.value } : x))} />
              <span className={done ? 'text-muted' : 'text-text'}>{r.name}{done && <span className="ml-1.5 text-xs">({t('hr.tn_already')})</span>}</span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-xs text-muted">{t('hr.tn_note')}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={add} loading={busy} disabled={chosen.length === 0}>{t('hr.tn_confirm', { count: chosen.length })}</Button>
      </div>
    </Dialog>
  );
}

function Holidays() {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const [year, setYear] = useState(new Date().getFullYear());
  const q = useHolidays(year);
  const m = useHrSetting('holidays');
  const run = useRun();
  const [n, setN] = useState({ date: '', name: '' });
  const [tn, setTn] = useState(false);
  return (
    <Card>
      <CardHeader title={t('hr.holidays')} description={t('hr.holidays_hint')}
        actions={<div className="flex items-center gap-1">
          {writable && TN_HOLIDAYS[year] && <Button variant="secondary" size="sm" className="mr-2" onClick={() => setTn(true)}><CalendarPlus className="size-4" aria-hidden />{t('hr.tn_add')}</Button>}
          <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.prev_year')} onClick={() => setYear(year - 1)}><ChevronLeft className="size-4" aria-hidden /></Button>
          <span className="w-12 text-center text-sm font-semibold text-text">{year}</span>
          <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.next_year')} onClick={() => setYear(year + 1)}><ChevronRight className="size-4" aria-hidden /></Button>
        </div>} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-16" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t('hr.no_holidays')}</p> : (
        <ul className="divide-y divide-border">{q.data.map((h) => (
          <li key={h.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
            <span className="w-28 shrink-0 text-muted">{formatDate(h.date, org.timezone)}</span><span className="min-w-0 flex-1 truncate text-text">{h.name}</span>
            {writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.delete_named', { name: h.name })} onClick={() => void run(() => m.mutateAsync({ id: h.id, remove: true }), t('crm.deleted'))}><Trash2 className="size-4" aria-hidden /></Button>}
          </li>
        ))}</ul>
      )}
      {writable && (
        <form className="grid grid-cols-[150px_1fr_auto] gap-2 border-t border-border p-4"
          onSubmit={(e) => { e.preventDefault(); if (!n.date || !n.name.trim()) return; void run(() => m.mutateAsync({ values: { date: n.date, name: n.name.trim() } }), t('hr.holiday_added')).then((ok) => ok && setN({ date: '', name: '' })); }}>
          <Input aria-label={t('billing.date')} type="date" value={n.date} onChange={(e) => setN({ ...n, date: e.target.value })} className="h-10" />
          <Input aria-label={t('hr.holiday_name')} placeholder={t('hr.holiday_placeholder')} value={n.name} maxLength={80} onChange={(e) => setN({ ...n, name: e.target.value })} className="h-10" />
          <Button type="submit" variant="secondary" loading={m.isPending}><Plus className="size-4" aria-hidden /><span className="sr-only sm:not-sr-only">{t('common.add')}</span></Button>
        </form>
      )}
      {tn && <TnHolidaysDialog year={year} existing={new Set((q.data ?? []).map((h) => h.date))} onClose={() => setTn(false)} />}
    </Card>
  );
}
