import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useOrgBusiness } from '@/lib/business';
import { ArrowLeft, Ban, ClipboardList, PackageCheck, Pencil, Printer, Send, Trash2 } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR } from '@/lib/format';
import type { PurchaseOrderItemRow } from '@/lib/database.types';
import { Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorState, Input, LinkButton, PageSkeleton, Table, Td, Th, useToast } from '@/components/ui';
import { usePoAction, usePurchaseOrder, useWarehouses } from '../api';
import { PoStatusBadge, qty } from '../components/badges';

export function PurchaseOrderViewPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const nav = useNavigate();
  const toast = useToast();
  const q = usePurchaseOrder(id);
  const wh = useWarehouses();
  const act = usePoAction();
  const [receive, setReceive] = useState(false);
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null);
  const base = `/${org.slug}/erp/purchases`;
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={ClipboardList} title={t('erp.po_not_found')} action={<LinkButton variant="secondary" to={base}>{t('erp.purchase_orders')}</LinkButton>} />;
  const { po, items } = q.data;
  const manage = writable && can('erp.purchases.manage');
  const open = po.status === 'ordered' || po.status === 'partially_received';
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };

  return (
    <>
      <Link to={base} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text print:hidden"><ArrowLeft className="size-4" aria-hidden />{t('erp.purchase_orders')}</Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl sm:text-[28px]">{po.number ?? t('erp.draft_po')} <PoStatusBadge status={po.status} /></h1>
          <p className="mt-1 text-sm text-muted">{po.supplier?.name} · {formatDate(po.order_date, org.timezone)}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          {manage && po.status === 'draft' && <>
            <Button variant="accent" loading={act.isPending} onClick={() => run(async () => { const n = await act.mutateAsync({ id: po.id, action: 'order' }); return n; }, t('erp.po_marked_ordered'))}><Send className="size-4" aria-hidden />{t('erp.mark_ordered')}</Button>
            <LinkButton variant="secondary" to={`${base}/${po.id}/edit`}><Pencil className="size-4" aria-hidden />{t('common.edit')}</LinkButton>
            <Button variant="ghost" onClick={() => setConfirm('delete')}><Trash2 className="size-4" aria-hidden />{t('common.delete')}</Button>
          </>}
          {manage && open && <Button onClick={() => setReceive(true)}><PackageCheck className="size-4" aria-hidden />{t('erp.receive_goods')}</Button>}
          {po.status !== 'draft' && <Button variant="secondary" onClick={() => window.print()}><Printer className="size-4" aria-hidden />{t('erp.print')}</Button>}
          {manage && po.status === 'ordered' && <Button variant="ghost" onClick={() => setConfirm('cancel')}><Ban className="size-4" aria-hidden />{t('erp.cancel_po')}</Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <Table>
            <thead><tr><Th>{t('erp.product')}</Th><Th className="text-right">{t('billing.qty')}</Th><Th className="text-right">{t('erp.received')}</Th><Th className="hidden sm:table-cell text-right">{t('erp.cost_rate')}</Th><Th className="hidden md:table-cell text-right">{t('billing.gst')}</Th><Th className="text-right">{t('billing.amount')}</Th></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id}>
                  <Td><Link to={`/${org.slug}/erp/products/${i.product_id}`} className="font-medium text-text hover:text-brand hover:underline">{i.description}</Link></Td>
                  <Td className="text-right tabular-nums">{qty(i.quantity)}</Td>
                  <Td className="text-right tabular-nums">{qty(i.received_qty)}</Td>
                  <Td className="hidden text-right tabular-nums sm:table-cell">{formatINR(Number(i.rate))}</Td>
                  <Td className="hidden text-right md:table-cell">{Number(i.tax_rate)}%</Td>
                  <Td className="text-right tabular-nums">{formatINR(Number(i.amount))}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <div className="grid content-start gap-6">
          <Card className="grid gap-2 p-5 text-sm">
            <div className="flex justify-between"><span className="text-muted">{t('erp.receive_into')}</span><span>{wh.data?.find((w) => w.id === po.warehouse_id)?.name ?? '—'}</span></div>
            {po.expected_date && <div className="flex justify-between"><span className="text-muted">{t('erp.expected')}</span><span>{formatDate(po.expected_date, org.timezone)}</span></div>}
            {po.supplier?.gstin && <div className="flex justify-between"><span className="text-muted">{t('fields.gstin')}</span><span className="font-mono text-xs">{po.supplier.gstin}</span></div>}
            {po.supplier?.phone && <div className="flex justify-between"><span className="text-muted">{t('fields.phone')}</span><a className="hover:underline" href={`tel:${po.supplier.phone}`}>{po.supplier.phone}</a></div>}
          </Card>
          <Card className="grid gap-2 p-5 text-sm">
            <div className="flex justify-between"><span className="text-muted">{t('billing.subtotal')}</span><span className="tabular-nums">{formatINR(Number(po.subtotal))}</span></div>
            <div className="flex justify-between"><span className="text-muted">{t('erp.gst_input')}</span><span className="tabular-nums">{formatINR(Number(po.tax_total))}</span></div>
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold text-text"><span>{t('billing.total')}</span><span className="tabular-nums">{formatINR(Number(po.total))}</span></div>
          </Card>
          {po.notes && <Card className="p-5 text-sm whitespace-pre-line text-body">{po.notes}</Card>}
        </div>
      </div>

      {receive && <ReceiveDialog poId={po.id} items={items} onClose={() => setReceive(false)} />}
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={act.isPending}
        title={confirm === 'delete' ? t('erp.delete_po') : t('erp.cancel_po')} description={confirm === 'delete' ? t('erp.delete_po_body') : t('erp.cancel_po_body')}
        confirmLabel={confirm === 'delete' ? t('common.delete') : t('erp.cancel_po')}
        onConfirm={async () => {
          const what = confirm!;
          await run(() => act.mutateAsync({ id: po.id, action: what }), what === 'delete' ? t('crm.deleted') : t('erp.po_cancelled'));
          setConfirm(null);
          if (what === 'delete') nav(base, { replace: true });
        }} />
    </>
  );
}

