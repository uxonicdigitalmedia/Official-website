import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Ban, Check, Copy, Download, FileText, IndianRupee, Mail, MessageCircle, Pencil, ReceiptText, Send, Trash2, X } from 'lucide-react';
import { isInterState, stateName, type Totals } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { env } from '@/lib/env';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime, formatINR } from '@/lib/format';
import { Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, PageSkeleton, Table, Td, Th, useToast, LinkButton } from '@/components/ui';
import {
  useConvertQuote, useDecideQuote, useDeleteDraft, useDeletePayment, useDocument, useDownloadPdf, useIssueDocument, usePayments,
  type Doc, type DocKind,
} from '../api';
import type { DocItemRow } from '@/lib/database.types';
import { DocStatusBadge } from '../components/badges';
import { PaymentDialog, SendDialog, VoidDialog } from '../components/DocumentDialogs';
import { TotalsPanel } from '../components/TotalsPanel';

export function DocumentViewPage({ kind }: { kind: DocKind }) {
  const { id } = useParams();
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useDocument(kind, id);
  const base = `/${org.slug}/billing/${kind === 'invoice' ? 'invoices' : 'quotations'}`;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={FileText} title={t('billing.not_found')} action={<Link className="font-semibold text-brand hover:underline" to={base}>{t('common.back')}</Link>} />;
  return <DocumentView doc={q.data.doc} items={q.data.items} base={base} />;
}

