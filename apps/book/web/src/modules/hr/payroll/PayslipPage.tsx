import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, FileText, Printer } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatDate, formatINR } from '@/lib/format';
import { Badge, Button, Card, EmptyState, ErrorState, PageSkeleton } from '@/components/ui';
import { useDepartments, usePayslip } from '../api';

const money = (n: number | string) => formatINR(Number(n), 2);

/** One payslip, laid out for printing or "Save as PDF". */
export function PayslipPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { org, can } = useOrg();
  const q = usePayslip(id);
  const depts = useDepartments();
  const back = can('hr.employees.manage') ? `/${org.slug}/hr/payroll` : `/${org.slug}/hr/today`;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const s = q.data;
  if (!s) return <EmptyState icon={FileText} title={t('hr.payslip')} />;
  const [y, m] = s.month.split('-').map(Number) as [number, number];
  const monthLabel = new Intl.DateTimeFormat(i18n.language === 'ta' ? 'ta-IN' : 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
  const base = Number(s.earned) + Number(s.absent_amount);
  const gross = Number(s.earned) + Number(s.allowances) + Number(s.bonus);
  const dept = depts.data?.find((d) => d.id === s.employee?.department_id)?.name;
  const address = [org.address.line1, org.address.line2, org.address.city, org.address.pincode].filter(Boolean).join(', ');

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link to={`${back}${can('hr.employees.manage') ? `?month=${s.month.slice(0, 7)}` : ''}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('hr.payroll')}</Link>
        <Button onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('hr.print')}</Button>
      </div>
      <Card className="mx-auto max-w-3xl p-6 sm:p-10 print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
          <div>
            <h1 className="text-xl">{org.name}</h1>
            {address && <p className="mt-1 text-sm text-muted">{address}</p>}
            {org.gstin && <p className="text-xs text-muted">GSTIN {org.gstin}</p>}
          </div>
          <div className="text-right">
            <p className="font-display text-lg font-semibold tracking-wide text-text uppercase">{t('hr.payslip')}</p>
            <p className="text-sm text-muted">{monthLabel}</p>
            <Badge tone={s.status === 'paid' ? 'success' : 'neutral'} className="mt-1">{t(`hr.status_${s.status}`)}</Badge>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 py-5 text-sm sm:grid-cols-3">
          <Info label={t('hr.employee')} value={s.employee?.full_name} />
          <Info label={t('hr.f.code')} value={s.employee?.employee_code} />
          <Info label={t('hr.f.designation')} value={[s.employee?.designation, dept].filter(Boolean).join(' · ')} />
          <Info label={t('hr.f.doj')} value={s.employee?.date_of_joining ? formatDate(s.employee.date_of_joining, org.timezone) : null} />
          <Info label={t('hr.col_days')} value={`${Number(s.paid_days)} / ${Number(s.working_days)}`} />
          <Info label={t('hr.paid_on')} value={s.paid_on ? `${formatDate(s.paid_on, org.timezone)}${s.payment_method ? ` · ${s.payment_method}` : ''}` : null} />
        </dl>
        <p className="mb-5 rounded-md bg-surface-2 px-3 py-2 text-xs text-muted">
          {t('hr.days_summary', { working: Number(s.working_days), present: Number(s.present_days), half: Number(s.half_days), leave: Number(s.leave_days), lost: Number(s.lost_days) })}
        </p>

        <div className="grid gap-6 sm:grid-cols-2">
          <section>
            <h2 className="mb-2 text-sm font-semibold text-text">{t('hr.earnings')}</h2>
            <Line label={t('hr.salary_for_days', { days: Number(s.working_days) })} value={money(base)} />
            {Number(s.absent_amount) > 0 && <Line label={s.absent_rate === null ? t('hr.absent_line_auto', { days: Number(s.lost_days) }) : t('hr.absent_line', { days: Number(s.lost_days), rate: money(s.absent_rate) })} value={`− ${money(s.absent_amount)}`} danger />}
            {Number(s.allowances) > 0 && <Line label={t('hr.allowances').replace(' (₹)', '')} value={money(s.allowances)} />}
            {Number(s.bonus) > 0 && <Line label={t('hr.bonus').replace(' (₹)', '')} value={money(s.bonus)} />}
            <Line label={t('hr.gross')} value={money(gross)} strong />
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold text-text">{t('hr.deductions_title')}</h2>
            <Line label={t('hr.other_deductions').replace(' (₹)', '')} value={money(s.deductions)} />
            <Line label={t('hr.total_deductions')} value={money(s.deductions)} strong />
          </section>
        </div>

        <div className="mt-6 flex items-center justify-between rounded-lg bg-surface-ink px-5 py-4 text-on-surface-ink">
          <span className="text-sm">{t('hr.net_pay')}</span>
          <b className="font-display text-2xl tabular-nums">{money(s.net_pay)}</b>
        </div>
        {s.note && <p className="mt-4 text-sm text-body">{s.note}</p>}
        <p className="mt-8 text-center text-xs text-muted">{t('hr.computer_generated')}</p>
      </Card>
    </>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return <div><dt className="text-xs text-muted">{label}</dt><dd className="font-medium text-text">{value || '—'}</dd></div>;
}

function Line({ label, value, strong, danger }: { label: string; value: string; strong?: boolean; danger?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 border-b border-border py-2 text-sm ${strong ? 'font-semibold text-text' : 'text-body'}`}>
      <span>{label}</span><span className={`whitespace-nowrap tabular-nums ${danger ? 'text-danger' : ''}`}>{value}</span>
    </div>
  );
}
