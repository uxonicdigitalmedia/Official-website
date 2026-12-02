import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Calculator, Check, Download, FileText, RotateCcw, SlidersHorizontal, TriangleAlert, Wallet } from 'lucide-react';
import Papa from 'papaparse';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { Badge, Button, Card, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, PermissionDenied, Select, Skeleton, Table, Td, Textarea, Th, cn, useToast } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { usePayroll, usePayrollActions, type PayslipWithEmployee } from '../api';
import { MonthNav } from '../components/MonthNav';
import { thisMonth } from '../time';

const money = (n: number | string) => formatINR(Number(n), 0);
const METHODS = ['bank', 'upi', 'cash', 'cheque'] as const;

export function PayrollPage() {
  const { t } = useTranslation();
  const { org, can, writable, hasFeature } = useOrg();
  const toast = useToast();
  const now = thisMonth(org.timezone);
  const [f, setF] = useUrlState({ month: now });
  const q = usePayroll(f.month);
  const act = usePayrollActions();
  const [adjust, setAdjust] = useState<PayslipWithEmployee | null>(null);
  const [pay, setPay] = useState<PayslipWithEmployee | null>(null);
  if (!can('hr.employees.manage')) return <PermissionDenied />;
  const rows = q.data ?? [];
  const sum = (k: keyof PayslipWithEmployee) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const unmarked = rows.reduce((a, r) => a + Number(r.unmarked_days), 0);
  const noSalary = rows.filter((r) => Number(r.monthly_salary) === 0).length;
  const base = `/${org.slug}/hr`;

  const generate = async () => {
    try { const n = await act.generate.mutateAsync(f.month); toast.success(t('hr.generated', { count: n })); }
    catch (e) { toast.error(errorMessage(e, t)); }
  };
  const exportCsv = () => {
    const csv = Papa.unparse(rows.map((r) => ({
      employee: r.employee?.full_name ?? '', code: r.employee?.employee_code ?? '', month: f.month,
      working_days: r.working_days, paid_days: r.paid_days, present: r.present_days, half_days: r.half_days, paid_leave: r.leave_days,
      absent_unpaid: r.lost_days, monthly_salary: r.monthly_salary, absent_rate: r.absent_rate ?? 'auto', absent_cut: r.absent_amount,
      earned: r.earned, allowances: r.allowances, bonus: r.bonus, deductions: r.deductions, net_pay: r.net_pay, status: r.status, paid_on: r.paid_on ?? '',
    })));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `payroll-${f.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <>
      <PageHeader title={t('hr.payroll')} description={t('hr.payroll_subtitle')}
        actions={<div className="flex flex-wrap items-center gap-2">
          <MonthNav month={f.month} onChange={(m) => setF({ month: m })} max={now} />
          {can('data.export') && hasFeature('export') && rows.length > 0 && <Button variant="secondary" onClick={exportCsv}><Download className="size-4" aria-hidden />{t('crm.export')}</Button>}
          {writable && <Button onClick={generate} loading={act.generate.isPending}>{rows.length ? <RotateCcw className="size-4" aria-hidden /> : <Calculator className="size-4" aria-hidden />}{rows.length ? t('hr.regenerate') : t('hr.generate')}</Button>}
        </div>} />

      {(unmarked > 0 || noSalary > 0) && rows.length > 0 && (
        <div role="status" className="mb-4 flex flex-wrap gap-x-6 gap-y-1 rounded-md bg-warning-soft px-4 py-2.5 text-sm text-warning">
          {unmarked > 0 && <span className="flex items-center gap-2"><TriangleAlert className="size-4" aria-hidden />{t('hr.unmarked_warning', { count: unmarked })} <Link className="font-semibold underline" to={`${base}/attendance?month=${f.month}`}>{t('hr.attendance')}</Link></span>}
          {noSalary > 0 && <span>{t('hr.no_salary_warning', { count: noSalary })}</span>}
        </div>
      )}

      <Card>
        {q.isPending ? <div className="p-5"><Skeleton className="h-40" /></div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : rows.length === 0 ? <EmptyState icon={Wallet} title={t('hr.no_payroll')} description={t('hr.no_payroll_body')}
              action={writable && <Button onClick={generate} loading={act.generate.isPending}><Calculator className="size-4" aria-hidden />{t('hr.generate')}</Button>} />
          : (
            <Table className={cn(q.isFetching && 'opacity-70')}>
              <thead><tr>
                <Th>{t('hr.employee')}</Th><Th className="text-right">{t('hr.col_days')}</Th><Th className="text-right">{t('hr.col_salary')}</Th>
                <Th className="text-right">{t('hr.col_cut')}</Th><Th className="hidden text-right lg:table-cell">{t('hr.col_extra')}</Th>
                <Th className="hidden text-right lg:table-cell">{t('hr.col_deduct')}</Th><Th className="text-right">{t('hr.col_net')}</Th>
                <Th>{t('crm.f.status')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <Td><Link className="font-medium text-text hover:text-brand hover:underline" to={`${base}/employees/${r.employee_id}`}>{r.employee?.full_name ?? '—'}</Link>
                      <div className="text-xs text-muted">{r.absent_rate === null ? t('hr.absent_auto') : t('hr.per_absent_day', { amount: money(r.absent_rate) })}</div></Td>
                    <Td className="text-right tabular-nums">{Number(r.paid_days)} / {Number(r.working_days)}{Number(r.lost_days) > 0 && <div className="text-xs text-danger">−{Number(r.lost_days)}</div>}</Td>
                    <Td className="text-right tabular-nums">{money(r.monthly_salary)}</Td>
                    <Td className="text-right tabular-nums text-danger">{Number(r.absent_amount) ? `−${money(r.absent_amount)}` : '—'}</Td>
                    <Td className="hidden text-right tabular-nums lg:table-cell">{Number(r.allowances) + Number(r.bonus) ? `+${money(Number(r.allowances) + Number(r.bonus))}` : '—'}</Td>
                    <Td className="hidden text-right tabular-nums lg:table-cell">{Number(r.deductions) ? `−${money(r.deductions)}` : '—'}</Td>
                    <Td className="text-right font-semibold text-text tabular-nums">{money(r.net_pay)}</Td>
                    <Td><Badge tone={r.status === 'paid' ? 'success' : 'neutral'}>{t(`hr.status_${r.status}`)}</Badge></Td>
                    <Td className="text-right whitespace-nowrap">
                      <Link to={`${base}/payroll/${r.id}`} className="inline-grid size-8 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-text" aria-label={t('hr.payslip')} title={t('hr.payslip')}><FileText className="size-4" aria-hidden /></Link>
                      {writable && r.status === 'draft' && <>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.adjust')} title={t('hr.adjust')} onClick={() => setAdjust(r)}><SlidersHorizontal className="size-4" aria-hidden /></Button>
                        <Button variant="ghost" size="icon" className="size-8 text-success" aria-label={t('hr.mark_paid')} title={t('hr.mark_paid')} onClick={() => setPay(r)}><Check className="size-4" aria-hidden /></Button>
                      </>}
                      {writable && r.status === 'paid' && <Button variant="ghost" size="icon" className="size-8" aria-label={t('hr.mark_draft')} title={t('hr.mark_draft')}
                        onClick={async () => { try { await act.status.mutateAsync({ id: r.id, status: 'draft' }); } catch (e) { toast.error(errorMessage(e, t)); } }}><RotateCcw className="size-4" aria-hidden /></Button>}
                    </Td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="font-semibold text-text">
                <Td>{t('hr.total')}</Td><Td /><Td className="text-right tabular-nums">{money(sum('monthly_salary'))}</Td>
                <Td className="text-right tabular-nums text-danger">{sum('absent_amount') ? `−${money(sum('absent_amount'))}` : '—'}</Td>
                <Td className="hidden text-right tabular-nums lg:table-cell">{money(sum('allowances') + sum('bonus'))}</Td>
                <Td className="hidden text-right tabular-nums lg:table-cell">{money(sum('deductions'))}</Td>
                <Td className="text-right tabular-nums">{money(sum('net_pay'))}</Td><Td colSpan={2} />
              </tr></tfoot>
            </Table>
          )}
      </Card>

      {adjust && <AdjustDialog slip={adjust} onClose={() => setAdjust(null)} />}
      {pay && <PayDialog slip={pay} onClose={() => setPay(null)} />}
    </>
  );
}

function AdjustDialog({ slip, onClose }: { slip: PayslipWithEmployee; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { adjust } = usePayrollActions();
  const [v, setV] = useState({ allowances: String(Number(slip.allowances) || ''), bonus: String(Number(slip.bonus) || ''), deductions: String(Number(slip.deductions) || ''), note: slip.note ?? '' });
  const n = (s: string) => (s.trim() === '' ? 0 : Number(s));
  const valid = [v.allowances, v.bonus, v.deductions].every((s) => Number.isFinite(n(s)) && n(s) >= 0);
  const net = Math.max(0, Number(slip.earned) + n(v.allowances) + n(v.bonus) - n(v.deductions));
  return (
    <Dialog open onClose={onClose} size="sm" title={t('hr.adjust')} description={slip.employee?.full_name}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        try { await adjust.mutateAsync({ id: slip.id, allowances: n(v.allowances), bonus: n(v.bonus), deductions: n(v.deductions), note: v.note.trim() || null }); onClose(); }
        catch (err) { toast.error(errorMessage(err, t)); }
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.allowances')}><Input type="number" min={0} inputMode="decimal" value={v.allowances} onChange={(e) => setV({ ...v, allowances: e.target.value })} /></Field>
          <Field label={t('hr.bonus')}><Input type="number" min={0} inputMode="decimal" value={v.bonus} onChange={(e) => setV({ ...v, bonus: e.target.value })} /></Field>
        </div>
        <Field label={t('hr.other_deductions')} hint={t('hr.other_deductions_hint')}><Input type="number" min={0} inputMode="decimal" value={v.deductions} onChange={(e) => setV({ ...v, deductions: e.target.value })} /></Field>
        <Field label={t('hr.note')} optional={t('common.optional')}><Textarea rows={2} maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
        <p className="flex justify-between rounded-md bg-surface-2 px-3 py-2 text-sm"><span className="text-muted">{t('hr.net_pay')}</span><b className="tabular-nums text-text">{money(net)}</b></p>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={adjust.isPending} disabled={!valid}>{t('common.save')}</Button></div>
      </form>
    </Dialog>
  );
}

function PayDialog({ slip, onClose }: { slip: PayslipWithEmployee; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const { status } = usePayrollActions();
  const [paidOn] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: org.timezone }));
  const [v, setV] = useState({ paidOn, method: 'bank' as (typeof METHODS)[number] });
  return (
    <Dialog open onClose={onClose} size="sm" title={t('hr.mark_paid')} description={`${slip.employee?.full_name ?? ''} · ${money(slip.net_pay)}`}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        try { await status.mutateAsync({ id: slip.id, status: 'paid', paidOn: v.paidOn, method: t(`hr.methods.${v.method}`) }); onClose(); }
        catch (err) { toast.error(errorMessage(err, t)); }
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('hr.paid_on')}><Input type="date" value={v.paidOn} onChange={(e) => setV({ ...v, paidOn: e.target.value })} required /></Field>
          <Field label={t('hr.payment_method')}><Select value={v.method} onChange={(e) => setV({ ...v, method: e.target.value as (typeof METHODS)[number] })}>
            {METHODS.map((m) => <option key={m} value={m}>{t(`hr.methods.${m}`)}</option>)}</Select></Field>
        </div>
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button type="submit" loading={status.isPending}><Check className="size-4" aria-hidden />{t('hr.mark_paid')}</Button></div>
      </form>
    </Dialog>
  );
}