function DocumentView({ doc, items, base }: { doc: Doc; items: DocItemRow[]; base: string }) {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const issue = useIssueDocument(doc.kind);
  const del = useDeleteDraft(doc.kind);
  const decide = useDecideQuote();
  const convert = useConvertQuote();
  const pdf = useDownloadPdf();
  const [dialog, setDialog] = useState<null | 'pay' | 'email' | 'remind' | 'void' | 'delete'>(null);
  const inv = doc.kind === 'invoice' ? (doc as Doc & { amount_paid: number; balance: number; void_reason: string | null }) : null;
  const quote = doc.kind === 'quotation' ? (doc as Doc & { converted_invoice_id: string | null }) : null;
  const mine = doc.owner_id === user?.id || doc.created_by === user?.id;
  const canEdit = writable && (can('billing.documents.manage') || mine);
  const issued = doc.status !== 'draft';
  const balance = inv ? Number(inv.balance) : 0;
  const inter = isInterState(org.state_code, doc.place_of_supply);
  const totals: Totals = {
    subtotal: Number(doc.subtotal), discount_total: Number(doc.discount_total), taxable_total: Number(doc.taxable_total),
    cgst: Number(doc.cgst), sgst: Number(doc.sgst), igst: Number(doc.igst), round_off: Number(doc.round_off), total: Number(doc.total),
  };
  const shareUrl = `${env.appUrl}/d/${doc.share_token}`;
  const fileName = `${doc.kind === 'invoice' ? 'Invoice' : 'Quotation'}-${(doc.number ?? 'draft').replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
  const run = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };
  const copyLink = async () => { try { await navigator.clipboard.writeText(shareUrl); toast.success(t('team.link_copied')); } catch { toast.error(t('team.copy_failed')); } };
  const waText = t(doc.kind === 'invoice' ? 'billing.wa_invoice' : 'billing.wa_quote', { name: doc.bill_to.name ?? '', number: doc.number, amount: formatINR(totals.total, 0), link: shareUrl });

  return (
    <>
      <Link to={base} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t(doc.kind === 'invoice' ? 'billing.invoices' : 'billing.quotations')}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-[28px]">{doc.number ?? t('billing.draft_title')}</h1>
            <DocStatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-sm text-muted">
            {doc.bill_to.name} · {formatINR(totals.total, 0)}
            {inv && issued && doc.status !== 'void' && balance > 0 && <> · <span className="font-semibold text-text">{t('billing.balance_short', { amount: formatINR(balance) })}</span></>}
          </p>
          {inv?.void_reason && <p className="mt-1 text-sm text-danger">{t('billing.void_reason_was', { reason: inv.void_reason })}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!issued && canEdit && <>
            <Button variant="secondary" onClick={() => nav(`${base}/${doc.id}/edit`)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>
            <Button variant="accent" loading={issue.isPending} onClick={() => run(async () => { const n = await issue.mutateAsync(doc.id); toast.success(t('billing.issued', { number: n })); })}>
              <Send className="size-4" aria-hidden />{t('billing.issue')}
            </Button>
          </>}
          {issued && doc.status !== 'void' && <>
            {inv && balance > 0 && can('billing.payments.record') && writable && <Button variant="accent" onClick={() => setDialog('pay')}><IndianRupee className="size-4" aria-hidden />{t('billing.record_payment')}</Button>}
            {quote && ['sent', 'expired'].includes(doc.status) && canEdit && <>
              <Button variant="secondary" onClick={() => run(() => decide.mutateAsync({ id: doc.id, status: 'accepted' }), t('billing.quote_accepted'))}><Check className="size-4" aria-hidden />{t('billing.mark_accepted')}</Button>
              <Button variant="ghost" onClick={() => run(() => decide.mutateAsync({ id: doc.id, status: 'rejected' }), t('billing.quote_rejected'))}><X className="size-4" aria-hidden />{t('billing.mark_rejected')}</Button>
            </>}
            {quote && !quote.converted_invoice_id && ['sent', 'accepted'].includes(doc.status) && canEdit && (
              <Button variant="accent" loading={convert.isPending} onClick={() => run(async () => { const id = await convert.mutateAsync(doc.id); nav(`/${org.slug}/billing/invoices/${id}/edit`); }, t('billing.converted'))}>
                {t('billing.convert_to_invoice')}
              </Button>
            )}
            {quote?.converted_invoice_id && <Link className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-text hover:border-border-strong" to={`/${org.slug}/billing/invoices/${quote.converted_invoice_id}`}>{t('billing.open_invoice')}</Link>}
          </>}
          <Button variant="secondary" loading={pdf.isPending} onClick={() => run(() => pdf.mutateAsync({ kind: doc.kind, id: doc.id, fileName }))}><Download className="size-4" aria-hidden />PDF</Button>
          {inv && doc.status !== 'draft' && <LinkButton variant="secondary" to={`/${org.slug}/billing/invoices/${doc.id}/receipt`}><ReceiptText className="size-4" aria-hidden />{t('billing.pos.receipt')}</LinkButton>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <Card className="min-w-0 p-5 sm:p-8">
          <div className="flex flex-wrap justify-between gap-6">
            <div>
              <div className="font-display text-lg font-semibold text-text">{org.name}</div>
              <div className="mt-1 text-xs text-muted">{[org.address.line1, org.address.city, stateName(org.state_code)].filter(Boolean).join(', ')}</div>
              {org.gstin && <div className="text-xs text-muted">GSTIN {org.gstin}</div>}
            </div>
            <div className="text-right">
              <div className="font-display text-lg font-semibold text-brand">{t(doc.kind === 'invoice' ? 'billing.tax_invoice' : 'billing.quotation')}</div>
              <div className="mt-1 text-xs text-muted">{t('billing.issue_date')}: <span className="text-text">{formatDate(doc.issue_date, org.timezone)}</span></div>
              <div className="text-xs text-muted">{t(doc.kind === 'invoice' ? 'billing.due_date' : 'billing.valid_until')}: <span className="text-text">{formatDate(doc.end_date, org.timezone)}</span></div>
            </div>
          </div>
          <div className="mt-6 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
            <div>
              <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t('billing.bill_to')}</div>
              <div className="mt-1 font-semibold text-text">{doc.bill_to.name}</div>
              <div className="text-xs text-muted">{[doc.bill_to.line1, doc.bill_to.line2, doc.bill_to.city, doc.bill_to.pincode].filter(Boolean).join(', ')}</div>
              <div className="text-xs text-muted">{[doc.bill_to.phone, doc.bill_to.email].filter(Boolean).join(' · ')}</div>
              {doc.bill_to.gstin && <div className="text-xs text-muted">GSTIN {doc.bill_to.gstin}</div>}
            </div>
            <div className="sm:text-right">
              <div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t('billing.place_of_supply')}</div>
              <div className="mt-1 font-semibold text-text">{stateName(doc.place_of_supply)} ({doc.place_of_supply})</div>
              <div className="text-xs text-muted">{inter ? t('billing.igst_applies') : t('billing.cgst_sgst_applies')}</div>
            </div>
          </div>
          <div className="mt-6 -mx-5 sm:-mx-8">
            <Table>
              <thead><tr><Th>#</Th><Th>{t('billing.item')}</Th><Th className="text-right">{t('billing.qty')}</Th><Th className="text-right">{t('billing.rate')}</Th><Th className="hidden text-right sm:table-cell">{t('billing.gst')}</Th><Th className="text-right">{t('billing.amount')}</Th></tr></thead>
              <tbody>
                {items.map((it, i) => (
                  <tr key={it.id}>
                    <Td className="text-muted">{i + 1}</Td>
                    <Td><div className="whitespace-pre-wrap">{it.description}</div>{it.hsn_sac && <div className="text-xs text-muted">HSN/SAC {it.hsn_sac}</div>}{Number(it.discount_pct) > 0 && <div className="text-xs text-muted">{t('billing.disc_line', { pct: Number(it.discount_pct) })}</div>}</Td>
                    <Td className="text-right tabular-nums whitespace-nowrap">{Number(it.quantity)} {it.unit}</Td>
                    <Td className="text-right tabular-nums">{formatINR(Number(it.rate))}</Td>
                    <Td className="hidden text-right sm:table-cell">{Number(it.tax_rate)}%</Td>
                    <Td className="text-right font-semibold tabular-nums">{formatINR(Number(it.amount))}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          <div className="mt-5 flex justify-end"><TotalsPanel className="w-full max-w-xs" totals={totals} inter={inter} paid={inv ? Number(inv.amount_paid) : undefined} /></div>
          {(doc.notes || doc.terms) && (
            <div className="mt-6 grid gap-3 border-t border-border pt-5 text-sm">
              {doc.notes && <div><div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t('fields.invoice_notes')}</div><p className="mt-1 whitespace-pre-wrap">{doc.notes}</p></div>}
              {doc.terms && <div><div className="text-[11px] font-semibold tracking-wide text-muted uppercase">{t('fields.invoice_terms')}</div><p className="mt-1 whitespace-pre-wrap">{doc.terms}</p></div>}
            </div>
          )}
        </Card>

        <div className="grid content-start gap-6">
          {issued && doc.status !== 'void' && (
            <Card className="grid gap-2 p-4">
              <h2 className="text-base">{t('billing.share')}</h2>
              <Button variant="secondary" size="sm" className="justify-start" onClick={() => setDialog('email')}><Mail className="size-4" aria-hidden />{t('billing.email_to_customer')}</Button>
              {inv && balance > 0 && <Button variant="secondary" size="sm" className="justify-start" onClick={() => setDialog('remind')}><Send className="size-4" aria-hidden />{t('billing.send_reminder')}</Button>}
              <a className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-semibold text-text hover:border-border-strong"
                href={`https://wa.me/${(doc.bill_to.phone ?? '').replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="size-4" aria-hidden />{t('billing.share_whatsapp')}
              </a>
              <Button variant="ghost" size="sm" className="justify-start" onClick={copyLink}><Copy className="size-4" aria-hidden />{t('billing.copy_link')}</Button>
              {doc.sent_at && <p className="text-xs text-muted">{t('billing.last_sent', { when: formatDateTime(doc.sent_at, org.timezone) })}</p>}
            </Card>
          )}
          {inv && issued && <PaymentsCard doc={doc} />}
          {canEdit && (!issued || (inv && can('billing.invoices.void') && doc.status !== 'void' && Number(inv.amount_paid) === 0)) && (
            <Card className="p-4">
              {!issued
                ? <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDialog('delete')}><Trash2 className="size-4" aria-hidden />{t('billing.delete_draft')}</Button>
                : <Button variant="ghost" size="sm" className="text-danger" onClick={() => setDialog('void')}><Ban className="size-4" aria-hidden />{t('billing.void')}</Button>}
            </Card>
          )}
        </div>
      </div>

      <PaymentDialog doc={doc} balance={balance} open={dialog === 'pay'} onClose={() => setDialog(null)} />
      <SendDialog doc={doc} action="email" open={dialog === 'email'} onClose={() => setDialog(null)} />
      <SendDialog doc={doc} action="remind" open={dialog === 'remind'} onClose={() => setDialog(null)} />
      <VoidDialog doc={doc} open={dialog === 'void'} onClose={() => setDialog(null)} />
      <ConfirmDialog open={dialog === 'delete'} onClose={() => setDialog(null)} loading={del.isPending} title={t('billing.delete_draft')} description={t('billing.delete_draft_body')}
        confirmLabel={t('common.delete')} onConfirm={() => run(async () => { await del.mutateAsync(doc.id); nav(base, { replace: true }); }, t('crm.deleted'))} />
    </>
  );
}

