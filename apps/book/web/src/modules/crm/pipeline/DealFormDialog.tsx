import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Controller } from 'react-hook-form';
import { dealSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { useFieldError, useZodForm } from '@/lib/forms';
import { Button, Dialog, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { useSaveDeal, useSoftDelete, type DealWithRefs, type PipelineWithStages } from '../api';
import { OwnerSelect } from '../components/OwnerSelect';
import { CompanyPicker, ContactPicker } from '../components/Pickers';
import { EntityTasks } from '../components/TaskList';
import { Timeline } from '../components/Timeline';

export function DealFormDialog({ open, onClose, deal, pipeline, stageId }: {
  open: boolean; onClose: () => void; deal?: DealWithRefs | null; pipeline: PipelineWithStages; stageId?: string;
}) {
  return open ? <DealForm onClose={onClose} deal={deal ?? null} pipeline={pipeline} stageId={stageId} /> : null;
}

function DealForm({ onClose, deal, pipeline, stageId }: { onClose: () => void; deal: DealWithRefs | null; pipeline: PipelineWithStages; stageId?: string | undefined }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { can, writable } = useOrg();
  const toast = useToast();
  const fe = useFieldError();
  const save = useSaveDeal();
  const del = useSoftDelete('deals');
  const [err, setErr] = useState<string | null>(null);
  const [lostReason, setLostReason] = useState(deal?.lost_reason ?? '');
  const [labels, setLabels] = useState({ contact: deal?.contact?.name, company: deal?.company?.name });
  const canEdit = writable && (!deal || can('crm.leads.update_any') || deal.owner_id === user?.id || deal.created_by === user?.id);
  const { register, handleSubmit, control, watch, formState } = useZodForm(dealSchema, {
    defaultValues: {
      title: deal?.title ?? '', value: deal ? Number(deal.value) : 0, stageId: deal?.stage_id ?? stageId ?? pipeline.stages[0]?.id ?? '',
      contactId: deal?.contact_id ?? '', companyId: deal?.company_id ?? '', ownerId: deal?.owner_id ?? user!.id,
      expectedClose: deal?.expected_close ?? '', probability: deal?.probability ?? '',
    },
  });
  const selectedStage = pipeline.stages.find((s) => s.id === watch('stageId'));
  const isLost = selectedStage?.kind === 'lost';

  const onSubmit = handleSubmit(async (v) => {
    setErr(null);
    if (isLost && lostReason.trim().length < 3) { setErr(t('crm.lost_reason_needed')); return; }
    try {
      await save.mutateAsync({
        id: deal?.id,
        values: {
          title: v.title, value: v.value, pipeline_id: pipeline.id, stage_id: v.stageId, contact_id: v.contactId ?? null, company_id: v.companyId ?? null,
          owner_id: v.ownerId, expected_close: v.expectedClose ?? null, ...(v.probability !== undefined ? { probability: v.probability } : {}),
          lost_reason: isLost ? lostReason.trim() : null,
        },
      });
      toast.success(deal ? t('common.saved') : t('crm.deal_created'));
      onClose();
    } catch (e) {
      setErr(errorMessage(e, t));
    }
  });

  return (
    <Dialog open onClose={onClose} size="lg" title={deal ? deal.title : t('crm.new_deal')} description={deal ? undefined : pipeline.name}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        <fieldset disabled={!canEdit} className="grid gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('crm.f.deal_title')} error={fe(formState.errors.title)} className="sm:col-span-2"><Input autoFocus={!deal} {...register('title')} /></Field>
            <Field label={t('crm.f.value')} error={fe(formState.errors.value)}><Input type="number" min={0} step="1" inputMode="numeric" {...register('value')} /></Field>
            <Field label={t('crm.f.stage')}>
              <Select {...register('stageId')}>{pipeline.stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
            </Field>
            {isLost && (
              <Field label={t('crm.f.lost_reason')} className="sm:col-span-2"><Textarea rows={2} value={lostReason} onChange={(e) => setLostReason(e.target.value)} /></Field>
            )}
            <Field label={t('crm.f.contact')} optional={t('common.optional')}>
              <Controller control={control} name="contactId" render={({ field }) => (
                <ContactPicker value={field.value || undefined} label={labels.contact} onChange={(id, label) => { field.onChange(id ?? ''); setLabels((l) => ({ ...l, contact: label })); }} />
              )} />
            </Field>
            <Field label={t('crm.f.company')} optional={t('common.optional')}>
              <Controller control={control} name="companyId" render={({ field }) => (
                <CompanyPicker value={field.value || undefined} label={labels.company} onChange={(id, label) => { field.onChange(id ?? ''); setLabels((l) => ({ ...l, company: label })); }} />
              )} />
            </Field>
            <Field label={t('crm.f.owner')} hint={can('crm.assign') ? undefined : t('crm.assign_hint')}>
              <OwnerSelect disabled={!can('crm.assign')} includeId={deal?.owner_id} {...register('ownerId')} />
            </Field>
            <Field label={t('crm.f.expected_close')} optional={t('common.optional')}><Input type="date" {...register('expectedClose')} /></Field>
            <Field label={t('crm.f.probability')} optional={t('common.optional')} hint={t('crm.probability_hint', { value: selectedStage?.probability ?? 0 })} error={fe(formState.errors.probability)}>
              <Input type="number" min={0} max={100} inputMode="numeric" {...register('probability')} />
            </Field>
          </div>
        </fieldset>
        {err && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{err}</p>}
        <div className="flex flex-wrap justify-between gap-2 pt-1">
          {deal && writable && can('crm.leads.delete') ? (
            <Button variant="ghost" className="text-danger" loading={del.isPending}
              onClick={async () => { try { await del.mutateAsync([deal.id]); toast.success(t('crm.deleted')); onClose(); } catch (e) { setErr(errorMessage(e, t)); } }}>
              {t('common.delete')}
            </Button>
          ) : <span />}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>{canEdit ? t('common.cancel') : t('common.close')}</Button>
            {canEdit && <Button type="submit" loading={formState.isSubmitting}>{deal ? t('common.save') : t('crm.create_deal')}</Button>}
          </div>
        </div>
      </form>
      {deal && (
        <div className="mt-6 grid gap-6 border-t border-border pt-6">
          <EntityTasks entity={{ deal_id: deal.id }} label={deal.title} canWrite={writable} />
          <Timeline entity={{ deal_id: deal.id }} canWrite={writable} />
        </div>
      )}
    </Dialog>
  );
}
