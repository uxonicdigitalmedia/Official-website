import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronsUpDown, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';

export type ComboOption = { value: string; label: string; hint?: string | null };

/**
 * Searchable single-select (ARIA combobox pattern).
 * Options can come from the server: pass `onSearch` and update `options` as the user types.
 */
export function Combobox({
  value, selectedLabel, options, onChange, onSearch, placeholder, id, disabled, loading, 'aria-invalid': invalid, 'aria-describedby': describedBy,
}: {
  value: string | undefined;
  selectedLabel?: string | undefined;
  options: ComboOption[];
  onChange: (value: string | undefined, option?: ComboOption) => void;
  onSearch?: (q: string) => void;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  loading?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const filtered = onSearch ? options : options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  const label = selectedLabel ?? options.find((o) => o.value === value)?.label ?? '';

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const choose = (o: ComboOption) => { onChange(o.value, o); setOpen(false); setQ(''); };

  return (
    <div ref={wrap} className="relative">
      <div className={cn('flex h-11 items-center rounded-md border border-border bg-surface focus-within:border-brand focus-within:ring-4 focus-within:ring-ring/40',
        invalid && 'border-danger', disabled && 'opacity-60')}>
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          aria-activedescendant={open && filtered[active] ? `${listId}-${active}` : undefined}
          disabled={disabled}
          className="h-full min-w-0 flex-1 bg-transparent px-3.5 text-sm text-text placeholder:text-muted focus:outline-none"
          placeholder={label || placeholder}
          value={open ? q : label}
          onFocus={() => { setOpen(true); setQ(''); onSearch?.(''); }}
          onChange={(e) => { setQ(e.target.value); setActive(0); onSearch?.(e.target.value); setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, filtered.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            if (e.key === 'Enter' && open && filtered[active]) { e.preventDefault(); choose(filtered[active]!); }
            if (e.key === 'Escape') setOpen(false);
          }}
        />
        {value && !disabled ? (
          <button type="button" className="px-2 text-muted hover:text-text" onClick={() => onChange(undefined)} aria-label={t('common.clear')}>
            <X className="size-4" aria-hidden />
          </button>
        ) : (
          <ChevronsUpDown className="mr-3 size-4 text-muted" aria-hidden />
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-surface p-1 shadow-md">
          {loading && filtered.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t('common.loading')}</li>}
          {!loading && filtered.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t('common.no_matches')}</li>}
          {filtered.map((o, i) => (
            <li
              key={o.value}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={o.value === value}
              onMouseDown={(e) => { e.preventDefault(); choose(o); }}
              onMouseEnter={() => setActive(i)}
              className={cn('flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm', i === active ? 'bg-surface-2' : '', 'text-text')}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{o.label}</span>
                {o.hint && <span className="block truncate text-xs text-muted">{o.hint}</span>}
              </span>
              {o.value === value && <Check className="size-4 text-brand" aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
