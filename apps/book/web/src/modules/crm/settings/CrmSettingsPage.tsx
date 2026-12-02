import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import type { StageKind } from '@/lib/database.types';
import { Badge, Button, Card, CardHeader, ErrorState, Input, PageHeader, PageSkeleton, PermissionDenied, Select, Switch, useToast } from '@/components/ui';
import { useDeleteStage, useLeadSources, usePipelines, useSavePipeline, useSaveSource, useSaveStage, type PipelineWithStages } from '../api';

export function CrmSettingsPage() {
  const { t } = useTranslation();
  const { can } = useOrg();
  const pipes = usePipelines();
  if (!can('crm.pipeline.manage')) return <PermissionDenied />;
  return (
    <>
      <PageHeader title={t('crm.settings_title')} description={t('crm.settings_subtitle')} />
      <div className="grid gap-6">
        {pipes.isPending ? <PageSkeleton /> : pipes.isError ? <ErrorState error={pipes.error} onRetry={() => pipes.refetch()} />
          : <>{pipes.data.map((p) => <PipelineEditor key={p.id} pipeline={p} />)}<NewPipeline /></>}
        <SourcesEditor />
      </div>
    </>
  );
}

function PipelineEditor({ pipeline }: { pipeline: PipelineWithStages }) {
  const { t } = useTranslation();
  const { hasFeature, writable } = useOrg();
  const toast = useToast();
  const saveStage = useSaveStage();
  const delStage = useDeleteStage();
  const savePipe = useSavePipeline();
  const [name, setName] = useState(pipeline.name);
  const [newStage, setNewStage] = useState('');
  const custom = hasFeature('multi_pipeline');
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); toast.success(t('common.saved')); } catch (e) { toast.error(errorMessage(e, t)); } };

  const swap = (i: number, j: number) => {
    const a = pipeline.stages[i]!, b = pipeline.stages[j]!;
    return run(async () => {
      await saveStage.mutateAsync({ id: a.id, pipelineId: pipeline.id, values: { position: b.position } });
      await saveStage.mutateAsync({ id: b.id, pipelineId: pipeline.id, values: { position: a.position } });
    });
  };

  return (
    <Card>
      <CardHeader title={pipeline.name} description={custom ? t('crm.stages_hint') : t('crm.stages_locked')}
        actions={pipeline.is_default && <Badge tone="brand">{t('crm.default_pipeline')}</Badge>} />
      <div className="grid gap-4 p-5">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => savePipe.mutateAsync({ id: pipeline.id, name: name.trim() })); }}>
          <label className="grid flex-1 gap-1.5 text-[13px] font-medium text-text">{t('crm.pipeline_name')}
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} disabled={!writable} />
          </label>
          <Button type="submit" variant="secondary" disabled={!writable || !name.trim() || name === pipeline.name}>{t('common.save')}</Button>
        </form>
        <ol className="grid gap-2">
          {pipeline.stages.map((s, i) => (
            <li key={s.id} className="grid grid-cols-[auto_1fr] items-center gap-2 rounded-md border border-border p-2 sm:grid-cols-[auto_1fr_130px_96px_auto]">
              <div className="flex flex-col">
                <Button variant="ghost" size="icon" className="size-6" disabled={!writable || i === 0} onClick={() => swap(i, i - 1)} aria-label={t('crm.move_up', { name: s.name })}><ArrowUp className="size-3.5" aria-hidden /></Button>
                <Button variant="ghost" size="icon" className="size-6" disabled={!writable || i === pipeline.stages.length - 1} onClick={() => swap(i, i + 1)} aria-label={t('crm.move_down', { name: s.name })}><ArrowDown className="size-3.5" aria-hidden /></Button>
              </div>
              <Input aria-label={t('crm.stage_name')} defaultValue={s.name} maxLength={40} disabled={!writable} className="h-9"
                onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && run(() => saveStage.mutateAsync({ id: s.id, pipelineId: pipeline.id, values: { name: e.target.value.trim() } }))} />
              <Select aria-label={t('crm.stage_kind')} value={s.kind} disabled={!writable || !custom} className="h-9"
                onChange={(e) => run(() => saveStage.mutateAsync({ id: s.id, pipelineId: pipeline.id, values: { kind: e.target.value as StageKind } }))}>
                {(['open', 'won', 'lost'] as const).map((k) => <option key={k} value={k}>{t(`crm.stage_kinds.${k}`)}</option>)}
              </Select>
              <Input aria-label={t('crm.f.probability')} type="number" min={0} max={100} defaultValue={s.probability} disabled={!writable} className="h-9"
                onBlur={(e) => { const v = Math.max(0, Math.min(100, Number(e.target.value) || 0)); if (v !== s.probability) void run(() => saveStage.mutateAsync({ id: s.id, pipelineId: pipeline.id, values: { probability: v } })); }} />
              {custom ? (
                <Button variant="ghost" size="icon" disabled={!writable} onClick={() => run(() => delStage.mutateAsync(s.id))} aria-label={t('crm.delete_stage', { name: s.name })}><Trash2 className="size-4" aria-hidden /></Button>
              ) : <Lock className="mx-2 size-4 text-muted" aria-label={t('crm.stages_locked')} />}
            </li>
          ))}
        </ol>
        {custom && writable && (
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            // New open stages go just before Won/Lost; closing stages shift down by one.
            const closing = pipeline.stages.filter((s) => s.kind !== 'open').sort((a, b) => b.position - a.position);
            const at = closing.length ? Math.min(...closing.map((s) => s.position)) : Math.max(0, ...pipeline.stages.map((s) => s.position)) + 1;
            void run(async () => {
              for (const c of closing) await saveStage.mutateAsync({ id: c.id, pipelineId: pipeline.id, values: { position: c.position + 1 } });
              await saveStage.mutateAsync({ pipelineId: pipeline.id, values: { name: newStage.trim(), position: at, kind: 'open', probability: 50 } });
              setNewStage('');
            });
          }}>
            <Input value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder={t('crm.new_stage')} aria-label={t('crm.new_stage')} maxLength={40} />
            <Button type="submit" variant="secondary" disabled={!newStage.trim()}><Plus className="size-4" aria-hidden />{t('crm.add_stage')}</Button>
          </form>
        )}
      </div>
    </Card>
  );
}

