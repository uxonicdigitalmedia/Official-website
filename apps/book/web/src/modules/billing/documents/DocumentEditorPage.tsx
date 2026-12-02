import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useFieldArray, useWatch } from 'react-hook-form';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { GST_RATES, UNITS, computeLine, computeTotals, documentSchema, isInterState, type DocumentInput } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Card, CardHeader, ErrorState, Field, Input, PageSkeleton, Select, Textarea, cn, useToast } from '@/components/ui';
import { StateSelect } from '@/modules/core/onboarding/StateSelect';
import { useOrgSettings } from '@/modules/core/settings/api';
import { CompanyPicker, ContactPicker } from '@/modules/crm/components/Pickers';
import type { DocItemRow, ProductRow } from '@/lib/database.types';
import { useCustomerDetails, useDocument, useIssueDocument, useSaveDocument, type DocKind } from '../api';
import { TotalsPanel } from '../components/TotalsPanel';
import { ProductPicker, dropIndex } from '@/modules/erp/components/ProductPicker';
import { useWarehouses } from '@/modules/erp/api';
import { ScanBox } from '@/modules/erp/components/ScanBox';
import { useOrgBusiness } from '@/lib/business';

const plusDays = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const todayISO = () => new Date().toLocaleDateString('en-CA'); // yyyy-mm-dd in local time

export function DocumentEditorPage({ kind }: { kind: DocKind }) {
  const { id } = useParams();
  const { org } = useOrg();
  const settings = useOrgSettings(org.id);
  const existing = useDocument(kind, id);
  if (settings.isPending || (id && existing.isPending)) return <PageSkeleton />;
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;
  if (id && existing.isError) return <ErrorState error={existing.error} onRetry={() => existing.refetch()} />;
  const base = `/${org.slug}/billing/${kind === 'invoice' ? 'invoices' : 'quotations'}`;
  if (id && (!existing.data || existing.data.doc.status !== 'draft')) return <Navigate to={id ? `${base}/${id}` : base} replace />;
  return <Editor kind={kind} base={base} settings={settings.data} doc={existing.data?.doc} items={existing.data?.items} />;
}

type EditorProps = {
  kind: DocKind; base: string;
  settings: { default_terms_days: number; default_tax_rate: number; invoice_notes: string | null; invoice_terms: string | null; quote_valid_days: number };
  doc?: NonNullable<ReturnType<typeof useDocument>['data']>['doc'] | undefined;
  items?: DocItemRow[] | undefined;
};

