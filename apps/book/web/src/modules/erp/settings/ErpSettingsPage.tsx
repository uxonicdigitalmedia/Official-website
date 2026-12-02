import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Star, Trash2 } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { errorMessage } from '@/lib/errors';
import { Badge, Button, Card, CardHeader, ConfirmDialog, ErrorState, Input, PageHeader, PermissionDenied, Skeleton, Switch, useToast } from '@/components/ui';
import { useCategories, useDeleteCategory, useSaveCategory, useSaveWarehouse, useWarehouses } from '../api';

/** Godowns / branches and product categories. */
export function ErpSettingsPage() {
  const { t } = useTranslation();
  const { can, writable } = useOrg();
  if (!can('erp.products.manage')) return <PermissionDenied />;
  return (
    <>
      <PageHeader title={t('erp.settings')} description={t('erp.settings_subtitle')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Godowns writable={writable} />
        <Categories writable={writable} />
      </div>
    </>
  );
}

function Godowns({ writable }: { writable: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useWarehouses();
  const save = useSaveWarehouse();
  const [name, setName] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };
  return (
    <Card>
      <CardHeader title={t('erp.godowns')} description={t('erp.godowns_hint')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <ul className="divide-y divide-border">
          {q.data.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Input aria-label={t('erp.godown_name')} defaultValue={w.name} disabled={!writable} className="h-9 min-w-40 flex-1"
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== w.name) void run(() => save.mutateAsync({ id: w.id, values: { name: v } }), t('common.saved')); }} />
              {w.is_default ? <Badge tone="brand"><Star className="size-3" aria-hidden />{t('erp.default')}</Badge>
                : <Switch label={t('erp.active')} checked={w.is_active} disabled={!writable} onChange={(e) => void run(() => save.mutateAsync({ id: w.id, values: { is_active: e.target.checked } }), t('common.saved'))} />}
            </li>
          ))}
        </ul>
      )}
      {writable && (
        <form className="flex gap-2 border-t border-border p-4" onSubmit={(e) => { e.preventDefault(); const v = name.trim(); if (!v) return; void run(() => save.mutateAsync({ values: { name: v } }), t('erp.godown_added')).then(() => setName('')); }}>
          <Input aria-label={t('erp.new_godown')} placeholder={t('erp.new_godown_placeholder')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-10" />
          <Button type="submit" variant="secondary" loading={save.isPending}><Plus className="size-4" aria-hidden />{t('common.add')}</Button>
        </form>
      )}
    </Card>
  );
}

function Categories({ writable }: { writable: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const q = useCategories();
  const save = useSaveCategory();
  const del = useDeleteCategory();
  const [name, setName] = useState('');
  const [remove, setRemove] = useState<{ id: string; name: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); } catch (e) { toast.error(errorMessage(e, t)); } };
  return (
    <Card>
      <CardHeader title={t('erp.categories')} description={t('erp.categories_hint')} />
      {q.isPending ? <div className="p-5"><Skeleton className="h-24" /></div> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <p className="px-5 py-4 text-sm text-muted">{t('erp.no_categories')}</p> : (
        <ul className="divide-y divide-border">
          {q.data.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
              <span className="text-text">{c.name}</span>
              {writable && <Button variant="ghost" size="icon" className="size-8" aria-label={t('erp.delete_category', { name: c.name })} onClick={() => setRemove(c)}><Trash2 className="size-4" aria-hidden /></Button>}
            </li>
          ))}
        </ul>
      )}
      {writable && (
        <form className="flex gap-2 border-t border-border p-4" onSubmit={(e) => { e.preventDefault(); const v = name.trim(); if (!v) return; void run(() => save.mutateAsync(v), t('erp.category_added')).then(() => setName('')); }}>
          <Input aria-label={t('erp.new_category')} placeholder={t('erp.new_category_placeholder')} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className="h-10" />
          <Button type="submit" variant="secondary" loading={save.isPending}><Plus className="size-4" aria-hidden />{t('common.add')}</Button>
        </form>
      )}
      <ConfirmDialog open={!!remove} onClose={() => setRemove(null)} loading={del.isPending} title={t('erp.delete_category', { name: remove?.name ?? '' })}
        description={t('erp.delete_category_body')} confirmLabel={t('common.delete')}
        onConfirm={async () => { await run(() => del.mutateAsync(remove!.id), t('crm.deleted')); setRemove(null); }} />
    </Card>
  );
}
