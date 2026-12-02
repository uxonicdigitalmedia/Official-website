import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCorners, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarDays, Handshake, Plus } from 'lucide-react';
import { lostReasonSchema } from '@uxonic/shared';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { formatDate, formatINR, formatINRShort } from '@/lib/format';
import type { StageRow } from '@/lib/database.types';
import { Avatar, Button, ConfirmDialog, Dialog, EmptyState, ErrorState, Field, PageHeader, PageSkeleton, Select, Textarea, cn, useToast } from '@/components/ui';
import { useDeals, useMoveDeal, usePersonName, usePipelines, type DealWithRefs, type PipelineWithStages } from '../api';
import { DealFormDialog } from './DealFormDialog';

type PendingMove = { deal: DealWithRefs; stage: StageRow; position: number };

export function PipelinePage() {
  const { t } = useTranslation();
  const pipes = usePipelines();
  const [params, setParams] = useSearchParams();
  if (pipes.isPending) return <PageSkeleton />;
  if (pipes.isError) return <ErrorState error={pipes.error} onRetry={() => pipes.refetch()} />;
  const pipeline = pipes.data.find((p) => p.id === params.get('pipeline')) ?? pipes.data[0];
  if (!pipeline) return <EmptyState icon={Handshake} title={t('crm.no_pipeline')} />;
  return (
    <Board
      key={pipeline.id}
      pipeline={pipeline}
      pipelines={pipes.data}
      onPipeline={(id) => { const n = new URLSearchParams(params); n.set('pipeline', id); n.delete('deal'); setParams(n, { replace: true }); }}
    />
  );
}

