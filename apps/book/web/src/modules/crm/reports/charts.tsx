import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatINRShort, formatNumber } from '@/lib/format';

/** Chart colours come from the design tokens (CSS variables), never hard-coded. */
const SERIES = ['var(--brand)', 'var(--brand-muted)', 'var(--accent-ink)', 'var(--warning)', 'var(--success)', 'var(--danger)', 'var(--text-muted)'];

const axis = { stroke: 'var(--text-muted)', fontSize: 12, tickLine: false, axisLine: false } as const;
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, color: 'var(--text)', fontSize: 12 };

export function HBarChart({ data, money = false, label }: { data: { name: string; value: number }[]; money?: boolean; label: string }) {
  const fmt = (v: number) => (money ? formatINRShort(v) : formatNumber(v));
  return (
    <figure aria-label={label} className="m-0">
      <ResponsiveContainer width="100%" height={Math.max(160, data.length * 34 + 20)}>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke="var(--border)" />
          <XAxis type="number" {...axis} tickFormatter={fmt} allowDecimals={false} />
          <YAxis type="category" dataKey="name" {...axis} width={110} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} formatter={(v) => fmt(Number(v))} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={18}>
            {data.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{data.map((d) => `${d.name}: ${fmt(d.value)}`).join(', ')}</figcaption>
    </figure>
  );
}

export function WonLostChart({ data, label, wonLabel, lostLabel }: { data: { month: string; won: number; lost: number }[]; label: string; wonLabel: string; lostLabel: string }) {
  return (
    <figure aria-label={label} className="m-0">
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="month" {...axis} />
          <YAxis {...axis} tickFormatter={(v) => formatINRShort(Number(v))} width={56} />
          <Tooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} formatter={(v) => formatINRShort(Number(v))} />
          <Bar name={wonLabel} dataKey="won" fill="var(--brand)" radius={[6, 6, 0, 0]} barSize={22} />
          <Bar name={lostLabel} dataKey="lost" fill="var(--brand-muted)" radius={[6, 6, 0, 0]} barSize={22} />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{data.map((d) => `${d.month}: ${wonLabel} ${formatINRShort(d.won)}, ${lostLabel} ${formatINRShort(d.lost)}`).join('; ')}</figcaption>
    </figure>
  );
}
