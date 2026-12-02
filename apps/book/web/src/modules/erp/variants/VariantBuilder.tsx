import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';
import { Button, Input, cn } from '@/components/ui';
import type { NewVariant } from '../api';

const SIZE_SETS = [['S', 'M', 'L', 'XL', 'XXL'], ['28', '30', '32', '34', '36', '38'], ['6', '7', '8', '9', '10'], ['Free size']];
const COLOURS = ['Black', 'White', 'Blue', 'Navy', 'Red', 'Grey', 'Green', 'Pink'];
type Row = { key: string; size: string; colour: string; price: string; mrp: string; qty: string; on: boolean };
const keyOf = (size: string, colour: string) => `${size.toLowerCase()}|${colour.toLowerCase()}`;

function Chips({ label, values, onChange, presets }: { label: string; values: string[]; onChange: (v: string[]) => void; presets: string[][] }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const add = (...list: string[]) => {
    const next = [...values];
    for (const v of list) {
      const x = v.trim().slice(0, 30);
      if (x && !next.some((y) => y.toLowerCase() === x.toLowerCase())) next.push(x);
    }
    if (next.length !== values.length) onChange(next);
  };
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium text-text">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-on-primary">
            {v}<button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={t('erp.v.remove', { v })}><X className="size-3" aria-hidden /></button>
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('erp.v.type_add')} className="h-8 w-32 text-sm"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(text); setText(''); } }} aria-label={label} />
          <Button size="sm" variant="ghost" onClick={() => { add(text); setText(''); }} aria-label={t('erp.v.add')}><Plus className="size-4" aria-hidden /></Button>
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {presets.map((set) => (
          <button key={set.join()} type="button" onClick={() => add(...set)} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted hover:border-border-strong hover:text-text">
            + {set.join(' ')}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Sizes × colours → one row per variant with its price, MRP and opening stock. */
export function VariantBuilder({ price, mrp, existing = [], showMrp, onChange }: {
  price: number; mrp: number | null; existing?: { size?: string; colour?: string }[]; showMrp: boolean; onChange: (v: NewVariant[]) => void;
}) {
  const { t } = useTranslation();
  const [sizes, setSizes] = useState<string[]>([]);
  const [colours, setColours] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, Partial<Row>>>({});
  // Keyed by content, not array identity, so a parent re-render doesn't loop through onChange.
  const takenKey = existing.map((a) => keyOf(a.size ?? '', a.colour ?? '')).sort().join('\n');
  const taken = useMemo(() => new Set(takenKey ? takenKey.split('\n') : []), [takenKey]);

  const rows: Row[] = useMemo(() => {
    const s = sizes.length ? sizes : [''];
    const c = colours.length ? colours : [''];
    if (!sizes.length && !colours.length) return [];
    return s.flatMap((size) => c.map((colour) => {
      const key = keyOf(size, colour);
      return { key, size, colour, price: String(price || ''), mrp: mrp != null ? String(mrp) : '', qty: '', on: !taken.has(key), ...edits[key] };
    }));
  }, [sizes, colours, edits, price, mrp, taken]);

  useEffect(() => {
    onChange(rows.filter((r) => r.on && !taken.has(r.key)).map((r) => ({
      attrs: { ...(r.size ? { size: r.size } : {}), ...(r.colour ? { colour: r.colour } : {}) },
      ...(r.price !== '' ? { sale_price: Number(r.price) } : {}),
      ...(showMrp && r.mrp !== '' ? { mrp: Number(r.mrp) } : {}),
      ...(r.qty !== '' && Number(r.qty) > 0 ? { opening_qty: Number(r.qty) } : {}),
    })));
  }, [rows, taken, showMrp, onChange]);

  const set = (key: string, patch: Partial<Row>) => setEdits((e) => ({ ...e, [key]: { ...e[key], ...patch } }));
  const cell = 'h-8 px-2 text-sm';
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Chips label={t('erp.v.sizes')} values={sizes} onChange={setSizes} presets={SIZE_SETS} />
        <Chips label={t('erp.v.colours')} values={colours} onChange={setColours} presets={[COLOURS.slice(0, 4), COLOURS.slice(4)]} />
      </div>
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[480px] text-sm">
            <thead><tr className="bg-surface-2 text-left text-xs text-muted">
              <th className="w-8 px-2 py-2" /><th className="px-2 py-2 font-medium">{t('erp.v.variant')}</th>
              <th className="w-28 px-2 py-2 font-medium">{t('erp.f.sale_price')}</th>
              {showMrp && <th className="w-28 px-2 py-2 font-medium">MRP</th>}
              <th className="w-24 px-2 py-2 font-medium">{t('erp.v.opening')}</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const exists = taken.has(r.key);
                const label = [r.size, r.colour].filter(Boolean).join(' / ');
                return (
                  <tr key={r.key} className={cn('border-t border-border', (!r.on || exists) && 'opacity-50')}>
                    <td className="px-2 py-1.5"><input type="checkbox" checked={r.on && !exists} disabled={exists} onChange={(e) => set(r.key, { on: e.target.checked })} aria-label={t('erp.v.include', { v: label })} /></td>
                    <td className="px-2 py-1.5 font-medium text-text">{label}{exists && <span className="ml-2 text-xs text-muted">{t('erp.v.exists')}</span>}</td>
                    <td className="px-2 py-1.5"><Input type="number" min={0} step="0.01" className={cell} value={r.price} onChange={(e) => set(r.key, { price: e.target.value })} aria-label={t('erp.v.price_for', { v: label })} disabled={exists} /></td>
                    {showMrp && <td className="px-2 py-1.5"><Input type="number" min={0} step="0.01" className={cell} value={r.mrp} onChange={(e) => set(r.key, { mrp: e.target.value })} aria-label={t('erp.v.mrp_for', { v: label })} disabled={exists} /></td>}
                    <td className="px-2 py-1.5"><Input type="number" min={0} step="any" className={cell} value={r.qty} placeholder="0" onChange={(e) => set(r.key, { qty: e.target.value })} aria-label={t('erp.v.qty_for', { v: label })} disabled={exists} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">{t('erp.v.hint')}</p>
    </div>
  );
}
