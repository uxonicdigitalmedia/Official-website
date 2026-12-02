import { useState } from 'react';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui';

/** Applies on Enter or blur (a barcode scanner types the code and presses Enter). */
export function SearchBox({ value, onSearch, label }: { value: string; onSearch: (q: string) => void; label: string }) {
  const [v, setV] = useState(value);
  return (
    <form className="relative min-w-56 flex-1" role="search" onSubmit={(e) => { e.preventDefault(); onSearch(v.trim()); }}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <Input type="search" aria-label={label} placeholder={label} value={v} className="h-10 pl-9"
        onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onSearch(v.trim())} />
    </form>
  );
}