function Board({ pipeline, pipelines, onPipeline }: { pipeline: PipelineWithStages; pipelines: PipelineWithStages[]; onPipeline: (id: string) => void }) {
  const { t } = useTranslation();
  const { writable, can } = useOrg();
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const deals = useDeals({ pipelineId: pipeline.id });
  const move = useMoveDeal(pipeline.id);
  const [dragging, setDragging] = useState<DealWithRefs | null>(null);
  const [pending, setPending] = useState<PendingMove | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [lostError, setLostError] = useState<string | null>(null);
  const [newIn, setNewIn] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const byStage = useMemo(() => {
    const m = new Map<string, DealWithRefs[]>();
    for (const s of pipeline.stages) m.set(s.id, []);
    for (const d of deals.data ?? []) m.get(d.stage_id)?.push(d);
    for (const list of m.values()) list.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
    return m;
  }, [deals.data, pipeline.stages]);

  const openDealId = params.get('deal');
  const openDeal = (deals.data ?? []).find((d) => d.id === openDealId) ?? null;
  const setOpenDeal = (id: string | null) => { const n = new URLSearchParams(params); if (id) n.set('deal', id); else n.delete('deal'); setParams(n, { replace: true }); };
  const canMove = (d: DealWithRefs) => writable && (can('crm.leads.update_any') || d.owner_id === user?.id || d.created_by === user?.id);

  const doMove = async (m: PendingMove, reason?: string) => {
    try {
      await move.mutateAsync({ id: m.deal.id, stageId: m.stage.id, position: m.position, ...(reason ? { lostReason: reason } : {}) });
      if (m.stage.kind === 'won') toast.success(t('crm.deal_won', { title: m.deal.title }));
    } catch (e) {
      toast.error(errorMessage(e, t));
    }
  };

  const onDragStart = (e: DragStartEvent) => setDragging((deals.data ?? []).find((d) => d.id === e.active.id) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const deal = (deals.data ?? []).find((d) => d.id === e.active.id);
    if (!deal || !e.over) return;
    const overId = String(e.over.id);
    const targetStage = pipeline.stages.find((s) => s.id === overId) ?? pipeline.stages.find((s) => s.id === (deals.data ?? []).find((d) => d.id === overId)?.stage_id);
    if (!targetStage) return;
    const list = (byStage.get(targetStage.id) ?? []).filter((d) => d.id !== deal.id);
    const idx = overId === targetStage.id ? list.length : Math.max(0, list.findIndex((d) => d.id === overId));
    const before = list[idx - 1]?.position;
    const after = list[idx]?.position;
    const position = before === undefined && after === undefined ? 1000 : before === undefined ? after! - 1000 : after === undefined ? before + 1000 : (before + after) / 2;
    if (targetStage.id === deal.stage_id && Math.abs(position - deal.position) < 1e-9) return;
    const m = { deal, stage: targetStage, position };
    if (targetStage.id !== deal.stage_id && (targetStage.kind === 'won' || targetStage.kind === 'lost')) {
      setLostReason(''); setLostError(null); setPending(m);
      return;
    }
    void doMove(m);
  };

  const total = (deals.data ?? []).filter((d) => pipeline.stages.find((s) => s.id === d.stage_id)?.kind === 'open').reduce((a, d) => a + Number(d.value), 0);

  return (
    <>
      <PageHeader
        title={t('crm.pipeline')}
        description={deals.data ? t('crm.pipeline_summary', { value: formatINR(total, 0), count: (deals.data ?? []).length }) : undefined}
        actions={
          <>
            {pipelines.length > 1 && (
              <Select aria-label={t('crm.choose_pipeline')} value={pipeline.id} onChange={(e) => onPipeline(e.target.value)} className="h-11 w-52">
                {pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            )}
            {writable && <Button onClick={() => setNewIn(pipeline.stages.find((s) => s.kind === 'open')?.id ?? '')}><Plus className="size-4" aria-hidden />{t('crm.new_deal')}</Button>}
          </>
        }
      />
      {deals.isError ? <ErrorState error={deals.error} onRetry={() => deals.refetch()} /> : (
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}
          accessibility={{ screenReaderInstructions: { draggable: t('crm.dnd_instructions') } }}>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8" role="list" aria-label={t('crm.pipeline')}>
            {pipeline.stages.map((s) => (
              <Column key={s.id} stage={s} deals={byStage.get(s.id) ?? []} loading={deals.isPending} canAdd={writable && s.kind === 'open'}
                onAdd={() => setNewIn(s.id)} onOpen={(d) => setOpenDeal(d.id)} canMove={canMove} />
            ))}
          </div>
          <DragOverlay>{dragging ? <DealCard deal={dragging} overlay /> : null}</DragOverlay>
        </DndContext>
      )}

      <DealFormDialog open={!!newIn} onClose={() => setNewIn(null)} pipeline={pipeline} stageId={newIn ?? undefined} />
      <DealFormDialog key={openDeal?.id} open={!!openDeal} onClose={() => setOpenDeal(null)} pipeline={pipeline} deal={openDeal} />

      <ConfirmDialog open={pending?.stage.kind === 'won'} onClose={() => setPending(null)} tone="primary"
        title={t('crm.confirm_won_title')} description={pending ? t('crm.confirm_won_body', { title: pending.deal.title, value: formatINR(Number(pending.deal.value), 0) }) : undefined}
        confirmLabel={t('crm.mark_won')} loading={move.isPending}
        onConfirm={async () => { if (pending) await doMove(pending); setPending(null); }} />

      <Dialog open={pending?.stage.kind === 'lost'} onClose={() => setPending(null)} size="sm" title={t('crm.confirm_lost_title')}
        description={pending ? t('crm.confirm_lost_body', { title: pending.deal.title }) : undefined}>
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          const r = lostReasonSchema.safeParse({ reason: lostReason });
          if (!r.success) { setLostError(t(r.error.issues[0]?.message ?? 'validation.required')); return; }
          if (pending) await doMove(pending, r.data.reason);
          setPending(null);
        }}>
          <Field label={t('crm.f.lost_reason')} error={lostError ?? undefined}>
            <Textarea autoFocus rows={3} value={lostReason} onChange={(e) => setLostReason(e.target.value)} placeholder={t('crm.lost_reason_placeholder')} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPending(null)}>{t('common.cancel')}</Button>
            <Button type="submit" variant="danger" loading={move.isPending}>{t('crm.mark_lost')}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function Column({ stage, deals, loading, canAdd, onAdd, onOpen, canMove }: {
  stage: StageRow; deals: DealWithRefs[]; loading: boolean; canAdd: boolean; onAdd: () => void; onOpen: (d: DealWithRefs) => void; canMove: (d: DealWithRefs) => boolean;
}) {
  const { t } = useTranslation();
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const value = deals.reduce((a, d) => a + Number(d.value), 0);
  return (
    <section role="listitem" aria-label={stage.name}
      className={cn('flex w-72 shrink-0 flex-col rounded-lg border p-2', stage.kind === 'won' ? 'border-success/30 bg-success-soft/40' : stage.kind === 'lost' ? 'border-border bg-surface-2/60' : 'border-border bg-surface-2/40', isOver && 'ring-2 ring-brand')}>
      <header className="flex items-center justify-between gap-2 px-2 pt-1 pb-2">
        <div className="min-w-0">
          <h2 className="truncate text-sm">{stage.name} <span className="font-normal text-muted">· {deals.length}</span></h2>
          <p className="text-xs text-muted tabular-nums">{formatINRShort(value)}</p>
        </div>
        {canAdd && <Button variant="ghost" size="icon" className="size-8" onClick={onAdd} aria-label={t('crm.add_deal_to', { stage: stage.name })}><Plus className="size-4" aria-hidden /></Button>}
      </header>
      <SortableContext id={stage.id} items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="grid min-h-24 flex-1 content-start gap-2">
          {loading ? <div className="h-20 animate-pulse rounded-md bg-surface" />
            : deals.length === 0 ? <p className="rounded-md border border-dashed border-border-strong px-3 py-6 text-center text-xs text-muted">{t('crm.drop_here')}</p>
            : deals.map((d) => <SortableDeal key={d.id} deal={d} onOpen={() => onOpen(d)} disabled={!canMove(d)} />)}
        </div>
      </SortableContext>
    </section>
  );
}

