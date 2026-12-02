import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

type Item = { label: ReactNode; onSelect: () => void; danger?: boolean; icon?: ReactNode; disabled?: boolean } | 'separator';

/** Small accessible menu: click/Enter opens, arrows move, Esc closes, click outside closes. */
export function DropdownMenu({ trigger, items, align = 'end', label }: { trigger: (p: { open: boolean; props: Record<string, unknown> }) => ReactNode; items: Item[]; align?: 'start' | 'end'; label: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    const first = wrap.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])');
    first?.focus();
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const els = Array.from(wrap.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ?? []);
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') { setOpen(false); (wrap.current?.querySelector('[aria-haspopup]') as HTMLElement | null)?.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length]?.focus(); }
  };

  return (
    <div ref={wrap} className="relative" onKeyDown={onKeyDown}>
      {trigger({ open, props: { 'aria-haspopup': 'menu', 'aria-expanded': open, 'aria-controls': id, onClick: () => setOpen((o) => !o) } })}
      {open && (
        <div id={id} role="menu" aria-label={label} className={cn('absolute z-40 mt-2 min-w-52 rounded-lg border border-border bg-surface p-1.5 shadow-md', align === 'end' ? 'right-0' : 'left-0')}>
          {items.map((it, i) =>
            it === 'separator' ? (
              <div key={i} role="separator" className="my-1 h-px bg-border" />
            ) : (
              <button
                key={i}
                role="menuitem"
                type="button"
                disabled={it.disabled}
                onClick={() => { setOpen(false); it.onSelect(); }}
                className={cn('flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-surface-2 focus:bg-surface-2 focus:outline-none disabled:opacity-50', it.danger ? 'text-danger' : 'text-text')}
              >
                {it.icon}
                {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
