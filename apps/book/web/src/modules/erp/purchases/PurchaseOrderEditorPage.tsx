import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useFieldArray, useWatch } from 'react-hook-form';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { GST_RATES, purchaseOrderSchema, type PurchaseOrderInput } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { PurchaseOrderItemRow, PurchaseOrderRow, SupplierRow } from '@/lib/database.types';
import { Button, Card, CardHeader, Combobox, ErrorState, Field, Input, PageSkeleton, PermissionDenied, Select, Textarea, cn, useToast } from '@/components/ui';
import { usePoAction, usePurchaseOrder, useSavePurchaseOrder, useSuppliers, useWarehouses } from '../api';
import { ProductPicker, dropIndex } from '../components/ProductPicker';
import { SupplierDialog } from '../suppliers/SuppliersPage';

const todayISO = () => new Date().toLocaleDateString('en-CA');
const round2 = (n: number) => Math.round(n * 100) / 100;

export function PurchaseOrderEditorPage() {
  const { id } = useParams();
  const { org, can, writable } = useOrg();
  const existing = usePurchaseOrder(id);
  const wh = useWarehouses();
  if (!writable || !can('erp.purchases.manage')) return <PermissionDenied />;
  if (wh.isPending || (id && existing.isPending)) return <PageSkeleton />;
  if (wh.isError) return <ErrorState error={wh.error} onRetry={() => wh.refetch()} />;
  if (id && existing.isError) return <ErrorState error={existing.error} onRetry={() => existing.refetch()} />;
  const base = `/${org.slug}/erp/purchases`;
  if (id && (!existing.data || existing.data.po.status !== 'draft')) return <Navigate to={`${base}/${id}`} replace />;
  return <Editor base={base} po={existing.data?.po} items={existing.data?.items} defaultWarehouse={wh.data.find((w) => w.is_default)?.id ?? wh.data[0]?.id ?? ''} />;
}

type Line = { product_id: string; product_label?: string; description: string; quantity: number; rate: number; tax_rate: number };

