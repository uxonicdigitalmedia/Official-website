import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Paperclip, Plus, Receipt, Trash2, X } from 'lucide-react';
import { EXPENSE_STATUSES, PAYMENT_METHODS, expenseSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { ExpenseRow } from '@/lib/database.types';
import { Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, Skeleton, Table, Td, Textarea, Th, cn, useToast } from '@/components/ui';
import { useUrlState } from '@/modules/crm/useUrlState';
import { usePersonName } from '@/modules/crm/api';
import { PAGE_SIZE, RECEIPT_TYPES, useDecideExpense, useDeleteExpense, useExpenseCategories, useExpenses, useReceiptUrl, useSaveExpense } from '../api';
import { ExpenseStatusBadge } from '../components/badges';

export function ExpensesPage() {
  const { t } = useTranslation();
  const { org, can, writable, hasFeature } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useUrlState({ status: '', from: '', to: '', page: 1 });
  const q = useExpenses(f);
  const cats = useExpenseCategories();
  const name = usePersonName();
  const decide = useDecideExpense();
  const del = useDeleteExpense();
  const receipt = useReceiptUrl();
  const [edit, setEdit] = useState<ExpenseRow | 'new' | null>(null);
  const [reject, setReject] = useState<ExpenseRow | null>(null);
  const [reason, setReason] = useState('');
  const [remove, setRemove] = useState<ExpenseRow | null>(null);
  const approver = can('billing.expenses.approve');
  const catName = (id: string) => cats.data?.find((c) => c.id === id)?.name ?? '—';
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };

  if (!hasFeature('expenses')) {
    return <><PageHeader title={t('billing.expenses')} /><Card className="p-8 text-center text-sm text-muted">{t('billing.expenses_plan')}</Card></>;
  }

  return (
    <>
      <PageHeader title={t('billing.expenses')} description={approver ? t('billing.expenses_subtitle_approver') : t('billing.expenses_subtitle')}
        actions={writable && <Button onClick={() => setEdit('new')}><Plus className="size-4" aria-hidden />{t('billing.new_expense')}</Button>} />
      <Card>
        <div className="flex flex-wrap gap-2 border-b border-border p-4">
          <Select aria-label={t('crm.f.status')} value={f.status} onChange={(e) => setF({ status: e.target.value })} className="h-10 w-48">
            <option value="">{t('billing.all_statuses')}</option>
            {EXPENSE_STATUSES.map((s) => <option key={s} value={s}>{t(`billing.expense_status.${s}`)}</option>)}
          </Select>
          <Input type="date" aria-label={t('crm.created_from')} value={f.from} onChange={(e) => setF({ from: e.target.value })} className="h-10 w-44" />
          <Input type="date" aria-label={t('crm.created_to')} value={f.to} onChange={(e) => setF({ to: e.target.value })} className="h-10 w-44" />
        </div>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.rows.length === 0 ? <EmptyState icon={Receipt} title={t('billing.no_expenses')} description={t('billing.no_expenses_body')} />
          : (
            <>
              <Table className={cn(q.isFetching && 'opacity-70')}>
                <thead><tr><Th>{t('billing.date')}</Th><Th>{t('billing.category')}</Th><Th className="hidden md:table-cell">{t('billing.vendor')}</Th>{approver && <Th className="hidden lg:table-cell">{t('billing.submitted_by')}</Th>}<Th className="text-right">{t('billing.total')}</Th><Th>{t('crm.f.status')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
                <tbody>
                  {q.data.rows.map((e) => {
                    const own = e.submitted_by === user?.id;
                    return (
                      <tr key={e.id}>
                        <Td className="whitespace-nowrap">{formatDate(e.expense_date, org.timezone)}</Td>
                        <Td><button type="button" className="text-left hover:text-brand hover:underline" onClick={() => setEdit(e)}>{catName(e.category_id)}</button>{e.reject_reason && <div className="text-xs text-danger">{e.reject_reason}</div>}</Td>
                        <Td className="hidden max-w-48 truncate md:table-cell">{e.vendor ?? '—'}</Td>
                        {approver && <Td className="hidden lg:table-cell">{name(e.submitted_by)}</Td>}
                        <Td className="text-right tabular-nums">{formatINR(Number(e.total))}</Td>
                        <Td><ExpenseStatusBadge status={e.status} /></Td>
                        <Td className="text-right whitespace-nowrap">
                          {e.receipt_path && <Button variant="ghost" size="icon" className="size-8" aria-label={t('billing.view_receipt')} onClick={() => receipt.mutate(e.receipt_path!)}><Paperclip className="size-4" aria-hidden /></Button>}
                          {approver && writable && e.status === 'submitted' && <>
                            <Button variant="ghost" size="icon" className="size-8 text-success" aria-label={t('billing.approve')} onClick={() => run(() => decide.mutateAsync({ id: e.id, status: 'approved' }), t('billing.approved'))}><Check className="size-4" aria-hidden /></Button>
                            <Button variant="ghost" size="icon" className="size-8 text-danger" aria-label={t('billing.reject')} onClick={() => { setReason(''); setReject(e); }}><X className="size-4" aria-hidden /></Button>
                          </>}
                          {writable && (approver || (own && e.status === 'submitted')) && <Button variant="ghost" size="icon" className="size-8" aria-label={t('common.delete')} onClick={() => setRemove(e)}><Trash2 className="size-4" aria-hidden /></Button>}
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
      {edit && <ExpenseDialog expense={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      <Dialog open={!!reject} onClose={() => setReject(null)} size="sm" title={t('billing.reject_title')}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length < 3) return; void run(() => decide.mutateAsync({ id: reject!.id, status: 'rejected', reason: reason.trim() }), t('billing.rejected')).then(() => setReject(null)); }}>
          <Field label={t('billing.reject_reason')}><Textarea rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setReject(null)}>{t('common.cancel')}</Button><Button type="submit" variant="danger" disabled={reason.trim().length < 3}>{t('billing.reject')}</Button></div>
        </form>
      </Dialog>
      <ConfirmDialog open={!!remove} onClose={() => setRemove(null)} loading={del.isPending} title={t('billing.delete_expense')} description={t('billing.delete_expense_body')} confirmLabel={t('common.delete')}
        onConfirm={async () => { await run(() => del.mutateAsync(remove!.id), t('crm.deleted')); setRemove(null); }} />
    </>
  );
}

function ExpenseDialog({ expense, onClose }: { expense: ExpenseRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { can, writable } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const fe = useFieldError();
  const cats = useExpenseCategories();
  const save = useSaveExpense();
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const editable = writable && (!expense || can('billing.expenses.approve') || (expense.submitted_by === user?.id && expense.status === 'submitted'));
  const { register, handleSubmit, formState } = useZodForm(expenseSchema, {
    defaultValues: {
      expenseDate: expense?.expense_date ?? new Date().toLocaleDateString('en-CA'), categoryId: expense?.category_id ?? '', vendor: expense?.vendor ?? '',
      amount: expense ? Number(expense.amount) : ('' as unknown as number), taxAmount: expense ? Number(expense.tax_amount) : 0,
      paymentMethod: expense?.payment_method ?? 'upi', reference: expense?.reference ?? '', notes: expense?.notes ?? '',
    },
  });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      await save.mutateAsync({
        id: expense?.id, receipt: file,
        values: { expense_date: v.expenseDate, category_id: v.categoryId, vendor: v.vendor ?? null, amount: v.amount, tax_amount: v.taxAmount,
          payment_method: v.paymentMethod, reference: v.reference ?? null, notes: v.notes ?? null, receipt_path: expense?.receipt_path ?? null },
      });
      toast.success(expense ? t('common.saved') : can('billing.expenses.approve') ? t('billing.expense_added') : t('billing.expense_submitted'));
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });
  return (
    <Dialog open onClose={onClose} title={expense ? t('billing.expense') : t('billing.new_expense')} description={!can('billing.expenses.approve') && !expense ? t('billing.needs_approval') : undefined}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <fieldset disabled={!editable} className="grid gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('billing.date')} error={fe(formState.errors.expenseDate)}><Input type="date" {...register('expenseDate')} /></Field>
            <Field label={t('billing.category')} error={fe(formState.errors.categoryId)}>
              <Select {...register('categoryId')}><option value="">{t('billing.choose_category')}</option>{(cats.data ?? []).filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </Field>
            <Field label={t('billing.vendor')} optional={t('common.optional')}><Input {...register('vendor')} /></Field>
            <Field label={t('billing.method')}><Select {...register('paymentMethod')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`billing.methods.${m}`)}</option>)}</Select></Field>
            <Field label={t('billing.amount_before_tax')} error={fe(formState.errors.amount)}><Input type="number" step="0.01" min={0} {...register('amount')} /></Field>
            <Field label={t('billing.gst_paid')} error={fe(formState.errors.taxAmount)} hint={t('billing.gst_paid_hint')}><Input type="number" step="0.01" min={0} {...register('taxAmount')} /></Field>
          </div>
          <Field label={t('billing.reference')} optional={t('common.optional')}><Input {...register('reference')} /></Field>
          <Field label={t('crm.f.notes')} optional={t('common.optional')}><Textarea rows={2} {...register('notes')} /></Field>
          <Field label={t('billing.receipt')} optional={t('common.optional')} hint={t('billing.receipt_hint')}>
            <Input type="file" accept={RECEIPT_TYPES.join(',')} className="pt-2.5" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        </fieldset>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{editable ? t('common.cancel') : t('common.close')}</Button>
          {editable && <Button type="submit" loading={formState.isSubmitting}>{expense ? t('common.save') : can('billing.expenses.approve') ? t('billing.add_expense') : t('billing.submit_expense')}</Button>}
        </div>
      </form>
    </Dialog>
  );
}
