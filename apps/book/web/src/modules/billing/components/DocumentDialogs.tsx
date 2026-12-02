import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PAYMENT_METHODS, paymentSchema } from '@uxonic/shared';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Dialog, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { useRecordPayment, useSendDocument, useVoidInvoice, type Doc } from '../api';

const today = () => new Date().toLocaleDateString('en-CA');

export function PaymentDialog({ doc, balance, open, onClose }: { doc: Doc; balance: number; open: boolean; onClose: () => void }) {
  return open ? <PaymentForm doc={doc} balance={balance} onClose={onClose} /> : null;
}

function PaymentForm({ doc, balance, onClose }: { doc: Doc; balance: number; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fe = useFieldError();
  const record = useRecordPayment();
  const [err, setErr] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useZodForm(paymentSchema, { defaultValues: { amount: balance, paidOn: today(), method: 'upi', reference: '', notes: '' } });
  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    if (v.amount > balance + 0.001) { setErr(t('billing.payment_too_big', { balance: formatINR(balance) })); return; }
    try {
      await record.mutateAsync({ invoiceId: doc.id, amount: v.amount, paidOn: v.paidOn, method: v.method, reference: v.reference, notes: v.notes });
      toast.success(t('billing.payment_recorded'));
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });
  return (
    <Dialog open onClose={onClose} title={t('billing.record_payment')} description={t('billing.balance_is', { number: doc.number, balance: formatINR(balance) })}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('billing.amount_received')} error={fe(formState.errors.amount)}><Input type="number" step="0.01" min={0} max={balance} autoFocus {...register('amount')} /></Field>
          <Field label={t('billing.paid_on')} error={fe(formState.errors.paidOn)}><Input type="date" max={today()} {...register('paidOn')} /></Field>
          <Field label={t('billing.method')}>
            <Select {...register('method')}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{t(`billing.methods.${m}`)}</option>)}</Select>
          </Field>
          <Field label={t('billing.reference')} optional={t('common.optional')} hint={t('billing.reference_hint')}><Input {...register('reference')} /></Field>
        </div>
        <Field label={t('crm.f.notes')} optional={t('common.optional')}><Textarea rows={2} {...register('notes')} /></Field>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{t('billing.record_payment')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function SendDialog({ doc, action, open, onClose }: { doc: Doc; action: 'email' | 'remind'; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const send = useSendDocument(doc.kind);
  const [to, setTo] = useState(doc.bill_to.email ?? '');
  const [message, setMessage] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!open) return null;
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to.trim())) { setErr(t('validation.email')); return; }
    try {
      await send.mutateAsync({ id: doc.id, action, to: to.trim(), message: message.trim() || undefined });
      toast.success(t('billing.email_sent', { to: to.trim() }));
      onClose();
    } catch (e2) { setErr(errorMessage(e2, t)); }
  };
  return (
    <Dialog open onClose={onClose} title={t(action === 'remind' ? 'billing.send_reminder' : doc.kind === 'invoice' ? 'billing.email_invoice' : 'billing.email_quote')}
      description={t('billing.email_desc', { number: doc.number })}>
      <form onSubmit={go} noValidate className="grid gap-4">
        <Field label={t('billing.send_to')}><Input type="email" value={to} onChange={(e) => setTo(e.target.value)} autoFocus /></Field>
        <Field label={t('billing.message')} optional={t('common.optional')}><Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} /></Field>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={send.isPending}>{t('billing.send')}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function VoidDialog({ doc, open, onClose }: { doc: Doc; open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const voidInv = useVoidInvoice();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  if (!open) return null;
  return (
    <Dialog open onClose={onClose} size="sm" title={t('billing.void_title', { number: doc.number })} description={t('billing.void_body')}>
      <form className="grid gap-4" onSubmit={async (e) => {
        e.preventDefault();
        if (reason.trim().length < 3) { setErr(t('validation.min_3')); return; }
        try { await voidInv.mutateAsync({ id: doc.id, reason: reason.trim() }); toast.success(t('billing.voided')); onClose(); }
        catch (e2) { setErr(errorMessage(e2, t)); }
      }}>
        <Field label={t('billing.void_reason')} error={err ?? undefined}><Textarea rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" variant="danger" loading={voidInv.isPending}>{t('billing.void')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
