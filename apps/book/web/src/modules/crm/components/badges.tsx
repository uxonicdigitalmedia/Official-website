import { useTranslation } from 'react-i18next';
import { Badge, type Tone } from '@/components/ui';
import type { CrmPriority, LeadStatus, StageKind, TaskStatus } from '@/lib/database.types';

const LEAD_TONE: Record<LeadStatus, Tone> = { new: 'brand', contacted: 'neutral', qualified: 'success', unqualified: 'neutral', converted: 'accent', lost: 'danger' };
const PRIORITY_TONE: Record<CrmPriority, Tone> = { low: 'neutral', medium: 'warning', high: 'danger' };
const TASK_TONE: Record<TaskStatus, Tone> = { todo: 'neutral', in_progress: 'brand', done: 'success' };
const STAGE_TONE: Record<StageKind, Tone> = { open: 'neutral', won: 'success', lost: 'danger' };

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  const { t } = useTranslation();
  return <Badge tone={LEAD_TONE[status]} dot>{t(`crm.lead_status.${status}`)}</Badge>;
}
export function PriorityBadge({ priority }: { priority: CrmPriority }) {
  const { t } = useTranslation();
  return <Badge tone={PRIORITY_TONE[priority]}>{t(`crm.priority.${priority}`)}</Badge>;
}
export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const { t } = useTranslation();
  return <Badge tone={TASK_TONE[status]} dot>{t(`crm.task_status.${status}`)}</Badge>;
}
export function StageBadge({ name, kind }: { name: string; kind: StageKind }) {
  return <Badge tone={STAGE_TONE[kind]} dot>{name}</Badge>;
}
