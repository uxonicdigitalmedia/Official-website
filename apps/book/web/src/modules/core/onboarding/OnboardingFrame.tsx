import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Logo } from '@/app/layouts/Logo';
import { cn } from '@/components/ui';

const STEPS = ['onboarding.step_workspace', 'onboarding.step_business', 'onboarding.step_company', 'onboarding.step_team'] as const;

export function OnboardingFrame({ step, title, subtitle, children }: { step: 0 | 1 | 2 | 3; title: string; subtitle: string; children: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="min-h-dvh px-4 py-8 sm:px-8">
      <Link to="/" className="inline-block"><Logo /></Link>
      <div className="mx-auto mt-10 max-w-xl">
        <ol className="mb-8 flex items-center gap-2 text-[13px]" aria-label={t('onboarding.progress')}>
          {STEPS.map((k, i) => (
            <li key={k} className="flex flex-1 items-center gap-2" aria-current={i === step ? 'step' : undefined}>
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold',
                i < step ? 'bg-accent text-on-accent' : i === step ? 'bg-primary text-on-primary' : 'bg-surface-2 text-muted')}>
                {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn('hidden truncate sm:block', i === step ? 'font-semibold text-text' : 'text-muted')}>{t(k)}</span>
              {i < STEPS.length - 1 && <span aria-hidden className="h-px flex-1 bg-border" />}
            </li>
          ))}
        </ol>
        <h1 className="text-3xl">{title}</h1>
        <p className="mt-2 text-sm text-muted">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
    </div>
  );
}
