import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileUp } from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { Button, Dialog, Select, Table, Td, Th, useToast } from '@/components/ui';
import { useImportLeads } from '../api';
import { IMPORT_FIELDS, applyMapping, downloadText, guessMapping, parseCsv, toCsv, type ColumnMap, type ParsedCsv } from '../csv';

const MAX_ROWS = 2000;

export function ImportLeadsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const imp = useImportLeads();
  const [file, setFile] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [map, setMap] = useState<ColumnMap>({});
  const [result, setResult] = useState<{ inserted: number; skipped: { row: number; reason: string }[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => { setFile(null); setParsed(null); setMap({}); setResult(null); setError(null); };
  const close = () => { reset(); onClose(); };

  const onFile = async (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setError(t('crm.import_too_big')); return; }
    const p = parseCsv(await f.text());
    if (p.headers.length === 0 || p.rows.length === 0) { setError(t('crm.import_empty')); return; }
    if (p.rows.length > MAX_ROWS) { setError(t('crm.import_too_many', { max: formatNumber(MAX_ROWS) })); return; }
    setFile(f.name); setParsed(p); setMap(guessMapping(p.headers));
  };

  const rows = parsed ? applyMapping(parsed.rows, map) : [];
  const hasName = Object.values(map).includes('name');

  const run = async () => {
    try {
      const r = await imp.mutateAsync(rows);
      setResult(r);
      toast.success(t('crm.import_done', { count: r.inserted }));
    } catch (e) {
      setError(errorMessage(e, t));
    }
  };

  const template = () => downloadText('leads-template.csv', toCsv([{ name: 'Priya Raman', phone: '+91 98430 21717', email: 'priya@example.com', company_name: 'Nila Studios', source: 'Instagram', status: 'new', priority: 'medium', notes: 'Wants a website' }], [...IMPORT_FIELDS]));

  return (
    <Dialog open={open} onClose={close} size="lg" title={t('crm.import_title')} description={t('crm.import_subtitle')}>
      {result ? (
        <div className="grid gap-4">
          <p className="text-sm text-text">{t('crm.import_result', { inserted: result.inserted, skipped: result.skipped.length })}</p>
          {result.skipped.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-md border border-border">
              <Table>
                <thead><tr><Th>{t('crm.import_row')}</Th><Th>{t('crm.import_reason')}</Th></tr></thead>
                <tbody>{result.skipped.map((s) => <tr key={s.row}><Td>{s.row}</Td><Td>{t(`crm.import_reasons.${s.reason}`)}</Td></tr>)}</tbody>
              </Table>
            </div>
          )}
          <div className="flex justify-end gap-2"><Button onClick={close}>{t('common.done')}</Button></div>
        </div>
      ) : !parsed ? (
        <div className="grid gap-4">
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border-strong px-6 py-10 text-center hover:border-brand">
            <FileUp className="size-8 text-muted" aria-hidden />
            <span className="text-sm font-semibold text-text">{t('crm.import_choose')}</span>
            <span className="text-xs text-muted">{t('crm.import_hint', { max: formatNumber(MAX_ROWS) })}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
          </label>
          {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <Button variant="ghost" size="sm" className="justify-self-start" onClick={template}>{t('crm.import_template')}</Button>
        </div>
      ) : (
        <div className="grid gap-4">
          <p className="text-sm text-muted">{t('crm.import_mapping', { file, count: parsed.rows.length })}</p>
          <div className="grid max-h-72 gap-2 overflow-y-auto pr-1">
            {parsed.headers.map((h) => (
              <div key={h} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_200px]">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-text">{h}</div>
                  <div className="truncate text-xs text-muted">{parsed.rows.slice(0, 3).map((r) => r[h]).filter(Boolean).join(' · ') || '—'}</div>
                </div>
                <Select aria-label={t('crm.import_map_column', { column: h })} value={map[h] ?? ''} className="h-9"
                  onChange={(e) => setMap((m) => ({ ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v === e.target.value ? '' : v])), [h]: e.target.value as ColumnMap[string] }))}>
                  <option value="">{t('crm.import_skip_column')}</option>
                  {IMPORT_FIELDS.map((f) => <option key={f} value={f}>{t(`crm.import_fields.${f}`)}</option>)}
                </Select>
              </div>
            ))}
          </div>
          {!hasName && <p className="text-sm text-danger">{t('crm.import_need_name')}</p>}
          <p className="text-xs text-muted">{t('crm.import_duplicates')}</p>
          {error && <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button variant="secondary" onClick={reset}>{t('common.back')}</Button>
            <Button onClick={run} loading={imp.isPending} disabled={!hasName || rows.length === 0}>{t('crm.import_run', { count: rows.length })}</Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
