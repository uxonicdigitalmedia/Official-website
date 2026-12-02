/** Indian formats: ₹1,00,000 · 10 Nov 2026 · Asia/Kolkata by default. */
const inrFormatters = new Map<number, Intl.NumberFormat>();

export function formatINR(amount: number, fractionDigits = 2): string {
  let f = inrFormatters.get(fractionDigits);
  if (!f) {
    f = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    inrFormatters.set(fractionDigits, f);
  }
  return f.format(amount);
}

/** Paise (integer) → rupees string, e.g. 79900 → "₹799". */
export function formatPaise(paise: number): string {
  const rupees = paise / 100;
  return formatINR(rupees, Number.isInteger(rupees) ? 0 : 2);
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en-IN').format(n);
}

export function formatDate(value: string | Date | null | undefined, timeZone = 'Asia/Kolkata'): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined, timeZone = 'Asia/Kolkata'): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '—';
  const date = formatDate(d, timeZone);
  const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(d);
  return `${date}, ${time}`;
}

/** Whole days from now until `value` (never negative). */
export function daysUntil(value: string | null | undefined, now: Date = new Date()): number {
  if (!value) return 0;
  const ms = new Date(value).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** ISO → value for <input type="datetime-local"> in the browser's local time. */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Compact rupees for dashboards: 840000 → "₹8.4L", 12500000 → "₹1.25Cr". */
export function formatINRShort(amount: number): string {
  const a = Math.abs(amount);
  const sign = amount < 0 ? '−' : '';
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7)}Cr`;
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5)}L`;
  if (a >= 1e3) return `${sign}₹${trim(a / 1e3)}K`;
  return `${sign}₹${Math.round(a)}`;
}
function trim(n: number): string {
  return n >= 100 ? String(Math.round(n)) : n.toFixed(n >= 10 ? 1 : 2).replace(/\.?0+$/, '');
}

/** "in 2 hours", "3 days ago" (en-IN). */
export function formatRelative(value: string | null | undefined, now: Date = new Date()): string {
  if (!value) return '—';
  const diff = new Date(value).getTime() - now.getTime();
  const rtf = new Intl.RelativeTimeFormat('en-IN', { numeric: 'auto' });
  const abs = Math.abs(diff);
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), 'minute');
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), 'hour');
  return rtf.format(Math.round(diff / 86_400_000), 'day');
}
