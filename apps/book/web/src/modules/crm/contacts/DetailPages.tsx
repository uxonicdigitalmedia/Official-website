import { Suspense, lazy, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookUser, Building2, Globe, Mail, Pencil, Phone, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import type { CompanyRow } from '@/lib/database.types';
import { Button, Card, CardHeader, ConfirmDialog, EmptyState, ErrorState, PageSkeleton, Skeleton, useToast } from '@/components/ui';
import { useCompany, useContact, useContacts, usePersonName, useSoftDelete, type ContactWithCompany } from '../api';
import { DealsCard } from '../components/DealsCard';
import { QuickActions } from '../components/QuickActions';
import { EntityTasks } from '../components/TaskList';
import { Timeline } from '../components/Timeline';
import { CompanyFormDialog } from './CompanyFormDialog';

const CustomerBillingCard = lazy(() => import('@/modules/billing/CustomerBillingCard'));

function BillingBlock({ contactId, companyId }: { contactId?: string; companyId?: string }) {
  const { hasModule } = useOrg();
  if (!hasModule('billing')) return null; // UXONIC CRM on its own: no billing on the customer page
  return <Suspense fallback={<Skeleton className="h-32" />}><CustomerBillingCard {...(contactId ? { contactId } : { companyId: companyId! })} /></Suspense>;
}
import { ContactFormDialog } from './ContactFormDialog';

function Row({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
      <div className="min-w-0"><div className="text-xs text-muted">{label}</div><div className="text-sm break-words text-text">{children}</div></div>
    </div>
  );
}

function useCanEdit(ownerId: string | null, createdBy: string | null) {
  const { can, writable } = useOrg();
  const { user } = useAuth();
  return writable && (can('crm.leads.update_any') || ownerId === user?.id || createdBy === user?.id);
}

export function ContactDetailPage() {
  const { contactId } = useParams();
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useContact(contactId);
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={BookUser} title={t('crm.contact_not_found')} action={<Link className="font-semibold text-brand hover:underline" to={`/${org.slug}/crm/contacts`}>{t('crm.back_to_contacts')}</Link>} />;
  return <ContactDetail contact={q.data} />;
}

function ContactDetail({ contact }: { contact: ContactWithCompany }) {
  const { t } = useTranslation();
  const { org, can, writable, hasModule } = useOrg();
  const crm = hasModule('crm'); // Billing on its own uses customers without the CRM extras
  const nav = useNavigate();
  const toast = useToast();
  const name = usePersonName();
  const del = useSoftDelete('contacts');
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const canEdit = useCanEdit(contact.owner_id, contact.created_by);
  const base = `/${org.slug}/crm`;

  return (
    <>
      <Link to={`${base}/contacts`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('crm.back_to_contacts')}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[28px]">{contact.name}</h1>
          <p className="mt-1 text-sm text-muted">
            {[contact.designation, contact.company?.name].filter(Boolean).join(' · ') || t('crm.no_company')} · {t('crm.owned_by', { name: name(contact.owner_id) })}
          </p>
          <div className="mt-3"><QuickActions phone={contact.phone} email={contact.email} name={contact.name} /></div>
        </div>
        <div className="flex gap-2">
          {canEdit && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>}
          {writable && can('crm.leads.delete') && <Button variant="ghost" size="icon" aria-label={t('common.delete')} onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /></Button>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <div className="grid content-start gap-6">
          <Card className="grid gap-4 p-5">
            <Row icon={Phone} label={t('fields.phone')}>{contact.phone ?? '—'}</Row>
            <Row icon={Mail} label={t('fields.email')}>{contact.email ?? '—'}</Row>
            <Row icon={Building2} label={t('crm.f.company')}>
              {contact.company ? <Link className="text-brand hover:underline" to={`${base}/companies/${contact.company.id}`}>{contact.company.name}</Link> : '—'}
            </Row>
            <div className="border-t border-border pt-4 text-sm"><div className="text-xs text-muted">{t('crm.customer_since')}</div><div className="text-text">{formatDate(contact.created_at, org.timezone)}</div></div>
            {contact.notes && <div className="border-t border-border pt-4"><div className="text-xs text-muted">{t('crm.f.notes')}</div><p className="mt-1 text-sm whitespace-pre-wrap text-text">{contact.notes}</p></div>}
          </Card>
          {crm && <DealsCard contactId={contact.id} />}
          {crm && <EntityTasks entity={{ contact_id: contact.id }} label={contact.name} canWrite={writable} />}
          <BillingBlock contactId={contact.id} />
        </div>
        {crm && <Timeline entity={{ contact_id: contact.id }} canWrite={writable} />}
      </div>
      <ContactFormDialog open={edit} onClose={() => setEdit(false)} contact={contact} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={del.isPending} title={t('crm.delete_contact_title')}
        description={t('crm.delete_contact_body', { name: contact.name })} confirmLabel={t('common.delete')}
        onConfirm={async () => {
          try { await del.mutateAsync([contact.id]); toast.success(t('crm.deleted')); nav(`${base}/contacts`, { replace: true }); }
          catch (e) { toast.error(errorMessage(e, t)); setConfirm(false); }
        }} />
    </>
  );
}

export function CompanyDetailPage() {
  const { companyId } = useParams();
  const { t } = useTranslation();
  const { org } = useOrg();
  const q = useCompany(companyId);
  if (q.isPending) return <PageSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <EmptyState icon={Building2} title={t('crm.company_not_found')} action={<Link className="font-semibold text-brand hover:underline" to={`/${org.slug}/crm/companies`}>{t('crm.back_to_companies')}</Link>} />;
  return <CompanyDetail company={q.data} />;
}

function CompanyDetail({ company }: { company: CompanyRow }) {
  const { t } = useTranslation();
  const { org, can, writable, hasModule } = useOrg();
  const crm = hasModule('crm'); // Billing on its own uses customers without the CRM extras
  const nav = useNavigate();
  const toast = useToast();
  const name = usePersonName();
  const contacts = useContacts({ company: company.id });
  const del = useSoftDelete('companies');
  const [edit, setEdit] = useState(false);
  const [addContact, setAddContact] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const canEdit = useCanEdit(company.owner_id, company.created_by);
  const base = `/${org.slug}/crm`;

  return (
    <>
      <Link to={`${base}/companies`} className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-text"><ArrowLeft className="size-4" aria-hidden />{t('crm.back_to_companies')}</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[28px]">{company.name}</h1>
          <p className="mt-1 text-sm text-muted">{company.industry ?? t('crm.no_industry')} · {t('crm.owned_by', { name: name(company.owner_id) })}</p>
          <div className="mt-3"><QuickActions phone={company.phone} email={company.email} name={company.name} /></div>
        </div>
        <div className="flex gap-2">
          {canEdit && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />{t('common.edit')}</Button>}
          {writable && can('crm.leads.delete') && <Button variant="ghost" size="icon" aria-label={t('common.delete')} onClick={() => setConfirm(true)}><Trash2 className="size-4" aria-hidden /></Button>}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
        <div className="grid content-start gap-6">
          <Card className="grid gap-4 p-5">
            <Row icon={Phone} label={t('fields.phone')}>{company.phone ?? '—'}</Row>
            <Row icon={Mail} label={t('fields.email')}>{company.email ?? '—'}</Row>
            <Row icon={Globe} label={t('crm.f.website')}>
              {company.website ? <a className="text-brand hover:underline" href={/^https?:\/\//.test(company.website) ? company.website : `https://${company.website}`} target="_blank" rel="noopener noreferrer">{company.website}</a> : '—'}
            </Row>
            <Row icon={Building2} label={t('fields.gstin')}>{company.gstin ?? '—'}</Row>
            {company.notes && <div className="border-t border-border pt-4"><div className="text-xs text-muted">{t('crm.f.notes')}</div><p className="mt-1 text-sm whitespace-pre-wrap text-text">{company.notes}</p></div>}
          </Card>
          <BillingBlock companyId={company.id} />
        </div>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title={t('crm.contacts')} actions={writable && <Button size="sm" variant="secondary" onClick={() => setAddContact(true)}><Plus className="size-4" aria-hidden />{t('crm.new_contact')}</Button>} />
            {contacts.isPending ? <div className="p-4"><Skeleton className="h-10" /></div>
              : contacts.isError ? <ErrorState error={contacts.error} onRetry={() => contacts.refetch()} />
              : contacts.data.rows.length === 0 ? <p className="px-4 py-6 text-sm text-muted">{t('crm.no_contacts_company')}</p>
              : (
                <ul className="divide-y divide-border">
                  {contacts.data.rows.map((c) => (
                    <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <Link className="text-sm font-medium text-text hover:text-brand hover:underline" to={`${base}/contacts/${c.id}`}>{c.name}</Link>
                        <div className="truncate text-xs text-muted">{[c.designation, c.email ?? c.phone].filter(Boolean).join(' · ')}</div>
                      </div>
                      <QuickActions phone={c.phone} email={c.email} name={c.name} compact />
                    </li>
                  ))}
                </ul>
              )}
          </Card>
          {crm && <DealsCard companyId={company.id} />}
          {crm && <Timeline entity={{ company_id: company.id }} canWrite={writable} />}
        </div>
      </div>
      <CompanyFormDialog open={edit} onClose={() => setEdit(false)} company={company} />
      <ContactFormDialog open={addContact} onClose={() => setAddContact(false)} companyId={company.id} companyName={company.name} />
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} loading={del.isPending} title={t('crm.delete_company_title')}
        description={t('crm.delete_company_body', { name: company.name })} confirmLabel={t('common.delete')}
        onConfirm={async () => {
          try { await del.mutateAsync([company.id]); toast.success(t('crm.deleted')); nav(`${base}/companies`, { replace: true }); }
          catch (e) { toast.error(errorMessage(e, t)); setConfirm(false); }
        }} />
    </>
  );
}