function SortableDeal({ deal, onOpen, disabled }: { deal: DealWithRefs; onOpen: () => void; disabled: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id, disabled });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && 'opacity-40')} {...attributes} {...listeners}>
      <DealCard deal={deal} onOpen={onOpen} />
    </div>
  );
}

function DealCard({ deal, onOpen, overlay = false }: { deal: DealWithRefs; onOpen?: () => void; overlay?: boolean }) {
  const { org } = useOrg();
  const name = usePersonName();
  const owner = name(deal.owner_id);
  const late = deal.expected_close && new Date(deal.expected_close) < new Date() && !deal.won_at && !deal.lost_at;
  return (
    <article className={cn('rounded-md border border-border bg-surface p-3 shadow-sm', overlay && 'rotate-2 border-brand shadow-md', onOpen && 'cursor-pointer hover:border-border-strong')}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && onOpen) onOpen(); }}>
      <h3 className="line-clamp-2 text-sm font-semibold text-text">{deal.title}</h3>
      {(deal.contact || deal.company) && <p className="mt-0.5 truncate text-xs text-muted">{[deal.contact?.name, deal.company?.name].filter(Boolean).join(' · ')}</p>}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="font-display text-sm font-semibold text-text tabular-nums">{formatINR(Number(deal.value), 0)}</span>
        <span className="flex items-center gap-2">
          {deal.expected_close && <span className={cn('flex items-center gap-1 text-xs', late ? 'text-danger' : 'text-muted')}><CalendarDays className="size-3" aria-hidden />{formatDate(deal.expected_close, org.timezone).slice(0, 6)}</span>}
          <span title={owner}><Avatar name={owner} size="sm" /></span>
        </span>
      </div>
    </article>
  );
}
