import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWatch } from 'react-hook-form';
import { GST_RATES, UNITS, productSchema } from '@uxonic/shared';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import type { ProductRow } from '@/lib/database.types';
import { Button, Dialog, Field, Input, Select, Switch, Textarea, useToast } from '@/components/ui';
import { useAddVariants, useCategories, useSaveProduct, type NewVariant } from '../api';
import { VariantBuilder } from '../variants/VariantBuilder';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { useOrgBusiness } from '@/lib/business';

export function ProductDialog({ product, onClose, onSaved }: { product: ProductRow | null; onClose: () => void; onSaved?: (p: ProductRow) => void }) {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const features = useOrgBusiness(org.id).data?.features ?? {};
  const [genBusy, setGenBusy] = useState(false);
  const addVariants = useAddVariants();
  const [withVariants, setWithVariants] = useState(false);
  const [variants, setVariants] = useState<NewVariant[]>([]);
  const showMrp = features.mrp === true || product?.mrp != null;
  const toast = useToast();
  const fe = useFieldError();
  const cats = useCategories();
  const save = useSaveProduct();
  const [err, setErr] = useState<string | null>(null);
  const editable = writable && can('erp.products.manage');
  const { register, handleSubmit, control, setValue, formState } = useZodForm(productSchema, {
    defaultValues: {
      type: product?.type ?? (features.track_stock === false ? 'service' : 'goods'), name: product?.name ?? '', sku: product?.sku ?? '', barcode: product?.barcode ?? '',
      categoryId: product?.category_id ?? '', unit: product?.unit ?? 'pcs', hsnSac: product?.hsn_sac ?? '',
      taxRate: product ? Number(product.tax_rate) : 18, salePrice: product ? Number(product.sale_price) : ('' as unknown as number),
      purchasePrice: product ? Number(product.purchase_price) : 0, trackStock: product?.track_stock ?? (features.track_stock !== false),
      reorderLevel: product ? Number(product.reorder_level) : 0, description: product?.description ?? '',
      mrp: product?.mrp != null ? Number(product.mrp) : ('' as unknown as number),
      purchaseUnit: product?.purchase_unit ?? '', unitsPerPurchase: product?.units_per_purchase != null ? Number(product.units_per_purchase) : ('' as unknown as number),
    },
  });
  const type = useWatch({ control, name: 'type' });
  const track = useWatch({ control, name: 'trackStock' });
  const salePrice = useWatch({ control, name: 'salePrice' });
  const unitValue = useWatch({ control, name: 'unit' });
  const mrpValue = useWatch({ control, name: 'mrp' });
  const variantsMode = !product && type === 'goods' && features.variants === true && withVariants;

  const generateBarcode = async () => {
    setGenBusy(true);
    try { setValue('barcode', unwrap(await supabase.rpc('next_barcode', { p_org: org.id })) as string, { shouldDirty: true, shouldValidate: true }); }
    catch (e) { setErr(errorMessage(e, t)); } finally { setGenBusy(false); }
  };

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    try {
      // Auto barcode: goods saved without one get the next in-store barcode
      if (variantsMode && variants.length === 0) { setErr(t('erp.v.none_chosen')); return; }
      if (!variantsMode && !v.barcode && v.type === 'goods' && features.auto_barcode && !product?.barcode && !product?.has_variants) {
        v.barcode = unwrap(await supabase.rpc('next_barcode', { p_org: org.id })) as string;
      }
      const p = await save.mutateAsync({
        id: product?.id,
        values: {
          type: v.type, name: v.name, sku: v.sku ?? null, barcode: v.barcode ?? null, category_id: v.categoryId ?? null, unit: v.unit,
          hsn_sac: v.hsnSac ?? null, tax_rate: v.taxRate, sale_price: v.salePrice, purchase_price: v.purchasePrice,
          track_stock: v.type === 'goods' && v.trackStock && !variantsMode && !product?.has_variants, reorder_level: v.reorderLevel, description: v.description ?? null,
          mrp: v.mrp ?? null,
          purchase_unit: v.purchaseUnit && v.unitsPerPurchase ? v.purchaseUnit : null, units_per_purchase: v.purchaseUnit && v.unitsPerPurchase ? v.unitsPerPurchase : null,
        },
      });
      if (variantsMode) await addVariants.mutateAsync({ parentId: p.id, variants });
      toast.success(product ? t('common.saved') : t('erp.product_added'));
      onSaved?.(p);
      onClose();
    } catch (e) { setErr(errorMessage(e, t)); }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={product ? product.name : t('erp.new_product')}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <fieldset disabled={!editable} className="grid gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('erp.f.type')}>
              <Select {...register('type', { onChange: (e) => { if (e.target.value === 'service') setValue('trackStock', false); } })}>
                <option value="goods">{t('erp.types.goods')}</option><option value="service">{t('erp.types.service')}</option>
              </Select>
            </Field>
            <Field label={t('erp.f.name')} error={fe(formState.errors.name)}><Input autoFocus {...register('name')} /></Field>
            <Field label={t('erp.f.sku')} optional={t('common.optional')} error={fe(formState.errors.sku)}><Input className="uppercase" {...register('sku')} /></Field>
            {!variantsMode && !product?.has_variants && <Field label={t('erp.f.barcode')} optional={t('common.optional')} error={fe(formState.errors.barcode)} hint={features.auto_barcode ? t('erp.barcode_auto_hint') : t('erp.barcode_hint')}>
              <div className="flex gap-2">
                <Input inputMode="numeric" className="min-w-0 flex-1" {...register('barcode')} />
                {features.auto_barcode && editable && <Button variant="secondary" onClick={generateBarcode} loading={genBusy}>{t('erp.generate')}</Button>}
              </div>
            </Field>}
            <Field label={t('erp.f.category')} optional={t('common.optional')}>
              <Select {...register('categoryId')}><option value="">{t('erp.no_category')}</option>{(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
            </Field>
            <Field label={t('billing.unit')} error={fe(formState.errors.unit)} hint={features.loose_weight ? t('erp.loose_hint') : undefined}><Input list="erp-units" {...register('unit')} /></Field>
            <Field label={t('billing.hsn')} optional={t('common.optional')} error={fe(formState.errors.hsnSac)}><Input inputMode="numeric" maxLength={8} {...register('hsnSac')} /></Field>
            <Field label={t('billing.gst')}><Select {...register('taxRate')}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
            <Field label={t('erp.f.sale_price')} error={fe(formState.errors.salePrice)} hint={t('erp.before_tax')}><Input type="number" step="0.01" min={0} {...register('salePrice')} /></Field>
            <Field label={t('erp.f.purchase_price')} error={fe(formState.errors.purchasePrice)} hint={t('erp.before_tax')}><Input type="number" step="0.01" min={0} {...register('purchasePrice')} /></Field>
            {features.unit_conversion && type === 'goods' && !variantsMode && <>
              <Field label={t('erp.conv.purchase_unit')} optional={t('common.optional')} hint={t('erp.conv.purchase_unit_hint')}><Input list="erp-units" maxLength={12} {...register('purchaseUnit')} /></Field>
              <Field label={t('erp.conv.per', { unit: unitValue || 'pcs' })} optional={t('common.optional')} error={fe(formState.errors.unitsPerPurchase)}><Input type="number" step="any" min={0} {...register('unitsPerPurchase')} /></Field>
            </>}
            {showMrp && <Field label="MRP" optional={t('common.optional')} error={fe(formState.errors.mrp)} hint={t('erp.mrp_hint')}><Input type="number" step="0.01" min={0} {...register('mrp')} /></Field>}
          </div>
          {!product && type === 'goods' && features.variants === true && (
            <div className="grid gap-4 rounded-lg border border-border p-4">
              <Switch label={t('erp.v.has_variants')} checked={withVariants} onChange={(e) => setWithVariants(e.currentTarget.checked)} />
              {withVariants && <VariantBuilder price={Number(salePrice) || 0} mrp={mrpValue === undefined || (mrpValue as unknown) === '' ? null : Number(mrpValue)} showMrp={showMrp} onChange={setVariants} />}
            </div>
          )}
          {type === 'goods' && !variantsMode && !product?.has_variants && (
            <div className="grid grid-cols-1 items-end gap-4 rounded-lg border border-border p-4 sm:grid-cols-2">
              <Switch label={t('erp.f.track_stock')} {...register('trackStock')} />
              {track && <Field label={t('erp.f.reorder_level')} error={fe(formState.errors.reorderLevel)} hint={t('erp.reorder_hint')}><Input type="number" step="any" min={0} {...register('reorderLevel')} /></Field>}
            </div>
          )}
          <Field label={t('erp.f.description')} optional={t('common.optional')}><Textarea rows={2} {...register('description')} /></Field>
          <datalist id="erp-units">{[...new Set([...UNITS, 'box', 'ltr', 'ml', 'g', 'm', 'pair', 'dozen', 'strip', 'carton'])].map((u) => <option key={u} value={u} />)}</datalist>
        </fieldset>
        {!product && track && type === 'goods' && !variantsMode && <p className="text-xs text-muted">{t('erp.opening_after_save')}</p>}
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{editable ? t('common.cancel') : t('common.close')}</Button>
          {editable && <Button type="submit" loading={formState.isSubmitting}>{product ? t('common.save') : t('erp.add_product')}</Button>}
        </div>
      </form>
    </Dialog>
  );
}
