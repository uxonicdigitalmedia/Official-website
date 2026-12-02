import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, UserPlus, Users } from 'lucide-react';
import { ROLES, type Role } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import {
  Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, DropdownMenu, EmptyState, ErrorState, PageHeader, Select, Skeleton, Table, Td, Th, useToast,
} from '@/components/ui';
import { InviteDialog } from './InviteDialog';
import { useLeaveWorkspace, useMembers, usePendingInvitations, useRevokeInvitation, useUpdateMember, type Member } from './api';

type Pending = { kind: 'deactivate' | 'reactivate'; member: Member } | { kind: 'revoke'; id: string; email: string } | { kind: 'leave' } | null;

export function TeamPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { org, can, writable, access } = useOrg();
  const toast = useToast();
  const nav = useNavigate();
  const manage = can('team.manage');
  const members = useMembers(org.id);
  const invites = usePendingInvitations(org.id, manage);
  const update = useUpdateMember(org.id, org.slug);
  const revoke = useRevokeInvitation(org.id, org.slug);
  const leave = useLeaveWorkspace(org.id);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const editable = manage && writable;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); }
  };

  const confirm = async () => {
    if (!pending) return;
    if (pending.kind === 'deactivate' || pending.kind === 'reactivate') {
      await run(() => update.mutateAsync({ userId: pending.member.user_id, status: pending.kind === 'deactivate' ? 'deactivated' : 'active' }),
        pending.kind === 'deactivate' ? t('team.deactivated') : t('team.reactivated'));
    } else if (pending.kind === 'revoke') {
      await run(() => revoke.mutateAsync(pending.id), t('team.revoked'));
    } else {
      try { await leave.mutateAsync(); nav('/', { replace: true }); } catch (e) { toast.error(errorMessage(e, t)); }
    }
    setPending(null);
  };

  return (
    <>
      <PageHeader
        title={t('team.title')}
        description={t('team.subtitle', { used: access.usage.seats, max: access.limits.max_users })}
        actions={editable && <Button onClick={() => setInviteOpen(true)}><UserPlus className="size-4" aria-hidden />{t('team.invite')}</Button>}
      />
      <Card>
        <CardHeader title={t('team.members')} />
        {members.isPending ? <div className="grid gap-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          : members.isError ? <ErrorState error={members.error} onRetry={() => members.refetch()} />
          : members.data.length === 0 ? <EmptyState icon={Users} title={t('team.empty')} />
          : (
            <Table>
              <thead><tr><Th>{t('team.col_member')}</Th><Th>{t('team.col_role')}</Th><Th>{t('team.col_status')}</Th><Th className="hidden sm:table-cell">{t('team.col_joined')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
              <tbody>
                {members.data.map((m) => {
                  const self = m.user_id === user?.id;
                  const name = m.profile?.full_name || m.profile?.email || '—';
                  return (
                    <tr key={m.user_id}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={name} size="sm" />
                          <div className="min-w-0">
                            <div className="truncate font-medium">{name}{self && <span className="ml-1.5 text-xs text-muted">({t('team.you')})</span>}</div>
                            <div className="truncate text-xs text-muted">{m.profile?.email}</div>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        {editable && !self && m.status === 'active' ? (
                          <Select aria-label={t('team.change_role_for', { name })} value={m.role} className="h-9 w-36"
                            onChange={(e) => run(() => update.mutateAsync({ userId: m.user_id, role: e.target.value as Role }), t('team.role_changed'))}>
                            {ROLES.map((r) => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
                          </Select>
                        ) : <span>{t(`roles.${m.role}`)}</span>}
                      </Td>
                      <Td><Badge tone={m.status === 'active' ? 'success' : 'neutral'} dot>{t(`team.status_${m.status}`)}</Badge></Td>
                      <Td className="hidden text-muted sm:table-cell">{formatDate(m.created_at, org.timezone)}</Td>
                      <Td className="text-right">
                        {self ? (
                          access.role !== 'admin' && <Button variant="ghost" size="sm" onClick={() => setPending({ kind: 'leave' })}>{t('team.leave')}</Button>
                        ) : editable && (
                          <DropdownMenu label={t('common.actions')} trigger={({ props }) => (
                            <Button variant="ghost" size="icon" aria-label={t('team.actions_for', { name })} {...props}><MoreHorizontal className="size-4" aria-hidden /></Button>
                          )} items={[m.status === 'active'
                            ? { label: t('team.deactivate'), danger: true, onSelect: () => setPending({ kind: 'deactivate', member: m }) }
                            : { label: t('team.reactivate'), onSelect: () => setPending({ kind: 'reactivate', member: m }) }]} />
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
      </Card>

      {manage && (
        <Card className="mt-6">
          <CardHeader title={t('team.pending')} description={t('team.pending_subtitle')} />
          {invites.isPending ? <div className="p-5"><Skeleton className="h-10" /></div>
            : invites.isError ? <ErrorState error={invites.error} onRetry={() => invites.refetch()} />
            : invites.data.length === 0 ? <p className="px-5 py-6 text-sm text-muted">{t('team.no_pending')}</p>
            : (
              <Table>
                <thead><tr><Th>{t('fields.email')}</Th><Th>{t('team.col_role')}</Th><Th>{t('team.col_expires')}</Th><Th><span className="sr-only">{t('common.actions')}</span></Th></tr></thead>
                <tbody>
                  {invites.data.map((i) => {
                    const expired = new Date(i.expires_at) < new Date();
                    return (
                      <tr key={i.id}>
                        <Td className="font-medium">{i.email}</Td>
                        <Td>{t(`roles.${i.role}`)}</Td>
                        <Td>{expired ? <Badge tone="danger">{t('team.expired')}</Badge> : <span className="text-muted">{formatDate(i.expires_at, org.timezone)}</span>}</Td>
                        <Td className="text-right">{editable && <Button variant="ghost" size="sm" onClick={() => setPending({ kind: 'revoke', id: i.id, email: i.email })}>{t('team.revoke')}</Button>}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
        </Card>
      )}

      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <ConfirmDialog
        open={!!pending}
        onClose={() => setPending(null)}
        onConfirm={confirm}
        loading={update.isPending || revoke.isPending || leave.isPending}
        tone={pending?.kind === 'reactivate' ? 'primary' : 'danger'}
        title={pending ? t(`team.confirm_${pending.kind}_title`) : ''}
        description={pending?.kind === 'deactivate' || pending?.kind === 'reactivate'
          ? t(`team.confirm_${pending.kind}_body`, { name: pending.member.profile?.full_name || pending.member.profile?.email })
          : pending?.kind === 'revoke' ? t('team.confirm_revoke_body', { email: pending.email })
          : pending?.kind === 'leave' ? t('team.confirm_leave_body', { org: org.name }) : undefined}
        confirmLabel={pending ? t(`team.${pending.kind}`) : ''}
      />
    </>
  );
}
