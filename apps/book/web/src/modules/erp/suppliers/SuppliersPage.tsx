import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Truck } from 'lucide-react';
import { supplierSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { SupplierRow } from '@/lib/database.types';
import { Button, Card, Dialog, EmptyState, ErrorState, Field, Input, LinkButton, PageHeader, Pagination, Skeleton, Table, Td, Textarea, Th, cn, useToast } from '@/components/ui';
import { StateSelect } from '@/modules/core/onboarding/StateSelect';
import { useUrlState } from '@/modules/crm/useUrlState';
import { PAGE_SIZE, useSaveSupplier, useSuppliers } from '../api';
import { SearchBox } from '../components/SearchBox';

export function SuppliersPage() {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const [f, setF] = useUrlState({ q: '', page: 1 });
  const q = useSuppliers(f);
  const [edit, setEdit] = useState<SupplierRow | 'new' | null>(null);
  const manage = writable && can('erp.purchases.manage');
  return (
    <>
      <PageHeader title={t('erp.suppliers')} description={t('erp.suppliers_subtitle')}
        actions={manage && <Button onClick={() => setEdit('new')}><Plus className="size-4" aria-hidden />{t('erp.new_supplier')}</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4"><SearchBox value={f.q} onSearch={(v) => setF({ q: v })} label={t('erp.search_suppliers')} /></div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={Truck} title={t('erp.no_suppliers')} description={t('erp.no_suppliers_body')} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('erp.supplier')}</Th><Th className="hidden md:table-cell">{t('fields.phone')}</Th><Th className="hidden lg:table-cell">{t('fields.gstin')}</Th><Th className="hidden sm:table-cell">{t('fields.city')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
                <tbody>
                  {q.data.rows.map((s) => (
                    <tr key={s.id}>
                      <Td><button type="button" className="text-left font-medium text-text hover:text-brand hover:underline" onClick={() => setEdit(s)}>{s.name}</button>{s.contact_person && <div className="text-xs text-muted">{s.contact_person}</div>}</Td>
                      <Td className="hidden md:table-cell">{s.phone ? <a className="hover:underline" href={`tel:${s.phone}`}>{s.phone}</a> : '—'}</Td>
                      <Td className="hidden lg:table-cell font-mono text-xs">{s.gstin ?? '—'}</Td>
                      <Td className="hidden sm:table-cell">{s.address?.city ?? '—'}</Td>
                      <Td className="text-right">{manage && <LinkButton variant="ghost" size="sm" to={`/${org.slug}/erp/purchases/new?supplier=${s.id}`}>{t('erp.new_po')}</LinkButton>}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={q.data.page} pageSize={PAGE_SIZE} total={q.data.total} onPage={(p) => setF({ page: p }, false)} />
            </>
          )}
      </Card>
      {edit && <SupplierDialog supplier={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </>
  );
}

export function SupplierDialog({ supplier, onClose, onSaved }: { supplier: SupplierRow | null; onClose: () => void; onSaved?: (s: SupplierRow) => void }) {
  const { t } = useTranslation();
  const { can, writable } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const save = useSaveSupplier();
  const [err, setErr] = useState<string | null>(null);
  const editable = writable && can('erp.purchases.manage');
  const { register, handleSubmit, formState } = useZodForm(supplierSchema, {
    defaultValues: {
      name: supplier?.name ?? '', contactPerson: supplier?.contact_person ?? '', phone: supplier?.phone ?? '', email: supplier?.email ?? '',
      gstin: supplier?.gstin ?? '', stateCode: supplier?.state_code ?? '', city: supplier?.address?.city ?? '', notes: supplier?.notes ?? '',
    },
  });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      const s = await save.mutateAsync({
        id: supplier?.id,
        values: {
          name: v.name, contact_person: v.contactPerson ?? null, phone: v.phone ?? null, email: v.email ?? null, gstin: v.gstin ?? null,
          state_code: v.stateCode ?? (v.gstin ? v.gstin.slice(0, 2) : null), address: { ...(supplier?.address ?? {}), ...(v.city ? { city: v.city } : {}) }, notes: v.notes ?? null,
        },
      });
      toast.success(supplier ? t('common.saved') : t('erp.supplier_added'));
      onSaved?.(s);
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });
  return (
    <Dialog open onClose={onClose} title={supplier ? supplier.name : t('erp.new_supplier')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <fieldset disabled={!editable} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('erp.f.supplier_name')} error={fe(formState.errors.name)} className="sm:col-span-2"><Input autoFocus {...register('name')} /></Field>
          <Field label={t('erp.f.contact_person')} optional={t('common.optional')}><Input {...register('contactPerson')} /></Field>
          <Field label={t('fields.phone')} optional={t('common.optional')} error={fe(formState.errors.phone)}><Input type="tel" {...register('phone')} /></Field>
          <Field label={t('fields.email')} optional={t('common.optional')} error={fe(formState.errors.email)}><Input type="email" {...register('email')} /></Field>
          <Field label={t('fields.gstin')} optional={t('common.optional')} error={fe(formState.errors.gstin)}><Input className="uppercase" maxLength={15} {...register('gstin')} /></Field>
          <Field label={t('fields.state')} optional={t('common.optional')}><StateSelect {...register('stateCode')} /></Field>
          <Field label={t('fields.city')} optional={t('common.optional')}><Input {...register('city')} /></Field>
          <Field label={t('crm.f.notes')} optional={t('common.optional')} className="sm:col-span-2"><Textarea rows={2} {...register('notes')} /></Field>
        </fieldset>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{editable ? t('common.cancel') : t('common.close')}</Button>
          {editable && <Button type="submit" loading={formState.isSubmitting}>{supplier ? t('common.save') : t('erp.add_supplier')}</Button>}
        </div>
      </form>
    </Dialog>
  );
}
