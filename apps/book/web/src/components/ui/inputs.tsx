import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn';

/** Full width unless the caller sets its own width (w-40, w-48, …). */
const width = (className?: string) => (/(^|\s)(w|max-w)-/.test(className ?? '') ? '' : 'w-full');

const base =
  'rounded-md border border-border bg-surface text-text placeholder:text-muted transition-[border-color,box-shadow] ' +
  'focus:border-brand focus:outline-none focus:ring-4 focus:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60 ' +
  'aria-[invalid=true]:border-danger';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(base, width(className), 'h-11 px-3.5 text-sm', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 4, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(base, width(className), 'px-3.5 py-2.5 text-sm', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        base,
        width(className),
        'h-11 appearance-none bg-[length:10px] bg-[right_14px_center] bg-no-repeat pr-9 pl-3.5 text-sm',
        "bg-[url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%2385858f' stroke-width='1.5'/%3E%3C/svg%3E\")]",
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
});

type CheckProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode };

export const Checkbox = forwardRef<HTMLInputElement, CheckProps>(function Checkbox({ label, className, ...rest }, ref) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2.5 text-sm text-text', className)}>
      <input ref={ref} type="checkbox" className="size-4 rounded border-border-strong accent-[var(--brand)]" {...rest} />
      {label}
    </label>
  );
});

export const Switch = forwardRef<HTMLInputElement, CheckProps>(function Switch({ label, className, ...rest }, ref) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-3 text-sm text-text', className)}>
      <span className="relative inline-flex">
        <input ref={ref} type="checkbox" role="switch" className="peer sr-only" {...rest} />
        <span className="h-6 w-10 rounded-full bg-border-strong transition-colors peer-checked:bg-brand peer-focus-visible:ring-4 peer-focus-visible:ring-ring/40" />
        <span className="absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform peer-checked:translate-x-4" />
      </span>
      {label}
    </label>
  );
});
