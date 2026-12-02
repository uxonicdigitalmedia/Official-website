import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, Download, Mail, MessageCircle, Minus, Receipt } from 'lucide-react';
import { useOrg } from '@/lib/org';
import type { PlanRow } from '@/lib/database.types';
import { daysUntil, formatDate, formatNumber, formatPaise } from '@/lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorState, Skeleton, Table, Td, Th, cn, useToast, type Tone } from '@/components/ui';
import { usePlans, useSubscriptionPayments } from './api';
import { PaymentCancelled, payForPlan, useOnlinePayments } from './onlinePay';
import { downloadSubscriptionInvoice } from '@/lib/accountEmail';

type Cycle = 'monthly' | 'yearly';

const STATUS_TONE: Record<string, Tone> = {
  trialing: 'brand', active: 'success', past_due: 'warning', halted: 'danger', cancelled: 'warning', expired: 'danger',
};
const SHOWN_FEATURES = ['quotations', 'invoices', 'expenses', 'team_assignment', 'advanced_reports', 'multi_pipeline', 'advanced_permissions', 'export'];

export function SubscriptionSettings() {
  const { t } = useTranslation();
  const { org, access, can, hasModule, refresh } = useOrg();
  const plans = usePlans();
  const toast = useToast();
  const qc = useQueryClient();
  const canBilling = can('org.billing.manage');
  const online = useOnlinePayments(canBilling).data === true;
  const [cycle, setCycle] = useState<Cycle>(access.subscription.cycle);
  const [paying, setPaying] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const download = async (id: string, no: string) => {
    setDownloading(id);
    try { await downloadSubscriptionInvoice(id, no); } catch { toast.error(t('subscription.invoice_failed')); } finally { setDownloading(null); }
  };
  const pay = async (p: PlanRow) => {
    setPaying(p.code);
    try {
      const r = await payForPlan(org.id, p.code, cycle);
      toast.success(t('subscription.paid', { plan: p.name, date: r.current_period_end ? formatDate(r.current_period_end, org.timezone) : '' }));
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['subscription-payments', org.id] })]);
    } catch (e) {
      if (!(e instanceof PaymentCancelled)) toast.error(t('subscription.pay_failed'));
    } finally { setPaying(null); }
  };
  const payButton = (p: PlanRow) => online && (
    <Button className="mt-4 w-full" variant={p.code === access.subscription.plan_code ? 'primary' : 'secondary'} size="sm" loading={paying === p.code} disabled={!!paying && paying !== p.code} onClick={() => pay(p)}>
      <CreditCard className="size-4" aria-hidden />
      {t(cycle === 'yearly' ? 'subscription.pay_year' : 'subscription.pay_month', { price: formatPaise(cycle === 'yearly' ? p.price_yearly_paise : p.price_monthly_paise) })}
    </Button>
  );
  const payments = useSubscriptionPayments(org.id, canBilling);
  const sub = access.subscription;
  const seatPct = Math.min(100, Math.round((access.usage.seats / access.limits.max_users) * 100));
  const suite = plans.data?.filter((p) => p.kind === 'suite') ?? [];
  const apps = plans.data?.filter((p) => p.kind === 'app') ?? [];
  const payMail = `mailto:info@uxonicdigital.com?subject=${encodeURIComponent(`UXONIC Books payment — ${org.name}`)}`;

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader
          title={t('subscription.current', { plan: sub.plan_name })}
          description={
            sub.status === 'trialing'
              ? t('subscription.trial_left', { count: daysUntil(sub.trial_ends_at), date: formatDate(sub.trial_ends_at, org.timezone) })
              : sub.current_period_end
                ? t('subscription.renews', { date: formatDate(sub.current_period_end, org.timezone) })
                : undefined
          }
          actions={<Badge tone={STATUS_TONE[sub.status] ?? 'neutral'} dot>{t(`subscription.status_${sub.status}`)}</Badge>}
        />
        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-[13px] text-muted">{t('subscription.users')}</div>
            <div className="mt-1 font-display text-xl font-semibold text-text">{access.usage.seats} / {access.limits.max_users}</div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={seatPct} aria-valuemin={0} aria-valuemax={100} aria-label={t('subscription.users')}>
              <div className={cn('h-full rounded-full', seatPct >= 100 ? 'bg-danger' : 'bg-brand')} style={{ width: `${seatPct}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-muted">{t('subscription.users_hint')}</p>
          </div>
          {(hasModule('crm') || hasModule('billing')) && <div>
            <div className="text-[13px] text-muted">{t('subscription.contacts')}</div>
            <div className="mt-1 font-display text-xl font-semibold text-text">{formatNumber(access.limits.max_contacts)}</div>
            <p className="mt-1.5 text-xs text-muted">{hasModule('crm') ? t('subscription.contacts_hint') : t('subscription.contacts_hint_billing')}</p>
          </div>}
          {hasModule('billing') && <div>
            <div className="text-[13px] text-muted">{t('subscription.invoices')}</div>
            <div className="mt-1 font-display text-xl font-semibold text-text">
              {access.limits.max_invoices_per_month === null ? t('subscription.unlimited') : formatNumber(access.limits.max_invoices_per_month)}
            </div>
            <p className="mt-1.5 text-xs text-muted">{t('subscription.per_month')}</p>
          </div>}
          {hasModule('hr') && (
            <div>
              <div className="text-[13px] text-muted">{t('subscription.staff')}</div>
              <div className="mt-1 font-display text-xl font-semibold text-text">
                {access.limits.max_employees === null ? t('subscription.unlimited') : formatNumber(access.limits.max_employees)}
              </div>
              <p className="mt-1.5 text-xs text-muted">{t('subscription.staff_hint')}</p>
            </div>
          )}
        </div>
      </Card>

      {canBilling && !online && (
        <Card className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
          <div>
            <h2 className="text-base">{t('subscription.how_to_pay')}</h2>
            <p className="mt-1 text-sm text-muted">{t('subscription.how_to_pay_body', { org: org.name })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/919843021717?text=${encodeURIComponent(`Hi UXONIC, I want to pay for UXONIC Books — workspace: ${org.name}`)}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover"><MessageCircle className="size-4" aria-hidden />WhatsApp</a>
            <a href={payMail} className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-text hover:border-border-strong"><Mail className="size-4" aria-hidden />info@uxonicdigital.com</a>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title={t('subscription.books_title')} description={online ? t('subscription.books_body_pay') : t('subscription.books_body')}
          actions={online && (
            <div role="group" aria-label={t('subscription.billing_cycle')} className="inline-flex rounded-full border border-border p-0.5 text-sm">
              {(['monthly', 'yearly'] as const).map((c) => (
                <button key={c} type="button" aria-pressed={cycle === c} onClick={() => setCycle(c)}
                  className={cn('rounded-full px-3 py-1.5 font-medium', cycle === c ? 'bg-primary text-on-primary' : 'text-muted hover:text-text')}>
                  {t(`subscription.cycle_${c}`)}
                </button>
              ))}
            </div>
          )} />
        <div className="grid gap-4 p-5 md:grid-cols-3">
          {plans.isPending && [0, 1, 2].map((i) => <Skeleton key={i} className="h-72" />)}
          {plans.isError && <div className="md:col-span-3"><ErrorState error={plans.error} onRetry={() => plans.refetch()} /></div>}
          {suite.map((p) => <PlanCard key={p.code} plan={p} current={p.code === sub.plan_code} action={payButton(p)} />)}
        </div>
        {apps.length > 0 && (
          <>
            <div className="border-t border-border px-5 pt-5">
              <h3 className="text-base">{t('subscription.apps_title')}</h3>
              <p className="mt-1 text-sm text-muted">{t('subscription.apps_body')}</p>
            </div>
            <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
              {apps.map((p) => {
                const current = p.code === sub.plan_code;
                return (
                  <div key={p.code} className={cn('rounded-lg border p-4', current ? 'border-brand bg-brand-soft/40' : 'border-border')}>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-text">{p.name}</h4>
                      {current && <Badge tone="brand">{t('subscription.your_plan')}</Badge>}
                    </div>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="font-display text-2xl font-semibold text-text">{formatPaise(p.price_monthly_paise)}</span>
                      <span className="text-xs text-muted">{t('subscription.per_month_short')}</span>
                    </div>
                    <p className="mt-1 text-xs text-muted">{p.tagline ?? p.modules.map((m) => t(`modules.${m}.name`)).join(' + ')}</p>
                    <p className="mt-2 text-xs text-text">{t('subscription.plan_users', { count: p.max_users })}</p>
                    {payButton(p)}
                  </div>
                );
              })}
            </div>
          </>
        )}
        <p className="border-t border-border px-5 py-3 text-xs text-muted">{t('subscription.gst_note')}</p>
      </Card>

      {canBilling && (
        <Card>
          <CardHeader title={t('subscription.history_title')} />
          {payments.isPending ? <div className="p-5"><Skeleton className="h-20" /></div>
            : payments.isError ? <ErrorState error={payments.error} onRetry={() => payments.refetch()} />
            : payments.data.length === 0 ? <EmptyState icon={Receipt} title={t('subscription.history_empty')} description={t('subscription.history_empty_body')} />
            : (
              <Table>
                <thead><tr><Th>{t('subscription.col_date')}</Th><Th>{t('subscription.col_plan')}</Th><Th className="text-right">{t('subscription.col_amount')}</Th><Th>{t('subscription.col_status')}</Th><Th>{t('subscription.col_reference')}</Th><Th className="text-right">{t('subscription.col_invoice')}</Th></tr></thead>
                <tbody>
                  {payments.data.map((p) => (
                    <tr key={p.id}>
                      <Td>{formatDate(p.paid_at ?? p.created_at, org.timezone)}</Td>
                      <Td>{plans.data?.find((x) => x.code === p.plan_code)?.name ?? p.plan_code ?? '—'}</Td>
                      <Td className="text-right tabular-nums">{formatPaise(p.amount_paise)}</Td>
                      <Td><Badge tone={p.status === 'captured' ? 'success' : p.status === 'failed' ? 'danger' : 'neutral'}>{t(`subscription.payment_${p.status}`)}</Badge></Td>
                      <Td className="text-xs"><span className="text-muted">{t(`subscription.method_${p.method}`)}</span>{(p.rzp_payment_id ?? p.reference) && <span className="ml-1.5 font-mono">{p.rzp_payment_id ?? p.reference}</span>}</Td>
                      <Td className="text-right">
                        {p.invoice_no && p.status !== 'failed' && (
                          <Button size="sm" variant="ghost" loading={downloading === p.id} onClick={() => download(p.id, p.invoice_no!)} aria-label={t('subscription.download_invoice', { no: p.invoice_no })}>
                            <Download className="size-4" aria-hidden /><span className="font-mono text-xs">{p.invoice_no}</span>
                          </Button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
        </Card>
      )}
    </div>
  );
}

function PlanCard({ plan: p, current, action }: { plan: PlanRow; current: boolean; action?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={cn('flex flex-col rounded-lg border p-5', current ? 'border-brand bg-brand-soft/40' : 'border-border')}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg">{p.name}</h3>
        {current && <Badge tone="brand">{t('subscription.your_plan')}</Badge>}
      </div>
      {p.tagline && <p className="mt-1 text-xs text-muted">{p.tagline}</p>}
      <div className="mt-3 flex items-baseline gap-1">
        <span className="font-display text-3xl font-semibold text-text">{formatPaise(p.price_monthly_paise)}</span>
        <span className="text-sm text-muted">{t('subscription.per_month_short')}</span>
      </div>
      <p className="text-xs text-muted">{t('subscription.yearly_price', { price: formatPaise(p.price_yearly_paise) })}</p>
      <ul className="mt-4 grid gap-2 text-sm">
        <li className="text-text">{p.modules.map((m) => t(`modules.${m}.short`)).join(' · ')}</li>
        <li className="text-text">{t('subscription.plan_users', { count: p.max_users })}</li>
        <li className="text-text">{t('subscription.plan_contacts', { count: p.max_contacts, formatted: formatNumber(p.max_contacts) })}</li>
        {p.modules.includes('hr') && <li className="text-text">{p.max_employees === null ? t('subscription.plan_staff_unlimited') : t('subscription.plan_staff', { count: p.max_employees })}</li>}
        {SHOWN_FEATURES.map((f) => (
          <li key={f} className={cn('flex items-center gap-2', p.features[f] ? 'text-text' : 'text-muted')}>
            {p.features[f] ? <Check className="size-3.5 text-accent-ink" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
            {t(`features.${f}`)}
          </li>
        ))}
      </ul>
      {action && <div className="mt-auto">{action}</div>}
    </div>
  );
}
