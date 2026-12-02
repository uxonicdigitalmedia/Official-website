import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LifeBuoy, Mail, MessageCircle } from 'lucide-react';
import { supportTicketSchema } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage, unwrap, unwrapMaybe } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Badge, Button, Card, CardHeader, Dialog, EmptyState, ErrorState, Field, Input, PageHeader, Skeleton, Textarea, cn, useToast } from '@/components/ui';

const SUPPORT_EMAIL = 'info@uxonicdigital.com';

/** Tells UXONIC support by email. Best effort: the message is saved either way and shows in the admin inbox. */
async function notifySupport(ticketId: string) {
  try { await supabase.functions.invoke('support-notify', { body: { ticket_id: ticketId } }); } catch { /* ignore */ }
}

export function HelpPage() {
  const { t } = useTranslation();
  const { org } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const fe = useFieldError();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const openId = params.get('ticket');
  const tickets = useQuery({
    queryKey: ['tickets', org.id],
    queryFn: async () => unwrap(await supabase.from('support_tickets').select('*').eq('org_id', org.id).order('last_message_at', { ascending: false })),
  });
  const create = useMutation({
    mutationFn: async (v: { subject: string; body: string }) =>
      unwrap(await supabase.from('support_tickets').insert({ org_id: org.id, created_by: user!.id, ...v }).select('id').single()),
    onSuccess: (row) => { void notifySupport(row.id); return qc.invalidateQueries({ queryKey: ['tickets', org.id] }); },
  });
  const { register, handleSubmit, formState, reset } = useZodForm(supportTicketSchema, { defaultValues: { subject: '', body: '' } });

  const onSubmit = handleSubmit(async (v) => {
    try { await create.mutateAsync(v); reset(); toast.success(t('help.sent')); }
    catch (e) { toast.error(errorMessage(e, t)); }
  });
  const open = (id: string | null) => setParams(id ? { ticket: id } : {}, { replace: !id });

  return (
    <>
      <PageHeader title={t('help.title')} description={t('help.subtitle')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <Card>
          <CardHeader title={t('help.new_ticket')} />
          <form onSubmit={onSubmit} noValidate className="grid gap-4 p-5">
            <Field label={t('fields.subject')} error={fe(formState.errors.subject)}><Input {...register('subject')} /></Field>
            <Field label={t('fields.message')} error={fe(formState.errors.body)}><Textarea rows={5} {...register('body')} /></Field>
            <div><Button type="submit" loading={formState.isSubmitting}>{t('help.send')}</Button></div>
          </form>
        </Card>
        <div className="grid content-start gap-6">
          <Card className="p-5">
            <h2 className="text-base">{t('help.contact_title')}</h2>
            <div className="mt-3 grid gap-2 text-sm">
              <a href={`mailto:${SUPPORT_EMAIL}`} className="flex items-center gap-2 text-brand hover:underline"><Mail className="size-4" aria-hidden />{SUPPORT_EMAIL}</a>
              <a href="https://wa.me/919843021717" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-brand hover:underline"><MessageCircle className="size-4" aria-hidden />+91 98430 21717</a>
            </div>
          </Card>
          <Card>
            <CardHeader title={t('help.my_tickets')} />
            {tickets.isPending ? <div className="p-5"><Skeleton className="h-12" /></div>
              : tickets.isError ? <ErrorState error={tickets.error} onRetry={() => tickets.refetch()} />
              : tickets.data.length === 0 ? <EmptyState icon={LifeBuoy} title={t('help.no_tickets')} />
              : (
                <ul className="divide-y divide-border">
                  {tickets.data.map((tk) => (
                    <li key={tk.id}>
                      <button type="button" onClick={() => open(tk.id)} className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-surface-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-text">{tk.subject}</div>
                          <div className="text-xs text-muted">{tk.last_from === 'uxonic' ? t('help.replied_on', { date: formatDate(tk.last_message_at, org.timezone) }) : formatDate(tk.last_message_at, org.timezone)}</div>
                        </div>
                        <Badge tone={tk.status === 'closed' ? 'neutral' : tk.status === 'pending' ? 'warning' : 'brand'}>{t(`help.status_${tk.status}`)}</Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
          </Card>
        </div>
      </div>
      {openId && <TicketDialog id={openId} onClose={() => open(null)} />}
    </>
  );
}

function TicketDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const toast = useToast();
  const qc = useQueryClient();
  const [body, setBody] = useState('');
  const q = useQuery({
    queryKey: ['ticket', id],
    queryFn: async () => {
      const ticket = unwrapMaybe(await supabase.from('support_tickets').select('*').eq('id', id).maybeSingle());
      const messages = ticket ? unwrap(await supabase.from('support_messages').select('*').eq('ticket_id', id).order('created_at')) : [];
      return { ticket, messages };
    },
  });
  const reply = useMutation({
    mutationFn: async (text: string) => unwrap(await supabase.rpc('support_reply', { p_ticket: id, p_body: text })),
    onSuccess: () => {
      void notifySupport(id);
      return Promise.all([qc.invalidateQueries({ queryKey: ['ticket', id] }), qc.invalidateQueries({ queryKey: ['tickets', org.id] })]);
    },
  });
  const tk = q.data?.ticket;
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    try { await reply.mutateAsync(body.trim()); setBody(''); toast.success(t('help.reply_sent')); } catch (err) { toast.error(errorMessage(err, t)); }
  };

  return (
    <Dialog open onClose={onClose} title={tk?.subject ?? t('help.conversation')} description={tk ? formatDateTime(tk.created_at, org.timezone) : undefined}>
      {q.isPending ? <Skeleton className="h-40" /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : !tk ? <EmptyState icon={LifeBuoy} title={t('help.not_found')} /> : (
          <div className="grid gap-4">
            <ol className="grid max-h-[50vh] gap-3 overflow-y-auto pr-1" aria-label={t('help.conversation')}>
              {[{ id: 'first', author_kind: 'customer' as const, body: tk.body, created_at: tk.created_at }, ...q.data.messages].map((m) => (
                <li key={m.id} className={cn('max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm text-text', m.author_kind === 'uxonic' ? 'justify-self-start bg-brand-soft' : 'justify-self-end bg-surface-2')}>
                  <div className="mb-1 text-[11px] font-semibold text-muted">{m.author_kind === 'uxonic' ? t('help.from_uxonic') : t('help.from_you')} · {formatDateTime(m.created_at, org.timezone)}</div>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ol>
            <form onSubmit={send} className="grid gap-3 border-t border-border pt-4">
              <Field label={tk.status === 'closed' ? t('help.reopen_label') : t('help.reply_label')}>
                <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
              </Field>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={onClose}>{t('common.close')}</Button>
                <Button type="submit" loading={reply.isPending} disabled={!body.trim()}>{t('help.send_reply')}</Button>
              </div>
            </form>
          </div>
        )}
    </Dialog>
  );
}