function Editor({ base, po, items, defaultWarehouse }: { base: string; po?: (PurchaseOrderRow & { supplier: SupplierRow | null }) | undefined; items?: PurchaseOrderItemRow[] | undefined; defaultWarehouse: string }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const [params] = useSearchParams();
  const wh = useWarehouses();
  const save = useSavePurchaseOrder();
  const act = usePoAction();
  const [err, setErr] = useState<string | null>(null);
  const [supplierQ, setSupplierQ] = useState('');
  const sup = useSuppliers({ q: supplierQ, all: true });
  const [supplierLabel, setSupplierLabel] = useState<string | undefined>(po?.supplier?.name);
  const [newSupplier, setNewSupplier] = useState(false);
  // Box ↔ piece: products bought in a bigger unit (stock still counts pieces)
  const [conv, setConv] = useState<Record<number, { unit: string; n: number; base: string }>>({});
  const [labels, setLabels] = useState<Record<number, string>>(() => Object.fromEntries((items ?? []).map((i, n) => [n, i.description])));

  const { register, handleSubmit, control, setValue, formState } = useZodForm(purchaseOrderSchema, {
    defaultValues: {
      supplierId: po?.supplier_id ?? params.get('supplier') ?? '', warehouseId: po?.warehouse_id ?? defaultWarehouse,
      orderDate: po?.order_date ?? todayISO(), expectedDate: po?.expected_date ?? '', notes: po?.notes ?? '',
      items: (items?.length ? items.map((i) => ({ product_id: i.product_id, description: i.description, quantity: Number(i.quantity), rate: Number(i.rate), tax_rate: Number(i.tax_rate) }))
        : [{ product_id: '', description: '', quantity: 1, rate: 0, tax_rate: 18 }]) as Line[],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const watched = useWatch({ control, name: 'items' });
  const supplierId = useWatch({ control, name: 'supplierId' });
  const totals = useMemo(() => {
    let sub = 0; let tax = 0;
    for (const l of watched ?? []) { const a = round2((Number(l?.quantity) || 0) * (Number(l?.rate) || 0)); sub += a; tax += round2(a * (Number(l?.tax_rate) || 0) / 100); }
    return { sub: round2(sub), tax: round2(tax), total: round2(sub + tax) };
  }, [watched]);

  const submit = (andOrder: boolean) => handleSubmit(async (v: PurchaseOrderInput) => {
    setErr(null);
    try {
      const id = await save.mutateAsync({
        id: po?.id,
        header: { supplier_id: v.supplierId, warehouse_id: v.warehouseId, order_date: v.orderDate, expected_date: v.expectedDate ?? '', notes: v.notes ?? null },
        items: v.items,
      });
      if (andOrder) { const number = await act.mutateAsync({ id, action: 'order' }); toast.success(t('erp.po_ordered', { number })); }
      else toast.success(t('billing.draft_saved'));
      nav(`${base}/${id}`, { replace: true });
    } catch (e) { setErr(errorMessage(e, t)); }
  }, (errors) => { if (errors.items) setErr(t('erp.check_lines')); });

  const busy = formState.isSubmitting || save.isPending || act.isPending;
  return (
    <form noValidate onSubmit={(e) => e.preventDefault()}>
      <Link to={base} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('erp.purchase_orders')}</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl sm:text-[28px]">{po ? t('erp.edit_po') : t('erp.new_po')}</h1><p className="mt-1 text-sm text-muted">{t('erp.po_number_on_order')}</p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={submit(false)} loading={busy && !act.isPending}>{t('billing.save_draft')}</Button>
          <Button variant="accent" onClick={submit(true)} loading={act.isPending}>{t('erp.save_and_order')}</Button>
        </div>
      </div>
      {err && <p role="alert" className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid min-w-0 content-start gap-6">
          <Card className="grid gap-4 p-5">
            <Field label={t('erp.supplier')} error={fe(formState.errors.supplierId)} hint={<button type="button" className="font-semibold text-brand hover:underline" onClick={() => setNewSupplier(true)}>{t('erp.new_supplier')}</button>}>
              <Combobox value={supplierId || undefined} selectedLabel={supplierLabel} onSearch={setSupplierQ} loading={sup.isFetching} placeholder={t('erp.search_suppliers')}
                options={(sup.data?.rows ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.phone }))} aria-invalid={!!formState.errors.supplierId}
                onChange={(v, o) => { setValue('supplierId', v ?? '', { shouldValidate: true }); setSupplierLabel(o?.label); }} />
            </Field>
          </Card>
          <Card>
            <CardHeader title={t('billing.items')} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead><tr className="text-left text-xs text-muted">
                  <th className="min-w-64 px-3 py-2 font-medium">{t('erp.product')}</th><th className="w-24 px-2 py-2 font-medium">{t('billing.qty')}</th>
                  <th className="w-32 px-2 py-2 font-medium">{t('erp.cost_rate')}</th><th className="w-24 px-2 py-2 font-medium">{t('billing.gst')}</th>
                  <th className="w-28 px-2 py-2 text-right font-medium">{t('billing.amount')}</th><th className="w-10" />
                </tr></thead>
                <tbody>
                  {fields.map((f, i) => {
                    const le = formState.errors.items?.[i];
                    const amount = round2((Number(watched?.[i]?.quantity) || 0) * (Number(watched?.[i]?.rate) || 0));
                    return (
                      <tr key={f.id} className="border-t border-border align-top">
                        <td className="grid gap-1.5 px-3 py-2">
                          <ProductPicker value={watched?.[i]?.product_id || undefined} label={labels[i]} invalid={!!le?.product_id}
                            onChange={(p) => {
                              setValue(`items.${i}.product_id`, p?.id ?? '', { shouldValidate: true });
                              setLabels((l) => ({ ...l, [i]: p?.name ?? '' }));
                              if (p) { setValue(`items.${i}.description`, p.name); setValue(`items.${i}.rate`, Number(p.purchase_price)); setValue(`items.${i}.tax_rate`, Number(p.tax_rate)); }
                              setConv((c) => { const n = { ...c }; if (p?.purchase_unit && p.units_per_purchase) n[i] = { unit: p.purchase_unit, n: Number(p.units_per_purchase), base: p.unit }; else delete n[i]; return n; });
                            }} />
                          <Input aria-label={t('billing.item_n', { n: i + 1 })} className={cn('h-8 px-2 text-xs', le?.description && 'border-danger')} placeholder={t('erp.line_note')} {...register(`items.${i}.description`)} />
                        </td>
                        <td className="px-2 py-2">
                          <Input aria-label={t('billing.qty')} aria-invalid={!!le?.quantity} type="number" step="any" min={0} className="h-9 px-2" {...register(`items.${i}.quantity`)} />
                          {conv[i] && (
                            <label className="mt-1 flex items-center gap-1 text-xs text-muted">
                              <Input aria-label={t('erp.conv.in_units', { unit: conv[i]!.unit })} type="number" step="any" min={0} className="h-7 w-14 px-1.5 text-xs"
                                onChange={(e) => { const b = Number(e.target.value); if (b > 0) setValue(`items.${i}.quantity`, Math.round(b * conv[i]!.n * 1000) / 1000, { shouldValidate: true }); }} />
                              <span>{conv[i]!.unit} × {conv[i]!.n} {conv[i]!.base}</span>
                            </label>
                          )}
                        </td>
                        <td className="px-2 py-2"><Input aria-label={t('erp.cost_rate')} aria-invalid={!!le?.rate} type="number" step="0.01" min={0} className="h-9 px-2" {...register(`items.${i}.rate`)} /></td>
                        <td className="px-2 py-2"><Select aria-label={t('billing.gst')} className="h-9 px-2 text-sm" {...register(`items.${i}.tax_rate`)}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</Select></td>
                        <td className="px-2 py-3.5 text-right tabular-nums text-text">{formatINR(amount)}</td>
                        <td className="px-1 py-2"><Button variant="ghost" size="icon" className="size-9" disabled={fields.length === 1} onClick={() => { remove(i); setLabels(dropIndex(i)); }} aria-label={t('billing.remove_line', { n: i + 1 })}><Trash2 className="size-4" aria-hidden /></Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border p-3">
              <Button variant="ghost" size="sm" onClick={() => append({ product_id: '', description: '', quantity: 1, rate: 0, tax_rate: 18 })}><Plus className="size-4" aria-hidden />{t('billing.add_line')}</Button>
            </div>
          </Card>
          <Card className="p-5"><Field label={t('crm.f.notes')} optional={t('common.optional')} error={fe(formState.errors.notes)}><Textarea rows={2} {...register('notes')} /></Field></Card>
        </div>
        <div className="grid content-start gap-6 lg:sticky lg:top-20">
          <Card className="grid gap-4 p-5">
            <Field label={t('erp.receive_into')} error={fe(formState.errors.warehouseId)}>
              <Select {...register('warehouseId')}>{(wh.data ?? []).filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
            </Field>
            <Field label={t('erp.order_date')} error={fe(formState.errors.orderDate)}><Input type="date" {...register('orderDate')} /></Field>
            <Field label={t('erp.expected')} optional={t('common.optional')} error={fe(formState.errors.expectedDate)}><Input type="date" {...register('expectedDate')} /></Field>
          </Card>
          <Card className="grid gap-2 p-5 text-sm">
            <div className="flex justify-between"><span className="text-muted">{t('billing.subtotal')}</span><span className="tabular-nums">{formatINR(totals.sub)}</span></div>
            <div className="flex justify-between"><span className="text-muted">{t('erp.gst_input')}</span><span className="tabular-nums">{formatINR(totals.tax)}</span></div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold text-text"><span>{t('billing.total')}</span><span className="tabular-nums">{formatINR(totals.total)}</span></div>
          </Card>
        </div>
      </div>
      {newSupplier && <SupplierDialog supplier={null} onClose={() => setNewSupplier(false)} onSaved={(s) => { setValue('supplierId', s.id, { shouldValidate: true }); setSupplierLabel(s.name); }} />}
    </form>
  );
}
