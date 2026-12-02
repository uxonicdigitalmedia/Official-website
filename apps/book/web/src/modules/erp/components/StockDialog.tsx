import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOrg } from '@/lib/org';
import { useOrgBusiness } from '@/lib/business';
import { useWatch } from 'react-hook-form';
import { STOCK_ACTIONS, stockSchema } from '@uxonic/shared';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Dialog, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { useRecordStock, useWarehouses } from '../api';
import { qty } from './badges';
import type { WarehouseRow } from '@/lib/database.types';

type Props = {
  product: { id: string; name: string; unit: string; purchase_price?: number };
  levels?: { warehouse_id: string; quantity: number }[];
  warehouseId?: string | undefined;
  onClose: () => void;
};

/** Stock in / out / physical count / godown transfer / opening stock — every change is a ledger entry. */
export function StockDialog(props: Props) {
  const wh = useWarehouses();
  if (!wh.data) return null;
  return <StockForm {...props} warehouses={wh.data} />;
}

function StockForm({ product, levels = [], warehouseId, onClose, warehouses }: Props & { warehouses: WarehouseRow[] }) {
  const { t } = useTranslation();
  const toast = useToast();
  const fe = useFieldError();
  const rec = useRecordStock();
  const [err, setErr] = useState<string | null>(null);
  const { org } = useOrg();
  const batches = useOrgBusiness(org.id).data?.features?.batch_expiry === true;
  const [batchNo, setBatchNo] = useState('');
  const [expiry, setExpiry] = useState('');
  const active = warehouses.filter((w) => w.is_active);
  const first = warehouseId ?? active.find((w) => w.is_default)?.id ?? active[0]?.id ?? '';
  const { register, handleSubmit, control, formState } = useZodForm(stockSchema, {
    defaultValues: { action: 'in', warehouseId: first, toWarehouseId: '', quantity: '' as unknown as number, unitCost: '', note: '' },
  });
  const action = useWatch({ control, name: 'action' });
  const from = useWatch({ control, name: 'warehouseId' });
  const onHand = Number(levels.find((l) => l.warehouse_id === from)?.quantity ?? 0);

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      if (batchNo && !/^[A-Za-z0-9._/-]{1,30}$/.test(batchNo.trim())) { setErr(t('erp.batch.bad_no')); return; }
      await rec.mutateAsync({ productId: product.id, warehouseId: v.warehouseId, action: v.action, quantity: v.quantity, note: v.note, toWarehouseId: v.toWarehouseId, unitCost: v.unitCost,
        ...(batches && (v.action === 'in' || v.action === 'opening') ? { batchNo: batchNo.trim() || undefined, expiryDate: expiry || undefined } : {}) });
      toast.success(t('erp.stock_saved'));
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });

  return (
    <Dialog open onClose={onClose} title={t('erp.update_stock')} description={product.name}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <Field label={t('erp.action')}>
          <Select {...register('action')}>{STOCK_ACTIONS.map((a) => <option key={a} value={a}>{t(`erp.actions.${a}`)}</option>)}</Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={action === 'transfer' ? t('erp.from_godown') : t('erp.godown')} error={fe(formState.errors.warehouseId)} hint={t('erp.on_hand', { qty: qty(onHand), unit: product.unit })}>
            <Select {...register('warehouseId')}>{active.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
          </Field>
          {action === 'transfer' && (
            <Field label={t('erp.to_godown')} error={fe(formState.errors.toWarehouseId)}>
              <Select {...register('toWarehouseId')}><option value="">{t('erp.choose_godown')}</option>{active.filter((w) => w.id !== from).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
            </Field>
          )}
          <Field label={action === 'count' ? t('erp.counted_qty') : t('erp.quantity')} error={fe(formState.errors.quantity)} hint={action === 'count' ? t('erp.count_hint') : undefined}>
            <Input type="number" step="any" min={0} inputMode="decimal" autoFocus {...register('quantity')} />
          </Field>
          {batches && (action === 'in' || action === 'opening') && (<>
            <Field label={t('erp.batch.no')} optional={t('common.optional')}><Input className="uppercase" maxLength={30} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} /></Field>
            <Field label={t('erp.batch.expiry')} optional={t('common.optional')}><Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>
          </>)}
          {(action === 'in' || action === 'opening') && (
            <Field label={t('erp.unit_cost')} optional={t('common.optional')} error={fe(formState.errors.unitCost)}>
              <Input type="number" step="0.01" min={0} placeholder={product.purchase_price ? String(product.purchase_price) : ''} {...register('unitCost')} />
            </Field>
          )}
        </div>
        <Field label={t('erp.reason')} optional={t('common.optional')}><Textarea rows={2} placeholder={t('erp.reason_placeholder')} {...register('note')} /></Field>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button type="submit" loading={formState.isSubmitting}>{t('erp.save_stock')}</Button>
        </div>
      </form>
    </Dialog>
  );
}
