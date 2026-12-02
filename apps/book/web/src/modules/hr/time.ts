/** Times are shown and entered in the workspace's timezone, whatever the device clock says. */
const parts = (d: Date, tz: string) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return { y: get('year'), mo: get('month'), d: get('day'), h: get('hour'), mi: get('minute') };
};

/** "2026-11-12" + "09:30" in Asia/Kolkata → "2026-11-12T04:00:00.000Z". */
export function zonedIso(date: string, time: string, tz: string): string {
  const guess = new Date(`${date}T${time}:00Z`);
  const p = parts(guess, tz);
  const offset = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi) - guess.getTime();
  return new Date(guess.getTime() - offset).toISOString();
}

/** ISO timestamp → "09:30" in the workspace timezone. */
export function zonedTime(iso: string | null | undefined, tz: string): string {
  if (!iso) return '';
  const p = parts(new Date(iso), tz);
  return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

/** ISO timestamp → "9:30 am" in the workspace timezone. */
export function clock(iso: string | null | undefined, tz: string): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-IN', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso));
}

/** Today's month as "yyyy-mm" in the workspace timezone. */
export function thisMonth(tz: string): string {
  const p = parts(new Date(), tz);
  return `${p.y}-${String(p.mo).padStart(2, '0')}`;
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/** Tomorrow as "yyyy-mm-dd" in the workspace timezone (default for new leave). */
export function tomorrow(tz: string): string {
  const p = parts(new Date(new Date().getTime() + 86_400_000), tz);
  return `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
