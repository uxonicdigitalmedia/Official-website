import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CalendarClock, Plus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { Button, Card, CardHeader, EmptyState, ErrorState, Skeleton, cn, useToast } from '@/components/ui';
import { usePersonName, useTasks, useToggleTask, type EntityRef, type TaskView, type TaskWithRefs } from '../api';
import { PriorityBadge } from './badges';
import { TaskFormDialog } from './TaskFormDialog';

export function TaskRows({ tasks, showLink = false }: { tasks: TaskWithRefs[]; showLink?: boolean }) {
  const { t } = useTranslation();
  const { org, writable } = useOrg();
  const toast = useToast();
  const toggle = useToggleTask();
  const name = usePersonName();
  const [edit, setEdit] = useState<TaskWithRefs | null>(null);
  const [now] = useState(() => Date.now()); // fixed per render pass; refreshes when the list remounts
  const base = `/${org.slug}/crm`;

  return (
    <>
      <ul className="divide-y divide-border">
        {tasks.map((task) => {
          const overdue = task.status !== 'done' && task.due_at && new Date(task.due_at).getTime() < now;
          return (
            <li key={task.id} className="flex items-start gap-3 px-4 py-3">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0 accent-[var(--brand)]"
                checked={task.status === 'done'}
                disabled={!writable}
                aria-label={task.status === 'done' ? t('crm.mark_open', { title: task.title }) : t('crm.mark_done', { title: task.title })}
                onChange={async () => { try { await toggle(task); } catch (e) { toast.error(errorMessage(e, t)); } }}
              />
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => setEdit(task)} className={cn('text-left text-sm font-medium hover:underline', task.status === 'done' ? 'text-muted line-through' : 'text-text')}>
                  {task.title}
                </button>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  {task.due_at && <span className={cn(overdue && 'font-semibold text-danger')}><CalendarClock className="mr-1 inline size-3" aria-hidden />{formatDateTime(task.due_at, org.timezone)}</span>}
                  <span>{name(task.assignee_id)}</span>
                  {showLink && task.lead && <Link className="text-brand hover:underline" to={`${base}/leads/${task.lead.id}`}>{task.lead.name}</Link>}
                  {showLink && !task.lead && task.contact && <Link className="text-brand hover:underline" to={`${base}/contacts/${task.contact.id}`}>{task.contact.name}</Link>}
                  {showLink && task.deal && <Link className="text-brand hover:underline" to={`${base}/pipeline?deal=${task.deal.id}`}>{task.deal.title}</Link>}
                </div>
              </div>
              <PriorityBadge priority={task.priority} />
            </li>
          );
        })}
      </ul>
      <TaskFormDialog open={!!edit} onClose={() => setEdit(null)} task={edit} />
    </>
  );
}

/** Tasks card for a lead / contact / deal page. */
export function EntityTasks({ entity, label, canWrite }: { entity: EntityRef & { lead_id?: string; contact_id?: string; deal_id?: string }; label: string; canWrite: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const filter: { leadId?: string; contactId?: string; dealId?: string; view?: TaskView } = {};
  if (entity.lead_id) filter.leadId = entity.lead_id;
  if (entity.contact_id) filter.contactId = entity.contact_id;
  if (entity.deal_id) filter.dealId = entity.deal_id;
  const q = useTasks(filter);
  return (
    <Card>
      <CardHeader title={t('crm.tasks')} actions={canWrite && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_task')}</Button>} />
      {q.isPending ? <div className="p-4"><Skeleton className="h-10" /></div>
        : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <EmptyState icon={CalendarClock} title={t('crm.no_tasks')} description={t('crm.no_tasks_body')} />
        : <TaskRows tasks={q.data} />}
      <TaskFormDialog open={open} onClose={() => setOpen(false)} link={entity} linkLabel={label} />
    </Card>
  );
}