function Editor({ kind, base, settings, doc, items }: EditorProps) {
  const { t } = useTranslation();
  const { org, hasModule } = useOrg();
  const erp = hasModule('erp');
  const serialFeature = useOrgBusiness(org.id).data?.features?.serial_numbers === true;
  const [serials, setSerials] = useState<Record<number, string>>({});
  const godowns = useWarehouses();
  const [productLabels, setProductLabels] = useState<Record<number, string>>(() => Object.fromEntries((items ?? []).filter((i) => i.product_id).map((i, n) => [n, i.description])));
  const nav = useNavigate();
  const toast = useToast();
  const fe = useFieldError();
  const [params] = useSearchParams();
  const save = useSaveDocument(kind);
  const issue = useIssueDocument(kind);
  const details = useCustomerDetails();
  const [err, setErr] = useState<string | null>(null);
  const [labels, setLabels] = useState<{ contact?: string | undefined; company?: string | undefined }>({});
  const issue_date = doc?.issue_date ?? todayISO();
  const defaultEnd = kind === 'invoice' ? plusDays(issue_date, settings.default_terms_days) : plusDays(issue_date, settings.quote_valid_days);

  const { register, handleSubmit, control, setValue, getValues, formState } = useZodForm(documentSchema, {
    defaultValues: {
      contactId: doc?.contact_id ?? params.get('contact') ?? '',
      companyId: doc?.company_id ?? params.get('company') ?? '',
      billTo: {
        name: doc?.bill_to.name ?? '', gstin: doc?.bill_to.gstin ?? '', email: doc?.bill_to.email ?? '', phone: doc?.bill_to.phone ?? '',
        line1: doc?.bill_to.line1 ?? '', line2: doc?.bill_to.line2 ?? '', city: doc?.bill_to.city ?? '', pincode: doc?.bill_to.pincode ?? '',
      },
      placeOfSupply: doc?.place_of_supply ?? org.state_code ?? '33',
      issueDate: issue_date,
      dueDate: doc?.end_date ?? defaultEnd,
      notes: doc?.notes ?? settings.invoice_notes ?? '',
      terms: doc?.terms ?? settings.invoice_terms ?? '',
      warehouseId: (doc && 'warehouse_id' in doc ? (doc.warehouse_id as string | null) : null) ?? '',
      items: items?.length
        ? items.map((i) => ({ product_id: i.product_id ?? '', description: i.description, hsn_sac: i.hsn_sac ?? '', quantity: Number(i.quantity), unit: i.unit ?? '', rate: Number(i.rate), discount_pct: Number(i.discount_pct), tax_rate: Number(i.tax_rate) }))
        : [{ product_id: '', description: '', hsn_sac: '', quantity: 1, unit: 'nos', rate: 0, discount_pct: 0, tax_rate: Number(settings.default_tax_rate) }],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  // Scanner / camera / search: adds the product, or +1 if it's already on the bill.
  const addProduct = (p: ProductRow) => {
    const items = getValues('items');
    const same = items.findIndex((it) => it.product_id === p.id);
    if (same >= 0) { setValue(`items.${same}.quantity`, Number(items[same]!.quantity || 0) + 1, { shouldDirty: true }); toast.success(t('billing.scan_more', { name: p.name, qty: Number(items[same]!.quantity || 0) + 1 })); return; }
    const line = { product_id: p.id, description: p.name, hsn_sac: p.hsn_sac ?? '', quantity: 1, unit: p.unit, rate: Number(p.sale_price), discount_pct: 0, tax_rate: Number(p.tax_rate) };
    const empty = items.findIndex((it) => !it.product_id && !String(it.description ?? '').trim());
    if (empty >= 0) { setValue(`items.${empty}`, line, { shouldDirty: true }); setProductLabels((l) => ({ ...l, [empty]: p.name })); }
    else { append(line); setProductLabels((l) => ({ ...l, [items.length]: p.name })); }
  };
  const watchedItems = useWatch({ control, name: 'items' });
  const pos = useWatch({ control, name: 'placeOfSupply' });
  const issueDate = useWatch({ control, name: 'issueDate' });
  const contactId = useWatch({ control, name: 'contactId' });
  const companyId = useWatch({ control, name: 'companyId' });
  const [moreCustomerOpen, setMoreCustomer] = useState(false);
  const bt = useWatch({ control, name: 'billTo' });
  const moreCustomer = moreCustomerOpen || !!(bt?.gstin || bt?.email || bt?.line1 || bt?.city || bt?.pincode || contactId || companyId)
    || !!(formState.errors.billTo?.gstin || formState.errors.billTo?.email || formState.errors.billTo?.pincode);
  const inter = isInterState(org.state_code, pos);
  const lines = useMemo(() => (watchedItems ?? []).map((i) => ({
    quantity: Number(i?.quantity) || 0, rate: Number(i?.rate) || 0, discount_pct: Number(i?.discount_pct) || 0, tax_rate: Number(i?.tax_rate) || 0,
  })), [watchedItems]);
  const totals = computeTotals(lines, inter);

  // Prefill the customer from ?contact= / ?company= links (e.g. "New invoice" on a contact page).
  useEffect(() => {
    if (doc) return;
    const contactId = params.get('contact') ?? undefined;
    const companyId = params.get('company') ?? undefined;
    if (contactId || companyId) void pickCustomer({ contactId, companyId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pickCustomer(v: { contactId?: string | undefined; companyId?: string | undefined }) {
    try {
      const r = await details.mutateAsync(v);
      const b = r.billTo;
      setValue('billTo', { name: b.name ?? '', gstin: b.gstin ?? '', email: b.email ?? '', phone: b.phone ?? '', line1: b.line1 ?? '', line2: b.line2 ?? '', city: b.city ?? '', pincode: b.pincode ?? '' }, { shouldDirty: true });
      if (r.companyId) setValue('companyId', r.companyId);
      const state = b.state_code ?? (b.gstin ? b.gstin.slice(0, 2) : undefined);
      if (state) setValue('placeOfSupply', state, { shouldDirty: true });
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  }

  const submit = (andIssue: boolean) => handleSubmit(async (v: DocumentInput) => {
    setErr(null);
    try {
      const id = await save.mutateAsync({
        id: doc?.id,
        header: {
          contact_id: v.contactId, company_id: v.companyId, deal_id: params.get('deal') ?? doc?.deal_id ?? undefined,
          bill_to: { ...v.billTo, state_code: v.placeOfSupply }, place_of_supply: v.placeOfSupply, issue_date: v.issueDate, due_date: v.dueDate,
          notes: v.notes, terms: v.terms, ...(kind === 'invoice' && erp ? { warehouse_id: v.warehouseId ?? '' } : {}),
        },
        items: v.items.map((i) => ({ ...i, unit: i.unit })),
      });
      if (andIssue) {
        const number = await issue.mutateAsync(id);
        toast.success(t('billing.issued', { number }));
      } else {
        toast.success(t('billing.draft_saved'));
      }
      nav(`${base}/${id}`, { replace: true });
    } catch (e) {
      setErr(errorMessage(e, t));
    }
  }, (errors) => {
    if (errors.items) setErr(t('billing.check_lines'));
  });

  const title = doc ? t(kind === 'invoice' ? 'billing.edit_invoice' : 'billing.edit_quote') : t(kind === 'invoice' ? 'billing.new_invoice' : 'billing.new_quote');
  const busy = formState.isSubmitting || save.isPending || issue.isPending;

  return (
    <form noValidate onSubmit={(e) => e.preventDefault()}>
      <Link to={base} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t(kind === 'invoice' ? 'billing.invoices' : 'billing.quotations')}</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px]">{title}</h1>
          <p className="mt-1 text-sm text-muted">{t('billing.number_on_issue')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={submit(false)} loading={busy && !issue.isPending}>{t('billing.save_draft')}</Button>
          <Button variant="accent" onClick={submit(true)} loading={issue.isPending}>{t(kind === 'invoice' ? 'billing.save_issue_invoice' : 'billing.save_issue_quote')}</Button>
        </div>
      </div>

      {err && <p role="alert" className="mb-4 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
      {!org.state_code && <p className="mb-4 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning">{t('billing.org_state_missing')} <Link className="font-semibold underline" to={`/${org.slug}/settings`}>{t('settings.tab_organization')}</Link></p>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
        <div className="grid min-w-0 grid-cols-1 gap-6">
          <Card>
            <CardHeader title={t('billing.customer')} />
            <div className="grid gap-4 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t('billing.customer_name')} error={fe(formState.errors.billTo?.name)}><Input autoComplete="off" {...register('billTo.name')} /></Field>
                <Field label={t('fields.phone')} optional={t('common.optional')}><Input type="tel" inputMode="tel" autoComplete="off" {...register('billTo.phone')} /></Field>
              </div>
              {!moreCustomer ? (
                <button type="button" className="justify-self-start text-sm font-medium text-brand hover:underline" onClick={() => setMoreCustomer(true)}>{t('billing.more_customer')}</button>
              ) : (
                <div className="grid gap-4 border-t border-border pt-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={t('billing.from_contact')} optional={t('common.optional')}>
                      <ContactPicker value={contactId || undefined} label={labels.contact}
                        onChange={(id, label) => { setValue('contactId', id ?? ''); setLabels((l) => ({ ...l, contact: label })); if (id) void pickCustomer({ contactId: id }); }} />
                    </Field>
                    <Field label={t('billing.from_company')} optional={t('common.optional')}>
                      <CompanyPicker value={companyId || undefined} label={labels.company}
                        onChange={(id, label) => { setValue('companyId', id ?? ''); setLabels((l) => ({ ...l, company: label })); if (id) void pickCustomer({ companyId: id }); }} />
                    </Field>
                    <Field label={t('fields.gstin')} optional={t('common.optional')} error={fe(formState.errors.billTo?.gstin)}><Input className="uppercase" maxLength={15} {...register('billTo.gstin')} /></Field>
                    <Field label={t('fields.email')} optional={t('common.optional')} error={fe(formState.errors.billTo?.email)} hint={t('billing.email_hint')}><Input type="email" {...register('billTo.email')} /></Field>
                    <Field label={t('fields.address_line1')} optional={t('common.optional')}><Input {...register('billTo.line1')} /></Field>
                    <Field label={t('fields.address_line2')} optional={t('common.optional')}><Input {...register('billTo.line2')} /></Field>
                    <Field label={t('fields.city')} optional={t('common.optional')}><Input {...register('billTo.city')} /></Field>
                    <Field label={t('fields.pincode')} optional={t('common.optional')} error={fe(formState.errors.billTo?.pincode)}><Input inputMode="numeric" maxLength={6} {...register('billTo.pincode')} /></Field>
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title={t('billing.items')} actions={erp ? <ScanBox onPick={addProduct} className="w-full sm:w-80" /> : undefined} />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="min-w-56 px-3 py-2 font-medium">{t('billing.item')}</th>
                    <th className="w-24 px-2 py-2 font-medium">{t('billing.hsn')}</th>
                    <th className="w-20 px-2 py-2 font-medium">{t('billing.qty')}</th>
                    <th className="w-24 px-2 py-2 font-medium">{t('billing.unit')}</th>
                    <th className="w-28 px-2 py-2 font-medium">{t('billing.rate')}</th>
                    <th className="w-20 px-2 py-2 font-medium">{t('billing.disc')}</th>
                    <th className="w-24 px-2 py-2 font-medium">{t('billing.gst')}</th>
                    <th className="w-28 px-2 py-2 text-right font-medium">{t('billing.amount')}</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {fields.map((f, i) => {
                    const le = formState.errors.items?.[i];
                    const v = computeLine(lines[i] ?? { quantity: 0, rate: 0, discount_pct: 0, tax_rate: 0 }, inter);
                    const cell = (invalid?: unknown) => cn('h-9 px-2 text-sm', invalid ? 'border-danger' : '');
                    return (
                      <tr key={f.id} className="border-t border-border align-top">
                        <td className="grid gap-1.5 px-3 py-2">
                          {erp && <ProductPicker value={watchedItems?.[i]?.product_id || undefined} label={productLabels[i]}
                            onChange={(p) => {
                              setValue(`items.${i}.product_id`, p?.id ?? '');
                              setProductLabels((l) => ({ ...l, [i]: p?.name ?? '' }));
                              if (p) {
                                setValue(`items.${i}.description`, p.name, { shouldValidate: true });
                                setValue(`items.${i}.hsn_sac`, p.hsn_sac ?? '');
                                setValue(`items.${i}.unit`, p.unit);
                                setValue(`items.${i}.rate`, Number(p.sale_price));
                                setValue(`items.${i}.tax_rate`, Number(p.tax_rate));
                              }
                            }} />}
                          {erp && serialFeature && watchedItems?.[i]?.product_id && (
                            <Input aria-label={t('billing.serial_for', { n: i + 1 })} placeholder={t('billing.serial_placeholder')} className="h-8 px-2 font-mono text-xs" value={serials[i] ?? ''}
                              onChange={(e) => {
                                const v = e.target.value.replace(/\n/g, ' ');
                                setSerials((x) => ({ ...x, [i]: v }));
                                const name = productLabels[i] ?? String(watchedItems?.[i]?.description ?? '').split('\n')[0] ?? '';
                                setValue(`items.${i}.description`, v.trim() ? `${name}\nSerial/IMEI: ${v.trim()}` : name, { shouldDirty: true });
                              }} />
                          )}
                          <Textarea rows={1} aria-label={t('billing.item_n', { n: i + 1 })} aria-invalid={!!le?.description} className={cn('min-h-9 min-w-52 px-2 py-1.5 text-sm', le?.description && 'border-danger')} placeholder={t('billing.item_placeholder')} {...register(`items.${i}.description`)} />
                        </td>
                        <td className="px-2 py-2"><Input aria-label={t('billing.hsn')} aria-invalid={!!le?.hsn_sac} inputMode="numeric" maxLength={8} className={cell(le?.hsn_sac)} {...register(`items.${i}.hsn_sac`)} /></td>
                        <td className="px-2 py-2"><Input aria-label={t('billing.qty')} aria-invalid={!!le?.quantity} type="number" step="any" min={0} className={cell(le?.quantity)} {...register(`items.${i}.quantity`)} /></td>
                        <td className="px-2 py-2"><Input aria-label={t('billing.unit')} list="units" className={cell()} {...register(`items.${i}.unit`)} /></td>
                        <td className="px-2 py-2"><Input aria-label={t('billing.rate')} aria-invalid={!!le?.rate} type="number" step="0.01" min={0} className={cell(le?.rate)} {...register(`items.${i}.rate`)} /></td>
                        <td className="px-2 py-2"><Input aria-label={t('billing.disc')} aria-invalid={!!le?.discount_pct} type="number" step="0.01" min={0} max={100} className={cell(le?.discount_pct)} {...register(`items.${i}.discount_pct`)} /></td>
                        <td className="px-2 py-2">
                          <Select aria-label={t('billing.gst')} className="h-9 px-2 text-sm" {...register(`items.${i}.tax_rate`)}>
                            {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                          </Select>
                        </td>
                        <td className="px-2 py-3.5 text-right tabular-nums text-text">{formatINR(v.amount)}</td>
                        <td className="px-1 py-2">
                          <Button variant="ghost" size="icon" className="size-9" disabled={fields.length === 1} onClick={() => { remove(i); setProductLabels(dropIndex(i)); }} aria-label={t('billing.remove_line', { n: i + 1 })}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
            </div>
            <div className="border-t border-border p-3">
              <Button variant="ghost" size="sm" onClick={() => append({ product_id: '', description: '', hsn_sac: '', quantity: 1, unit: 'nos', rate: 0, discount_pct: 0, tax_rate: Number(settings.default_tax_rate) })}>
                <Plus className="size-4" aria-hidden />{t('billing.add_line')}
              </Button>
            </div>
          </Card>

          <Card className="grid gap-4 p-5">
            <Field label={t('fields.invoice_notes')} optional={t('common.optional')} error={fe(formState.errors.notes)}><Textarea rows={2} {...register('notes')} /></Field>
            <Field label={t('fields.invoice_terms')} optional={t('common.optional')} error={fe(formState.errors.terms)}><Textarea rows={3} {...register('terms')} /></Field>
          </Card>
        </div>

        <div className="grid content-start gap-6 lg:sticky lg:top-20">
          <Card className="grid gap-4 p-5">
            <Field label={t('billing.place_of_supply')} error={fe(formState.errors.placeOfSupply)} hint={inter ? t('billing.igst_applies') : t('billing.cgst_sgst_applies')}>
              <StateSelect {...register('placeOfSupply')} />
            </Field>
            <Field label={t('billing.issue_date')} error={fe(formState.errors.issueDate)}><Input type="date" {...register('issueDate', {
              onChange: (e) => { if (e.target.value) setValue('dueDate', plusDays(e.target.value, kind === 'invoice' ? settings.default_terms_days : settings.quote_valid_days)); },
            })} /></Field>
            <Field label={t(kind === 'invoice' ? 'billing.due_date' : 'billing.valid_until')} error={fe(formState.errors.dueDate)}><Input type="date" min={issueDate} {...register('dueDate')} /></Field>
            {kind === 'invoice' && erp && (godowns.data?.length ?? 0) > 1 && (
              <Field label={t('erp.stock_from')} hint={t('erp.stock_from_hint')}>
                <Select {...register('warehouseId')}><option value="">{t('erp.default_godown')}</option>{(godowns.data ?? []).filter((w) => w.is_active).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
              </Field>
            )}
          </Card>
          <Card className="p-5"><TotalsPanel totals={totals} inter={inter} /></Card>
        </div>
      </div>
    </form>
  );
}
