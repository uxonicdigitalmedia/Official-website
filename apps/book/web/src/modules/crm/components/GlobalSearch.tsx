import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Building2, BookUser, Search, UserPlus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { cn } from '@/components/ui';
import { useCrmSearch } from '../api';

const ICON = { lead: UserPlus, contact: BookUser, company: Building2 } as const;

/** Top-bar search across leads, contacts and companies. "/" focuses it. */
export default function GlobalSearch() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const res = useCrmSearch(q);
  const items = q.trim().length >= 2 ? res.data ?? [] : [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) { e.preventDefault(); input.current?.focus(); }
    };
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDoc);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDoc); };
  }, []);

  const go = (i: number) => {
    const it = items[i];
    if (!it) return;
    const path = it.kind === 'lead' ? 'leads' : it.kind === 'contact' ? 'contacts' : 'companies';
    nav(`/${org.slug}/crm/${path}/${it.id}`);
    setOpen(false); setQ(''); input.current?.blur();
  };

  return (
    <div ref={wrap} className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        ref={input}
        type="search"
        role="combobox"
        aria-expanded={open && q.trim().length >= 2}
        aria-controls={listId}
        aria-label={t('crm.global_search')}
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        placeholder={t('crm.global_search_placeholder')}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') { e.preventDefault(); go(active); }
          if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
        }}
        className="h-10 w-full rounded-full border border-border bg-surface pr-4 pl-9 text-sm text-text placeholder:text-muted focus:border-brand focus:ring-4 focus:ring-ring/40 focus:outline-none"
      />
      {open && q.trim().length >= 2 && (
        <ul id={listId} role="listbox" className="absolute z-50 mt-2 max-h-96 w-full overflow-y-auto rounded-lg border border-border bg-surface p-1.5 shadow-md">
          {res.isFetching && items.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t('common.loading')}</li>}
          {!res.isFetching && items.length === 0 && <li className="px-3 py-2 text-sm text-muted">{t('common.no_matches')}</li>}
          {items.map((it, i) => {
            const Icon = ICON[it.kind];
            return (
              <li key={`${it.kind}-${it.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); go(i); }} onMouseEnter={() => setActive(i)}
                className={cn('flex cursor-pointer items-center gap-3 rounded-md px-3 py-2', i === active && 'bg-surface-2')}>
                <Icon className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-text">{it.title}</span>
                  {it.subtitle && <span className="block truncate text-xs text-muted">{it.subtitle}</span>}
                </span>
                <span className="text-[11px] text-muted">{t(`crm.kind.${it.kind}`)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
