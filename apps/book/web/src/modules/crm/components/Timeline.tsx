import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Mail, MessageSquareText, Phone, RefreshCw, Sparkles, Trash2, Users, type LucideIcon } from 'lucide-react';
import { USER_ACTIVITY_KINDS } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import type { ActivityKind, ActivityRow } from '@/lib/database.types';
import { Button, Card, CardHeader, ErrorState, Select, Skeleton, Textarea, cn, useToast } from '@/components/ui';
import { useActivities, useAddActivity, useDeleteActivity, usePersonName, type EntityRef } from '../api';

const ICON: Record<ActivityKind, LucideIcon> = {
  note: MessageSquareText, call: Phone, email: Mail, meeting: Users, status_change: RefreshCw, task: CalendarCheck, system: Sparkles,
};

/** Activity timeline with a composer for notes, calls, emails and meetings. */
export function Timeline({ entity, canWrite }: { entity: EntityRef; canWrite: boolean }) {
  const { t } = useTranslation();
  const { org, can } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const q = useActivities(entity);
  const add = useAddActivity();
  const del = useDeleteActivity();
  const name = usePersonName();
  const [kind, setKind] = useState<(typeof USER_ACTIVITY_KINDS)[number]>('note');
  const [body, setBody] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    try {
      await add.mutateAsync({ ...entity, kind, body: body.trim() });
      setBody('');
      toast.success(t('crm.activity_added'));
    } catch (err) {
      toast.error(errorMessage(err, t));
    }
  };

  const describe = (a: ActivityRow): string => {
    const d = a.data;
    switch (a.kind) {
      case 'status_change':
        return a.deal_id && d.kind
          ? t('crm.tl.deal_moved', { title: d.title, from: d.from, to: d.to }) + (d.reason ? ` — ${d.reason}` : '')
          : t('crm.tl.status', { from: t(`crm.lead_status.${d.from}`), to: t(`crm.lead_status.${d.to}`) });
      case 'task':
        return t('crm.tl.task_done', { title: d.title });
      case 'system':
        if (d.event === 'created') return t('crm.tl.lead_created');
        if (d.event === 'converted') return t('crm.tl.converted');
        if (d.event === 'reassigned') return t('crm.tl.reassigned', { name: name(d.to) });
        if (d.event === 'deal_created') return t('crm.tl.deal_created', { title: d.title });
        return t('crm.tl.updated');
      default:
        return t(`crm.activity_kind.${a.kind}`);
    }
  };

  return (
    <Card>
      <CardHeader title={t('crm.timeline')} />
      {canWrite && (
        <form onSubmit={submit} className="grid gap-2 border-b border-border p-4">
          <label htmlFor="tl-body" className="sr-only">{t('crm.add_activity')}</label>
          <Textarea id="tl-body" rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t(`crm.composer_placeholder.${kind}`)} maxLength={5000} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Select aria-label={t('crm.activity_type')} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="h-9 w-40">
              {USER_ACTIVITY_KINDS.map((k) => <option key={k} value={k}>{t(`crm.activity_kind.${k}`)}</option>)}
            </Select>
            <Button type="submit" size="sm" loading={add.isPending} disabled={!body.trim()}>{t('crm.add_activity')}</Button>
          </div>
        </form>
      )}
      {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted">{t('crm.timeline_empty')}</p>
        : (
          <ol className="relative grid gap-0 px-4 py-3">
            {q.data.map((a) => {
              const Icon = ICON[a.kind];
              const userKind = (USER_ACTIVITY_KINDS as readonly string[]).includes(a.kind);
              const canDelete = canWrite && userKind && (a.actor_id === user?.id || can('crm.leads.delete'));
              return (
                <li key={a.id} className="group relative flex gap-3 pb-4 last:pb-1">
                  <span className={cn('relative z-10 grid size-8 shrink-0 place-items-center rounded-full', userKind ? 'bg-brand-soft text-brand' : 'bg-surface-2 text-muted')}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1 pt-1">
                    <p className="text-sm text-text">
                      <span className="font-medium">{describe(a)}</span>
                      {a.actor_id && <span className="text-muted"> · {name(a.actor_id)}</span>}
                    </p>
                    {a.body && <p className="mt-1 text-sm whitespace-pre-wrap text-body">{a.body}</p>}
                    <p className="mt-0.5 text-xs text-muted">{formatDateTime(a.created_at, org.timezone)}</p>
                  </div>
                  {canDelete && (
                    <Button variant="ghost" size="icon" className="opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label={t('common.delete')}
                      onClick={async () => { try { await del.mutateAsync(a.id); } catch (err) { toast.error(errorMessage(err, t)); } }}>
                      <Trash2 className="size-4" aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
    </Card>
  );
}
