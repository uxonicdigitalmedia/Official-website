import { useTranslation } from 'react-i18next';
import { Badge, type Tone } from '@/components/ui';
import type { AttendanceStatus, DayCode, LeaveStatus } from '@/lib/database.types';

const LEAVE_TONES: Record<LeaveStatus, Tone> = { pending: 'warning', approved: 'success', rejected: 'danger', cancelled: 'neutral' };
export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  const { t } = useTranslation();
  return <Badge tone={LEAVE_TONES[status]} dot className={status === 'cancelled' ? 'line-through' : undefined}>{t(`hr.leave_status.${status}`)}</Badge>;
}

const ATT_TONES: Record<AttendanceStatus, Tone> = { present: 'success', half_day: 'warning', absent: 'danger', on_leave: 'brand' };
export function AttendanceBadge({ status }: { status: AttendanceStatus }) {
  const { t } = useTranslation();
  return <Badge tone={ATT_TONES[status]} dot>{t(`hr.att.${status}`)}</Badge>;
}

/** Register cell colours (tokens only). */
export const DAY_CLASS: Record<DayCode, string> = {
  P: 'bg-success-soft text-success', H: 'bg-warning-soft text-warning', A: 'bg-danger-soft text-danger', L: 'bg-brand-soft text-brand',
  HO: 'bg-surface-2 text-muted', WO: 'bg-surface-2 text-muted', '': 'text-muted',
};
