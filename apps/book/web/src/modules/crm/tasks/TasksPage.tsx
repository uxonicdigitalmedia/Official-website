import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Plus } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, cn } from '@/components/ui';
import { useTasks, type TaskView } from '../api';
import { TaskFormDialog } from '../components/TaskFormDialog';
import { TaskRows } from '../components/TaskList';
import { useUrlState } from '../useUrlState';

export function TasksPage() {
  const { t } = useTranslation();
  const { writable, can } = useOrg();
  const [f, setF] = useUrlState({ view: 'mine' });
  const views: TaskView[] = ['mine', ...(can('crm.leads.read_all') ? (['team'] as TaskView[]) : []), 'today', 'overdue', 'upcoming', 'done'];
  const view = (views.includes(f.view as TaskView) ? f.view : 'mine') as TaskView;
  const q = useTasks({ view });
  const [open, setOpen] = useState(false);

  return (
    <>
      <PageHeader title={t('crm.tasks')} description={t('crm.tasks_subtitle')}
        actions={writable && <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />{t('crm.new_task')}</Button>} />
      <div role="tablist" aria-label={t('crm.task_views')} className="-mx-1 mb-4 flex gap-1 overflow-x-auto px-1">
        {views.map((v) => (
          <button key={v} role="tab" type="button" aria-selected={v === view} onClick={() => setF({ view: v })}
            className={cn('rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap', v === view ? 'bg-primary text-on-primary' : 'text-body hover:bg-surface-2')}>
            {t(`crm.task_view.${v}`)}
          </button>
        ))}
      </div>
      <Card>
        {q.isPending ? <div className="grid gap-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
          : q.data.length === 0 ? <EmptyState icon={CalendarCheck} title={t(`crm.task_empty.${view}`)} />
          : <TaskRows tasks={q.data} showLink />}
      </Card>
      <TaskFormDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
