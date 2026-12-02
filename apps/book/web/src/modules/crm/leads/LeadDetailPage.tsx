import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Building2, CalendarClock, Mail, Pencil, Phone, Trash2, UserCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import type { LeadRow } from '@/lib/database.types';
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, PageSkeleton, cn, useToast } from '@/components/ui';
import { useLead, useLeadSources, usePersonName, useSoftDelete } from '../api';
import { LeadStatusBadge, PriorityBadge } from '../components/badges';
import { QuickActions } from '../components/QuickActions';
import { Timeline } from '../components/Timeline';
import { EntityTasks } from '../components/TaskList';
import { ConvertLeadDialog } from './ConvertLeadDialog';
import { LeadFormDialog } from './LeadFormDialog';

export function LeadDetailPage() {
  const { leadId } = useParams();
  const { t } = useTranslation();
  const q = useLead(leadId);
  const { org } = useOrg();
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) {
    return <EmptyState icon={UserCheck} title={t('crm.lead_not_found')} description={t('crm.lead_not_found_body')}
      action={<Link className="font-semibold text-brand hover:underline" to={`/${org.slug}/crm/leads`}>{t('crm.back_to_leads')}</Link>} />;
  }
  return <LeadDetail lead={q.data} />;
}

function Detail({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0">
        <div className="text-xs text-muted">{label}</div>
        <div className="text-sm break-words text-text">{children}</div>
      </div>
    </div>
  );
}

function LeadDetail({ lead }: { lead: LeadRow }) {
  const { t } = useTranslation();
  const { org, can, writable } = useOrg();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const sources = useLeadSources();
  const name = usePersonName();
  const del = useSoftDelete('leads');
  const [edit, setEdit] = useState(false);
  const [convert, setConvert] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const base = `/${org.slug}/crm`;
  const canEdit = writable && (can('crm.leads.update_any') || lead.owner_id === user?.id || lead.created_by === user?.id);
  const converted = lead.status === 'converted';
  const overdue = lead.follow_up_at && new Date(lead.follow_up_at) < new Date() && !converted;

  return (
    <>
      <Link to={`${base}/leads`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('crm.back_to_leads')}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-[28px]">{lead.name}</h1>
            <LeadStatusBadge status={lead.status} />
            <PriorityBadge priority={lead.priority} />
          </div>
          <p className="mt-1 text-sm text-muted">{lead.company_name ?? t('crm.no_company')} · {t('crm.owned_by', { name: name(lead.owner_id) })}</p>
          <div className="mt-3"><QuickActions phone={lead.phone} email={lead.email} name={lead.name} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>}
          {canEdit && !converted && <Button variant="accent" onClick={() => setConvert(true)}><UserCheck className="size-4" aria-hidden />{t('crm.convert')}</Button>}
          {converted && lead.converted_contact_id && <Link className="inline-flex h-11 items-center rounded-full border border-border px-5 text-sm font-semibold text-text hover:border-border-strong" to={`${base}/contacts/${lead.converted_contact_id}`}>{t('crm.open_contact')}</Link>}
          {writable && can('crm.leads.delete') && <Button variant="ghost" size="icon" aria-label={t('common.delete')} onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /></Button>}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <div className="grid content-start gap-6">
          <Card className="grid gap-4 p-5">
            <Detail icon={Phone} label={t('fields.phone')}>{lead.phone ?? '—'}</Detail>
            <Detail icon={Mail} label={t('fields.email')}>{lead.email ?? '—'}</Detail>
            <Detail icon={Building2} label={t('crm.f.company')}>{lead.company_name ?? '—'}</Detail>
            <Detail icon={CalendarClock} label={t('crm.f.follow_up')}>
              <span className={cn(overdue && 'font-semibold text-danger')}>{lead.follow_up_at ? formatDateTime(lead.follow_up_at, org.timezone) : '—'}</span>
            </Detail>
            <div className="grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
              <div><div className="text-xs text-muted">{t('crm.f.source')}</div><div className="text-text">{sources.data?.find((s) => s.id === lead.source_id)?.name ?? '—'}</div></div>
              <div><div className="text-xs text-muted">{t('crm.f.created')}</div><div className="text-text">{formatDate(lead.created_at, org.timezone)}</div></div>
            </div>
            {lead.notes && <div className="border-t border-border pt-4"><div className="text-xs text-muted">{t('crm.f.notes')}</div><p className="mt-1 text-sm whitespace-pre-wrap text-text">{lead.notes}</p></div>}
          </Card>
          <EntityTasks entity={{ lead_id: lead.id }} label={lead.name} canWrite={writable} />
        </div>
        <Timeline entity={{ lead_id: lead.id }} canWrite={writable} />
      </div>

      <LeadFormDialog open={edit} onClose={() => setEdit(false)} lead={lead} />
      <ConvertLeadDialog open={convert} onClose={() => setConvert(false)} lead={lead} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={del.isPending} title={t('crm.delete_lead_title')}
        description={t('crm.delete_lead_body', { name: lead.name })} confirmLabel={t('common.delete')}
        onConfirm={async () => {
          try { await del.mutateAsync([lead.id]); toast.success(t('crm.deleted')); nav(`${base}/leads`, { replace: true }); }
          catch (e) { toast.error(errorMessage(e, t)); setConfirm(false); }
        }} />
    </>
  );
}
