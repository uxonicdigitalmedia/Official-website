import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Banknote, CreditCard, Minus, Plus, ShoppingBag, Smartphone, Trash2, Zap } from 'lucide-react';
import { computeLine, computeTotals } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { errorMessage, unwrap } from '@/lib/errors';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import type { Json, ProductRow } from '@/lib/database.types';
import { Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, PageHeader, cn, useToast } from '@/components/ui';
import { ScanBox } from '@/modules/erp/components/ScanBox';
import { useOrgBusiness } from '@/lib/business';

type Line = { key: string; product_id: string; description: string; hsn_sac: string; unit: string; quantity: number; rate: number; discount_pct: number; tax_rate: number };
type Method = 'cash' | 'upi' | 'card';
const METHODS: [Method, typeof Banknote][] = [['cash', Banknote], ['upi', Smartphone], ['card', CreditCard]];

/** Counter billing: scan or search items, take the money, print — one step. */
export function InstantBillPage() {
  const { t } = useTranslation();
  const { org, hasModule } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [lines, setLines] = useState<Line[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [method, setMethod] = useState<Method>('cash');
  const [tendered, setTendered] = useState('');
  const [busy, setBusy] = useState(false);

  const business = useOrgBusiness(org.id);
  const totals = useMemo(() => computeTotals(lines, false), [lines]);
  const change = method === 'cash' && tendered ? Math.max(0, Number(tendered) - totals.total) : 0;
  const short = method === 'cash' && tendered !== '' && Number(tendered) < totals.total;

  const add = (p: ProductRow) => setLines((ls) => {
    const i = ls.findIndex((l) => l.product_id === p.id);
    if (i >= 0) return ls.map((l, n) => (n === i ? { ...l, quantity: l.quantity + 1 } : l));
    return [...ls, { key: crypto.randomUUID(), product_id: p.id, description: p.name, hsn_sac: p.hsn_sac ?? '', unit: p.unit, quantity: 1, rate: Number(p.sale_price), discount_pct: 0, tax_rate: Number(p.tax_rate) }];
  });
  const set = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const submit = async () => {
    if (!lines.length) { toast.error(t('billing.pos.empty')); return; }
    if (lines.some((l) => !(l.quantity > 0))) { toast.error(t('billing.pos.bad_qty')); return; }
    if (short) { toast.error(t('billing.pos.short')); return; }
    setBusy(true);
    try {
      const r = unwrap(await supabase.rpc('instant_bill', { p_org: org.id, p_bill: {
        bill_to: { name: name.trim(), phone: phone.trim() || undefined }, method,
        tendered: method === 'cash' && tendered ? Number(tendered) : undefined,
        items: lines.map(({ key: _k, ...l }) => ({ ...l, hsn_sac: l.hsn_sac || undefined })),
      } as unknown as Json })) as { id: string; number: string; change: number };
      void qc.invalidateQueries({ queryKey: ['billing', org.id] });
      void qc.invalidateQueries({ queryKey: ['erp', org.id] });
      toast.success(t('billing.pos.done', { number: r.number }));
      nav(`/${org.slug}/billing/invoices/${r.id}/receipt?print=1&change=${Number(r.change) || 0}`);
    } catch (e) { toast.error(errorMessage(e, t)); setBusy(false); }
  };

  if (business.isSuccess && business.data?.features?.instant_bill !== true) {
    return <EmptyState icon={Zap} title={t('billing.pos.off_title')} description={t('billing.pos.off_body')}
      action={<LinkButton to={`/${org.slug}/settings/business`}>{t('settings.tab_business')}</LinkButton>} />;
  }
  return (
    <>
      <PageHeader title={t('billing.pos.title')} description={t('billing.pos.subtitle')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <div className="border-b border-border p-4">{hasModule('erp') ? <ScanBox onPick={add} /> : <p className="text-sm text-muted">{t('billing.pos.need_erp')}</p>}</div>
          {lines.length === 0 ? <EmptyState icon={ShoppingBag} title={t('billing.pos.start')} description={t('billing.pos.start_body')} /> : (
            <ul className="divide-y divide-border">
              {lines.map((l) => {
                const v = computeLine(l, false);
                return (
                  <li key={l.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto]">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-text">{l.description}</p>
                      <p className="text-xs text-muted">{formatINR(l.rate)} / {l.unit} · GST {l.tax_rate}%</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="secondary" className="size-8" onClick={() => set(l.key, { quantity: Math.max(0, Math.round((l.quantity - 1) * 1000) / 1000) })} aria-label={t('billing.pos.less', { name: l.description })}><Minus className="size-3.5" aria-hidden /></Button>
                      <Input type="number" step="any" min={0} inputMode="decimal" className="h-8 w-16 px-1.5 text-center text-sm" value={l.quantity} aria-label={t('billing.pos.qty_of', { name: l.description })}
                        onChange={(e) => set(l.key, { quantity: Number(e.target.value) })} />
                      <Button size="icon" variant="secondary" className="size-8" onClick={() => set(l.key, { quantity: l.quantity + 1 })} aria-label={t('billing.pos.more', { name: l.description })}><Plus className="size-3.5" aria-hidden /></Button>
                    </div>
                    <span className="text-right font-semibold tabular-nums text-text sm:w-24">{formatINR(v.amount)}</span>
                    <Button size="icon" variant="ghost" className="size-8 justify-self-end" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={t('billing.pos.remove', { name: l.description })}><Trash2 className="size-4" aria-hidden /></Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="grid content-start gap-4 lg:sticky lg:top-20">
          <Card>
            <CardHeader title={t('billing.customer')} />
            <div className="grid grid-cols-2 gap-3 p-4">
              <Field label={t('billing.customer_name')} optional={t('common.optional')}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('billing.pos.cash_customer')} /></Field>
              <Field label={t('fields.phone')} optional={t('common.optional')}><Input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            </div>
          </Card>
          <Card className="grid gap-4 p-4">
            <div className="grid gap-1 text-sm">
              <div className="flex justify-between text-muted"><span>{t('billing.pos.items', { count: lines.length })}</span><span className="tabular-nums">{formatINR(totals.taxable_total)}</span></div>
              <div className="flex justify-between text-muted"><span>GST</span><span className="tabular-nums">{formatINR(totals.cgst + totals.sgst + totals.igst)}</span></div>
              {totals.round_off !== 0 && <div className="flex justify-between text-muted"><span>{t('billing.round_off')}</span><span className="tabular-nums">{formatINR(totals.round_off)}</span></div>}
              <div className="mt-1 flex items-baseline justify-between border-t border-border pt-2"><span className="font-semibold text-text">{t('billing.total')}</span><span className="font-display text-3xl font-semibold tabular-nums text-text">{formatINR(totals.total, 0)}</span></div>
            </div>
            <div role="radiogroup" aria-label={t('billing.pos.paid_by')} className="grid grid-cols-3 gap-2">
              {METHODS.map(([m, Icon]) => (
                <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
                  className={cn('flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-sm font-medium', method === m ? 'border-primary bg-primary text-on-primary' : 'border-border text-text hover:border-border-strong')}>
                  <Icon className="size-5" aria-hidden />{t(`billing.pos.m_${m}`)}
                </button>
              ))}
            </div>
            {method === 'cash' && (
              <Field label={t('billing.pos.received')} optional={t('common.optional')} error={short ? t('billing.pos.short') : undefined}>
                <Input type="number" min={0} step="1" inputMode="numeric" value={tendered} onChange={(e) => setTendered(e.target.value)} placeholder={String(totals.total)} />
              </Field>
            )}
            {change > 0 && <p className="flex justify-between rounded-md bg-success-soft px-3 py-2 text-sm font-semibold text-success"><span>{t('billing.pos.change')}</span><span className="tabular-nums">{formatINR(change)}</span></p>}
            <Button variant="accent" className="h-12 w-full text-base" onClick={submit} loading={busy} disabled={!lines.length}>
              <Zap className="size-5" aria-hidden />{t('billing.pos.bill_print', { amount: formatINR(totals.total, 0) })}
            </Button>
          </Card>
        </div>
      </div>
    </>
  );
}
