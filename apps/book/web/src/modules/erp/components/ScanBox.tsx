import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, ScanLine } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatINR } from '@/lib/format';
import type { ProductRow } from '@/lib/database.types';
import { Button, Input, Spinner, cn, useToast } from '@/components/ui';
import { findProductByCode, useProductOptions } from '../api';
import { CameraScanner } from './CameraScanner';

/**
 * Scan or search to add a product: a USB/Bluetooth scanner types the code + Enter, the camera
 * button reads it with the phone, or type part of a barcode / name and pick from the list.
 */
export function ScanBox({ onPick, className }: { onPick: (p: ProductRow) => void; className?: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [camera, setCamera] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { const id = setTimeout(() => setQ(text.trim()), 200); return () => clearTimeout(id); }, [text]);
  const opts = useProductOptions(q.length >= 2 ? q : '');
  const rows = q.length >= 2 ? (opts.data ?? []).slice(0, 8) : [];

  const pick = (p: ProductRow) => { onPick(p); setText(''); setQ(''); setOpen(false); input.current?.focus(); };
  const byCode = async (code: string) => {
    setBusy(true);
    try {
      const p = await findProductByCode(org.id, code);
      if (p) pick(p); else { toast.error(t('billing.scan_not_found', { code })); setText(''); }
    } catch (e) { toast.error(errorMessage(e, t)); } finally { setBusy(false); }
  };
  const onEnter = () => {
    const code = text.trim();
    if (!code) return;
    // An exact barcode / SKU wins (that's what a scanner sends); else the highlighted suggestion.
    const exact = rows.find((p) => p.barcode === code || p.sku?.toLowerCase() === code.toLowerCase());
    if (exact) pick(exact);
    else if (open && rows[active] && q === code) pick(rows[active]!);
    else void byCode(code);
  };

  return (
    <div className={cn('relative', className)}>
      <div className="flex items-center gap-1.5">
        <span className="relative flex-1">
          <ScanLine className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input ref={input} value={text} disabled={busy} className="h-9 w-full pl-8 text-sm" placeholder={t('billing.scan_placeholder')} aria-label={t('billing.scan_placeholder')}
            role="combobox" aria-expanded={open && rows.length > 0} aria-autocomplete="list" aria-controls="scanbox-list" autoComplete="off"
            onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
            onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
              else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === 'Escape') setOpen(false);
            }} />
          {(busy || (opts.isFetching && q.length >= 2)) && <Spinner className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2" />}
        </span>
        <Button variant="secondary" size="icon" className="size-9 shrink-0" onClick={() => setCamera(true)} aria-label={t('erp.cam.open')} title={t('erp.cam.open')}><Camera className="size-4" aria-hidden /></Button>
      </div>
      {open && rows.length > 0 && (
        <ul id="scanbox-list" role="listbox" className="absolute top-full right-0 left-0 z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border bg-surface py-1 shadow-lg">
          {rows.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm', i === active && 'bg-surface-2')}>
              <span className="min-w-0"><span className="block truncate font-medium text-text">{p.name}</span><span className="block font-mono text-xs text-muted">{p.barcode ?? p.sku ?? ''}</span></span>
              <span className="shrink-0 tabular-nums text-text">{formatINR(Number(p.sale_price))}</span>
            </li>
          ))}
        </ul>
      )}
      {camera && <CameraScanner onClose={() => setCamera(false)} onDetected={(code) => { setCamera(false); void byCode(code); }} />}
    </div>
  );
}
