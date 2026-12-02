import { cn } from '@/components/ui';

/** `product` is the label after UXONIC: "Books", or the app name for a single-app plan ("CRM"). */
export function Logo({ className, inverted = false, showSuite = true, product = 'Books' }: { className?: string; inverted?: boolean; showSuite?: boolean; product?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <img src={inverted ? '/logo-mark-white.png' : '/logo-mark.png'} alt="" width={32} height={32} className="size-8 dark:hidden" />
      <img src="/logo-mark-white.png" alt="" width={32} height={32} className="hidden size-8 dark:block" />
      <span className={cn('font-display text-[15px] font-bold tracking-[0.12em]', inverted ? 'text-on-panel' : 'text-text')}>
        <span className="text-accent-ink dark:text-accent">U</span>XO<span className="text-accent-ink dark:text-accent">N</span>IC
      </span>
      {showSuite && <span className={cn('border-l pl-2 text-[10px] whitespace-nowrap font-semibold tracking-[0.1em] uppercase', inverted ? 'border-on-panel/25 text-on-panel/60' : 'border-border-strong text-muted')}>{product}</span>}
    </span>
  );
}
