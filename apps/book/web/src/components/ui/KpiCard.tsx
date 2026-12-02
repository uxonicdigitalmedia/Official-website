import type { LucideIcon } from 'lucide-react';
import { Card } from './Card';

export function KpiCard({ label, value, hint, icon: Icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: LucideIcon }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] text-muted">{label}</span>
        {Icon && <Icon className="size-4 text-muted" aria-hidden />}
      </div>
      <div className="mt-2 font-display text-2xl font-semibold tracking-tight text-text">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}
