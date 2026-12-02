import { NavLink } from 'react-router';
import { cn } from './cn';

/** Route-driven tabs (each tab is a link, so it works with back/forward and deep links). */
export function NavTabs({ items, label }: { items: { to: string; label: string; end?: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="-mx-1 mb-6 flex gap-1 overflow-x-auto border-b border-border px-1">
      {items.map((it) => (
        <NavLink
          key={it.to}
          to={it.to}
          end={it.end}
          className={({ isActive }) =>
            cn('-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
              isActive ? 'border-brand text-text' : 'border-transparent text-muted hover:text-text')
          }
        >
          {it.label}
        </NavLink>
      ))}
    </nav>
  );
}