function ReceiveDialog({ poId, items, onClose }: { poId: string; items: PurchaseOrderItemRow[]; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const act = usePoAction();
  const pending = items.filter((i) => Number(i.received_qty) < Number(i.quantity));
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(pending.map((i) => [i.id, String(Number(i.quantity) - Number(i.received_qty))])));
  const [err, setErr] = useState<string | null>(null);
  const { org } = useOrg();
  const batches = useOrgBusiness(org.id).data?.features?.batch_expiry === true;
  const [bat, setBat] = useState<Record<string, { b: string; e: string }>>({});
  const submit = async () => {
    setErr(null);
    const lines = pending.map((i) => ({ item_id: i.id, quantity: Number(vals[i.id] || 0), ...(batches ? { batch_no: bat[i.id]?.b?.trim() || null, expiry_date: bat[i.id]?.e || null } : {}) })).filter((l) => l.quantity > 0);
    if (lines.some((l) => 'batch_no' in l && l.batch_no && !/^[A-Za-z0-9._/-]{1,30}$/.test(l.batch_no))) { setErr(t('erp.batch.bad_no')); return; }
    if (lines.length === 0) { setErr(t('erp.receive_nothing')); return; }
    try { await act.mutateAsync({ id: poId, action: 'receive', lines }); toast.success(t('erp.goods_received')); onClose(); }
    catch (e) { setErr(errorMessage(e, t)); }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title={t('erp.receive_goods')} description={t('erp.receive_hint')}>
      <div className="grid gap-4">
        <Table>
          <thead><tr><Th>{t('erp.product')}</Th><Th className="text-right">{t('erp.pending')}</Th><Th className="w-32">{t('erp.receiving_now')}</Th>{batches && <><Th className="w-32">{t('erp.batch.no')}</Th><Th className="w-40">{t('erp.batch.expiry')}</Th></>}</tr></thead>
          <tbody>{pending.map((i) => {
            const left = Number(i.quantity) - Number(i.received_qty);
            return (
              <tr key={i.id}>
                <Td>{i.description}</Td><Td className="text-right tabular-nums">{qty(left)}</Td>
                <Td><Input aria-label={t('erp.receiving_now_for', { name: i.description })} type="number" step="any" min={0} max={left} className="h-9 px-2" value={vals[i.id] ?? ''} onChange={(e) => setVals((v) => ({ ...v, [i.id]: e.target.value }))} /></Td>
                {batches && <>
                  <Td><Input aria-label={t('erp.batch.no_for', { name: i.description })} className="h-9 px-2 uppercase" maxLength={30} value={bat[i.id]?.b ?? ''} onChange={(e) => setBat((b) => ({ ...b, [i.id]: { b: e.target.value, e: b[i.id]?.e ?? '' } }))} /></Td>
                  <Td><Input aria-label={t('erp.batch.expiry_for', { name: i.description })} type="date" className="h-9 px-2" value={bat[i.id]?.e ?? ''} onChange={(e) => setBat((b) => ({ ...b, [i.id]: { b: b[i.id]?.b ?? '', e: e.target.value } }))} /></Td>
                </>}
              </tr>
            );
          })}</tbody>
        </Table>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button onClick={submit} loading={act.isPending}>{t('erp.add_to_stock')}</Button>
        </div>
      </div>
    </Dialog>
  );
}
