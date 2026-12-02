import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Th } from './Table';

export function SortHeader<K extends string>({ label, field, sort, dir, onSort, className }: {
  label: string; field: K; sort: K; dir: 'asc' | 'desc'; onSort: (f: K) => void; className?: string;
}) {
  const active = sort === field;
  const Icon = !active ? ArrowUpDown : dir === 'asc' ? ArrowUp : ArrowDown;
  return (
    <Th className={className} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(field)} className="inline-flex items-center gap-1 hover:text-text">
        {label}
        <Icon className="size-3" aria-hidden />
      </button>
    </Th>
  );
}
