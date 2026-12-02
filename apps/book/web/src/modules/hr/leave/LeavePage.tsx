import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWatch } from 'react-hook-form';
import { Ban, Check, Plane, Plus, X } from 'lucide-react';
import { LEAVE_STATUSES, leaveRequestSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Card, Checkbox, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Skeleton, Table, Td, Textarea, Th, cn, useToast } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, useApplyLeave, useEmployeeOptions, useHrOverview, useLeaveAction, useLeaveRequests, useLeaveTypes, type LeaveWithRefs } from '../api';
import { Balances } from '../components/Balances';
import { tomorrow } from '../time';
import { LeaveStatusBadge } from '../components/badges';

export function LeavePage() {
  const { t } = useTranslation();
  const { org, can, writable, access } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const ov = useHrOverview();
  const me = ov.data?.me?.employee_id;
  const approver = can('hr.leave.approve');
  const [f, setF] = useUrlState({ status: '', page: 1 });
  const q = useLeaveRequests(f);
  const act = useLeaveAction();
  const [apply, setApply] = useState(false);
  const [reject, setReject] = useState<LeaveWithRefs | null>(null);
  const [note, setNote] = useState('');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: org.timezone });
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };
  const range = (r: LeaveWithRefs) => r.from_date === r.to_date ? formatDate(r.from_date, org.timezone) : `${formatDate(r.from_date, org.timezone)} – ${formatDate(r.to_date, org.timezone)}`;

  return (
    <>
      <PageHeader title={t('hr.leave')} description={approver ? t('hr.leave_subtitle_approver') : t('hr.leave_subtitle')}
        actions={writable && (me || approver) && <Button onClick={() => setApply(true)}><Plus className="size-4" aria-hidden />{t('hr.apply_leave')}</Button>} />
      <div className={cn('grid grid-cols-1 gap-6', me && 'lg:grid-cols-[1fr_300px]')}>
        <Card className="min-w-0">
          <div className="flex flex-wrap gap-2 border-b border-border p-4">
            <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-10 w-48">
              <option value="">{t('billing.all_statuses')}</option>
              {LEAVE_STATUSES.map((s) => <option key={s} value={s}>{t(`hr.leave_status.${s}`)}</option>)}
            </Select>
          </div>
          {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
            : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
            : q.data.rows.length === 0 ? <EmptyState icon={Plane} title={t('hr.no_leave')} description={t('hr.no_leave_body')} />
            : (
              <>
                <Table className={cn(q.isFetching && 'opacity-70')}>
                  <thead><tr>{approver && <Th>{t('hr.employee')}</Th>}<Th>{t('hr.leave_type')}</Th><Th>{t('hr.dates')}</Th><Th className="text-right">{t('hr.days_n')}</Th><Th>{t('crm.f.status')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
                  <tbody>
                    {q.data.rows.map((r) => {
                      const own = r.employee?.user_id === user?.id;
                      const canDecide = writable && approver && r.status === 'pending' && (!own || access.role === 'admin');
                      const canCancel = writable && ((own && (r.status === 'pending' || (r.status === 'approved' && r.from_date > today))) || (approver && (r.status === 'pending' || r.status === 'approved')));
                      return (
                        <tr key={r.id}>
                          {approver && <Td className="font-medium text-text">{r.employee?.full_name ?? '—'}</Td>}
                          <Td>{r.leave_type?.name ?? '—'}{r.reason && <div className="line-clamp-1 max-w-56 text-xs text-muted">{r.reason}</div>}{r.decision_note && <div className="line-clamp-1 max-w-56 text-xs text-muted">↳ {r.decision_note}</div>}</Td>
                          <Td className="whitespace-nowrap">{range(r)}{r.half_day && <span className="ml-1 text-xs text-muted">({t('hr.half_day')})</span>}</Td>
                          <Td className="text-right tabular-nums">{Number(r.days)}</Td>
                          <Td><LeaveStatusBadge status={r.status} /></Td>
                          <Td className="text-right whitespace-nowrap">
                            {canDecide && <>
                              <Button variant="ghost" size="icon" className="size-8 text-success" aria-label={t('hr.approve_for', { name: r.employee?.full_name ?? '' })} onClick={() => run(() => act.mutateAsync({ id: r.id, action: 'approved' }), t('hr.leave_approved'))}><Check className="size-4" aria-hidden /></Button>
                              <Button variant="ghost" size="icon" className="size-8 text-danger" aria-label={t('hr.reject_for', { name: r.employee?.full_name ?? '' })} onClick={() => { setNote(''); setReject(r); }}><X className="size-4" aria-hidden /></Button>
                            </>}
                            {canCancel && !canDecide && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.cancel_leave')} onClick={() => run(() => act.mutateAsync({ id: r.id, action: 'cancel' }), t('hr.leave_cancelled'))}><Ban className="size-4" aria-hidden /></Button>}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
                <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
              </>
            )}
        </Card>
        {me && <div className="grid content-start gap-6"><Balances employeeId={me} title={t('hr.my_balance')} /></div>}
      </div>
      {apply && <ApplyDialog me={me} approver={approver} onClose={() => setApply(false)} />}
      <Dialog open={!!reject} onClose={() => setReject(null)} size="sm" title={t('hr.reject_title')} description={reject?.employee?.full_name}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void run(() => act.mutateAsync({ id: reject!.id, action: 'rejected', note: note.trim() }), t('hr.leave_rejected')).then(() => setReject(null)); }}>
          <Field label={t('hr.reject_reason')} optional={t('common.optional')}><Textarea rows={2} autoFocus value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setReject(null)}>{t('common.cancel')}</Button><Button type="submit" variant="danger" loading={act.isPending}>{t('billing.reject')}</Button></div>
        </form>
      </Dialog>
    </>
  );
}

function ApplyDialog({ me, approver, onClose }: { me: string | undefined; approver: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fe = useFieldError();
  const types = useLeaveTypes();
  const emps = useEmployeeOptions();
  const apply = useApplyLeave();
  const [err, setErr] = useState<string | null>(null);
  const { org } = useOrg();
  const [next] = useState(() => tomorrow(org.timezone));
  const { register, handleSubmit, control, setValue, getValues, formState } = useZodForm(leaveRequestSchema, {
    defaultValues: { employeeId: me ?? '', leaveTypeId: '', fromDate: next, toDate: next, halfDay: false, reason: '' },
  });
  const from = useWatch({ control, name: 'fromDate' });
  const half = useWatch({ control, name: 'halfDay' });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const r = await apply.mutateAsync(v);
      toast.success(t('hr.leave_applied', { count: Number(r.days) }));
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });
  return (
    <Dialog open onClose={onClose} title={t('hr.apply_leave')} description={t('hr.apply_hint')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {approver && (
          <Field label={t('hr.employee')} error={fe(formState.errors.employeeId)}>
            <Select {...register('employeeId')}><option value="">{t('hr.choose_employee')}</option>{(emps.data ?? []).map((e) => <option key={e.id} value={e.id}>{e.full_name}{e.id === me ? ` (${t('hr.me')})` : ''}</option>)}</Select>
          </Field>
        )}
        <Field label={t('hr.leave_type')} error={fe(formState.errors.leaveTypeId)}>
          <Select {...register('leaveTypeId')}><option value="">{t('hr.choose_type')}</option>{(types.data ?? []).filter((x) => x.is_active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.from')} error={fe(formState.errors.fromDate)}><Input type="date" {...register('fromDate', { onChange: (e) => { if (half || e.target.value > getValues('toDate')) setValue('toDate', e.target.value); } })} /></Field>
          <Field label={t('hr.to')} error={fe(formState.errors.toDate)}><Input type="date" min={from} readOnly={half} {...register('toDate')} /></Field>
        </div>
        <Checkbox label={t('hr.half_day_only')} {...register('halfDay', { onChange: (e) => { if (e.target.checked) setValue('toDate', from); } })} />
        <Field label={t('hr.reason')} optional={t('common.optional')}><Textarea rows={2} {...register('reason')} /></Field>
        <p className="text-xs text-muted">{t('hr.days_counted')}</p>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{t('hr.send_request')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
