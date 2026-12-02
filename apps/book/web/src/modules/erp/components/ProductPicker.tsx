import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Combobox } from '@/components/ui';
import type { ProductRow } from '@/lib/database.types';
import { useProductOptions } from '../api';

/** Search products by name, SKU or an exact barcode (a USB scanner types the code + Enter). */
export function ProductPicker({ value, label, onChange, id, disabled, invalid }: {
  value: string | undefined; label?: string | undefined; onChange: (p: ProductRow | undefined) => void; id?: string; disabled?: boolean; invalid?: boolean;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const opts = useProductOptions(q);
  const rows = opts.data ?? [];
  return (
    <Combobox value={value} selectedLabel={label} onSearch={setQ} loading={opts.isFetching} placeholder={t('erp.search_products')}
      options={rows.map((p) => ({ value: p.id, label: p.name, hint: [p.sku, p.unit].filter(Boolean).join(' · ') }))}
      onChange={(v) => onChange(v ? rows.find((p) => p.id === v) : undefined)} {...(id ? { id } : {})} {...(disabled ? { disabled } : {})} {...(invalid ? { 'aria-invalid': true } : {})} />
  );
}

/** Line labels are keyed by row index — shift them down when a row is removed. */
export const dropIndex = (i: number) => (l: Record<number, string>) =>
  Object.fromEntries(Object.entries(l).flatMap(([k, v]) => (Number(k) === i ? [] : [[Number(k) > i ? Number(k) - 1 : Number(k), v]])));