function PaymentsCard({ doc }: { doc: Doc }) {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const toast = useToast();
  const q = usePayments({ invoiceId: doc.id });
  const del = useDeletePayment();
  const [confirm, setConfirm] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader title={t('billing.payments')} />
      {q.isPending ? <p className="p-4 text-sm text-muted">{t('common.loading')}</p>
        : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.rows.length === 0 ? <p className="px-4 py-5 text-sm text-muted">{t('billing.no_payments')}</p>
        : (
          <ul className="divide-y divide-border">
            {q.data.rows.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-text tabular-nums">{formatINR(Number(p.amount))}</div>
                  <div className="truncate text-xs text-muted">{formatDate(p.paid_on, org.timezone)} · {t(`billing.methods.${p.method}`)}{p.reference ? ` · ${p.reference}` : ''}</div>
                </div>
                {can('billing.payments.record') && writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('billing.delete_payment')} onClick={() => setConfirm(p.id)}><Trash2 className="size-4" aria-hidden /></Button>}
              </li>
            ))}
          </ul>
        )}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={del.isPending} title={t('billing.delete_payment')} description={t('billing.delete_payment_body')} confirmLabel={t('common.delete')}
        onConfirm={async () => { try { await del.mutateAsync(confirm!); toast.success(t('crm.deleted')); } catch (e) { toast.error(errorMessage(e, t)); } setConfirm(null); }} />
    </Card>
  );
}
