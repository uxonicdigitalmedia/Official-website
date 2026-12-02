import { printTablePdf } from '@/lib/printPdf';
import Papa from 'papaparse';

export const IMPORT_FIELDS = ['name', 'phone', 'email', 'company_name', 'source', 'status', 'priority', 'notes'] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];
export type ColumnMap = Record<string, ImportField | ''>;

const ALIASES: Record<ImportField, string[]> = {
  name: ['name', 'full name', 'lead name', 'customer name', 'contact name', 'customer', 'client'],
  phone: ['phone', 'mobile', 'phone number', 'mobile number', 'contact number', 'whatsapp', 'number', 'cell'],
  email: ['email', 'e-mail', 'email address', 'mail'],
  company_name: ['company', 'company name', 'business', 'organisation', 'organization', 'firm'],
  source: ['source', 'lead source', 'channel'],
  status: ['status', 'stage', 'lead status'],
  priority: ['priority'],
  notes: ['notes', 'note', 'remarks', 'comments', 'description', 'requirement'],
};

export type ParsedCsv = { headers: string[]; rows: Record<string, string>[] };

export function parseCsv(text: string): ParsedCsv {
  const res = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: (h) => h.trim() });
  const headers = (res.meta.fields ?? []).filter((h) => h !== '');
  return { headers, rows: res.data };
}

/** Guess which column is which from common header names (English, as used in Excel/Sheets exports). */
export function guessMapping(headers: string[]): ColumnMap {
  const map: ColumnMap = {};
  const used = new Set<ImportField>();
  for (const h of headers) {
    const key = h.toLowerCase().replace(/[_*]+/g, ' ').replace(/\s+/g, ' ').trim();
    const field = IMPORT_FIELDS.find((f) => !used.has(f) && ALIASES[f].includes(key));
    map[h] = field ?? '';
    if (field) used.add(field);
  }
  return map;
}

export function applyMapping(rows: Record<string, string>[], map: ColumnMap): Record<string, string>[] {
  return rows
    .map((r) => {
      const out: Record<string, string> = {};
      for (const [col, field] of Object.entries(map)) {
        if (field && r[col] != null && String(r[col]).trim() !== '') out[field] = String(r[col]).trim();
      }
      return out;
    })
    .filter((r) => Object.keys(r).length > 0);
}

/** CSV text with a BOM so Excel opens Tamil/₹ characters correctly. Guards against formula injection. */
export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const safe = (v: unknown) => {
    let s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return s;
  };
  return '\uFEFF' + Papa.unparse({ fields: columns, data: rows.map((r) => columns.map((c) => safe(r[c]))) });
}

export function downloadText(filename: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printCsvPdf(filename: string, text: string) {
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), { skipEmptyLines: true });
  printTablePdf(filename.replace(/\.csv$/i, '').replace(/[-_]/g, ' '), parsed.data);
}
