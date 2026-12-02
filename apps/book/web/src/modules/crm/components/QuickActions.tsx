import { Mail, MessageCircle, Phone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui';

function waNumber(phone: string): string {
  const d = phone.replace(/\D/g, '');
  return d.length === 10 ? `91${d}` : d;
}

const btn = 'inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-semibold text-text hover:border-border-strong';

export function QuickActions({ phone, email, name, compact = false }: { phone?: string | null; email?: string | null; name: string; compact?: boolean }) {
  const { t } = useTranslation();
  if (!phone && !email) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {phone && <a className={cn(btn, compact && 'px-2.5')} href={`tel:${phone.replace(/\s/g, '')}`} aria-label={t('crm.call', { name })}><Phone className="size-4" aria-hidden />{!compact && t('crm.call_short')}</a>}
      {phone && (
        <a className={cn(btn, compact && 'px-2.5')} href={`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(t('crm.wa_greeting', { name }))}`} target="_blank" rel="noopener noreferrer" aria-label={t('crm.whatsapp', { name })}>
          <MessageCircle className="size-4" aria-hidden />{!compact && 'WhatsApp'}
        </a>
      )}
      {email && <a className={cn(btn, compact && 'px-2.5')} href={`mailto:${email}`} aria-label={t('crm.email', { name })}><Mail className="size-4" aria-hidden />{!compact && t('crm.email_short')}</a>}
    </div>
  );
}
