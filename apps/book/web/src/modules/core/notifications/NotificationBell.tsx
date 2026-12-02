import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { useOrg } from '@/lib/org';
import { formatDateTime } from '@/lib/format';
import type { NotificationRow } from '@/lib/database.types';
import { Button, cn } from '@/components/ui';

function useNotifications(orgId: string) {
  return useQuery({
    queryKey: ['notifications', orgId],
    refetchInterval: 60_000,
    queryFn: async () =>
      unwrap(await supabase.from('notifications').select('*').eq('org_id', orgId).order('created_at', { ascending: false }).limit(20)),
  });
}

export function NotificationBell() {
  const { t, i18n } = useTranslation();
  const { org } = useOrg();
  const qc = useQueryClient();
  const q = useNotifications(org.id);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const unread = (q.data ?? []).filter((n) => !n.read_at);

  const markRead = useMutation({
    mutationFn: async (ids: string[]) => unwrap(await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications', org.id] }),
  });

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const text = (n: NotificationRow) => {
    const key = `notifications.kind_${n.kind.replace(/\./g, '_')}`;
    return i18n.exists(key) ? t(key, { ...n.data, role: n.data.role ? t(`roles.${n.data.role}`) : '' }) : n.title;
  };

  return (
    <div ref={wrap} className="relative">
      <Button variant="ghost" size="icon" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}
        aria-label={unread.length ? t('notifications.label_unread', { count: unread.length }) : t('notifications.label')}>
        <Bell className="size-4" aria-hidden />
        {unread.length > 0 && <span aria-hidden className="absolute top-2 right-2 size-2 rounded-full bg-danger" />}
      </Button>
      {open && (
        <div role="dialog" aria-label={t('notifications.label')} className="absolute right-0 z-40 mt-2 w-[min(92vw,360px)] rounded-lg border border-border bg-surface shadow-md">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <span className="font-display font-semibold text-text">{t('notifications.label')}</span>
            {unread.length > 0 && (
              <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => markRead.mutate(unread.map((n) => n.id))}>
                {t('notifications.mark_all')}
              </button>
            )}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {(q.data ?? []).length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">{t('notifications.empty')}</li>}
            {(q.data ?? []).map((n) => {
              const body = (
                <>
                  <span className="block text-sm text-text">{text(n)}</span>
                  <span className="mt-0.5 block text-xs text-muted">{formatDateTime(n.created_at, org.timezone)}</span>
                </>
              );
              const cls = cn('block px-4 py-3 hover:bg-surface-2', !n.read_at && 'bg-brand-soft/40');
              const onClick = () => { if (!n.read_at) markRead.mutate([n.id]); setOpen(false); };
              return (
                <li key={n.id} className="border-b border-border last:border-0">
                  {n.link ? <Link to={n.link} className={cls} onClick={onClick}>{body}</Link>
                    : <button type="button" className={cn(cls, 'w-full text-left')} onClick={onClick}>{body}</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