function NewPipeline() {
  const { t } = useTranslation();
  const { hasFeature, writable } = useOrg();
  const toast = useToast();
  const save = useSavePipeline();
  const [name, setName] = useState('');
  if (!writable) return null;
  if (!hasFeature('multi_pipeline')) {
    return <Card className="flex items-center gap-3 p-5 text-sm text-muted"><Lock className="size-4" aria-hidden />{t('crm.multi_pipeline_upgrade')}</Card>;
  }
  return (
    <Card className="p-5">
      <form className="flex flex-wrap gap-2" onSubmit={async (e) => {
        e.preventDefault();
        try { await save.mutateAsync({ name: name.trim() }); setName(''); toast.success(t('crm.pipeline_created')); } catch (err) { toast.error(errorMessage(err, t)); }
      }}>
        <Input className="flex-1" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('crm.new_pipeline')} aria-label={t('crm.new_pipeline')} maxLength={60} />
        <Button type="submit" loading={save.isPending} disabled={!name.trim()}><Plus className="size-4" aria-hidden />{t('crm.add_pipeline')}</Button>
      </form>
    </Card>
  );
}

function SourcesEditor() {
  const { t } = useTranslation();
  const { writable } = useOrg();
  const toast = useToast();
  const sources = useLeadSources();
  const save = useSaveSource();
  const [name, setName] = useState('');
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); } catch (e) { toast.error(errorMessage(e, t)); } };
  return (
    <Card>
      <CardHeader title={t('crm.sources_title')} description={t('crm.sources_subtitle')} />
      <div className="grid gap-3 p-5">
        <ul className="grid gap-2 sm:grid-cols-2">
          {(sources.data ?? []).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2">
              <span className="truncate text-sm text-text">{s.name}</span>
              <Switch label={<span className="sr-only">{t('crm.source_active', { name: s.name })}</span>} checked={s.is_active} disabled={!writable}
                onChange={(e) => run(() => save.mutateAsync({ id: s.id, is_active: e.target.checked }))} />
            </li>
          ))}
        </ul>
        {writable && (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await save.mutateAsync({ name: name.trim() }); setName(''); }); }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('crm.new_source')} aria-label={t('crm.new_source')} maxLength={60} />
            <Button type="submit" variant="secondary" disabled={!name.trim()}><Plus className="size-4" aria-hidden />{t('crm.add_source')}</Button>
          </form>
        )}
      </div>
    </Card>
  );
}
