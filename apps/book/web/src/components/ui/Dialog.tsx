import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from './cn';
import { Button } from './Button';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  side?: 'center' | 'left' | 'right';
  className?: string;
};

/** Native <dialog>: focus trapping, Esc and inert background come from the browser. */
export function Dialog({ open, onClose, title, description, children, footer, size = 'md', side = 'center', className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useTranslation();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const width = size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';
  const placement =
    side === 'center'
      ? cn('m-auto max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] rounded-xl', width)
      : cn('m-0 h-dvh max-h-dvh w-[86vw] max-w-xs rounded-none', side === 'left' ? 'mr-auto' : 'ml-auto');
  // Explicit heights (not max-height: inherit, which some browsers resolve to 0 inside a <dialog>).
  const frame = side === 'center' ? 'max-h-[calc(100dvh-34px)]' : 'h-full';

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      aria-labelledby="dlg-title"
      className={cn('border border-border bg-surface p-0 text-body shadow-md backdrop:bg-overlay', placement, className)}
    >
      {open && (
        <div className={cn('flex flex-col', frame)}>
          <div className="flex shrink-0 items-start justify-between gap-4 px-5 pt-5 pb-3">
            <div>
              <h2 id="dlg-title" className="text-lg">{title}</h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <Button variant="ghost" size="icon" className="-mt-1 -mr-2" onClick={onClose} aria-label={t('common.close')}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>}
          {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border px-5 py-4">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, description, confirmLabel, tone = 'danger', loading = false,
}: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: ReactNode; description?: ReactNode;
  confirmLabel: string; tone?: 'danger' | 'primary'; loading?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>{t('common.cancel')}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      }
    />
  );
}
