import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Handshake } from 'lucide-react';
import { useOrg } from '@/lib/org';
import { formatINR } from '@/lib/format';
import { Card, CardHeader, EmptyState, ErrorState, Skeleton } from '@/components/ui';
import { useDeals, usePipelines } from '../api';
import { StageBadge } from './badges';

export function DealsCard({ contactId, companyId }: { contactId?: string; companyId?: string }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const filter: { contactId?: string; companyId?: string } = {};
  if (contactId) filter.contactId = contactId;
  if (companyId) filter.companyId = companyId;
  const q = useDeals(filter);
  const pipes = usePipelines();
  const stage = (id: string) => pipes.data?.flatMap((p) => p.stages).find((s) => s.id === id);
  return (
    <Card>
      <CardHeader title={t('crm.deals')} />
      {q.isPending ? <div className="p-4"><Skeleton className="h-10" /></div>
        : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <EmptyState icon={Handshake} title={t('crm.no_deals')} />
        : (
          <ul className="divide-y divide-border">
            {q.data.map((d) => {
              const s = stage(d.stage_id);
              return (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <Link to={`/${org.slug}/crm/pipeline?pipeline=${d.pipeline_id}&deal=${d.id}`} className="block truncate text-sm font-medium text-text hover:text-brand hover:underline">{d.title}</Link>
                    <span className="text-xs text-muted tabular-nums">{formatINR(Number(d.value), 0)}</span>
                  </div>
                  {s && <StageBadge name={s.name} kind={s.kind} />}
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}
