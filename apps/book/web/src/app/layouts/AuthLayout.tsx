import { Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Logo } from './Logo';

export function AuthLayout() {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-panel p-12 text-on-panel/70 lg:flex lg:flex-col">
        <div aria-hidden className="pointer-events-none absolute -top-40 -left-40 size-[520px] rounded-full bg-panel-glow blur-3xl" />
        <Logo inverted />
        <div className="relative mt-auto max-w-md">
          <h1 className="font-display text-5xl leading-[1.02] font-semibold tracking-tight text-on-panel">
            {t('auth.panel_title_1')} <span className="text-panel-accent">{t('auth.panel_title_2')}</span>
          </h1>
          <ul className="mt-8 grid gap-3 text-[15px]">
            {(['auth.panel_point_1', 'auth.panel_point_2', 'auth.panel_point_3'] as const).map((k) => (
              <li key={k} className="flex items-center gap-3">
                <span className="grid size-6 place-items-center rounded-full bg-panel-accent text-panel"><Check className="size-3.5" aria-hidden /></span>
                {t(k)}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-on-panel/40">© {new Date().getFullYear()} UXONIC Digital Solutions · Trichy, Tamil Nadu</p>
      </aside>
      <main className="flex min-h-dvh flex-col px-4 py-8 sm:px-8">
        <div className="lg:hidden"><Logo /></div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <h1 className="text-3xl">{title}</h1>
      {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}
