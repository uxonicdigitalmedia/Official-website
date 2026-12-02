import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase, ORG_ASSETS_BUCKET } from '@/lib/supabase';
import { unwrap, unwrapMaybe } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import type { BillTo, DocItemRow, ExpenseRow, ExpenseStatus, InvoiceRow, Json, PaymentMethod, QuotationRow } from '@/lib/database.types';

export type DocKind = 'invoice' | 'quotation';
export const PAGE_SIZE = 25;

const TABLE = { invoice: 'invoices', quotation: 'quotations' } as const;
const ITEMS = { invoice: 'invoice_items', quotation: 'quotation_items' } as const;

function useKeys() {
  const { org } = useOrg();
  return { orgId: org.id, base: ['billing', org.id] as const };
}
function useInvalidate() {
  const qc = useQueryClient();
  const { base } = useKeys();
  return (...parts: string[]) => qc.invalidateQueries({ queryKey: [...base, ...parts] });
}
function searchTerm(q: string): string {
  return q.replace(/[,()*\\%]/g, ' ').trim().slice(0, 80);
}

/** Normalised document for the UI (invoice or quotation). */
export type Doc = (InvoiceRow | QuotationRow) & { kind: DocKind; end_date: string };
function normalise(kind: DocKind, row: InvoiceRow | QuotationRow): Doc {
  return { ...row, kind, end_date: kind === 'invoice' ? (row as InvoiceRow).due_date : (row as QuotationRow).valid_until };
}

// ---------------------------------------------------------------- lists
export type DocFilters = { q?: string; status?: string; from?: string; to?: string; page?: number; contactId?: string; companyId?: string };

export function useDocuments(kind: DocKind, f: DocFilters) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, kind, 'list', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from(TABLE[kind]).select('*', { count: 'exact' }).eq('org_id', orgId);
      const term = searchTerm(f.q ?? '');
      if (term) q = q.or(`number.ilike.%${term}%,bill_to->>name.ilike.%${term}%`);
      if (f.status) q = q.eq('status', f.status as never);
      if (f.from) q = q.gte('issue_date', f.from);
      if (f.to) q = q.lte('issue_date', f.to);
      if (f.contactId) q = q.eq('contact_id', f.contactId);
      if (f.companyId) q = q.eq('company_id', f.companyId);
      const res = await q.order('issue_date', { ascending: false }).order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: (unwrap(res) as (InvoiceRow | QuotationRow)[]).map((r) => normalise(kind, r)), total: res.count ?? 0, page };
    },
  });
}

export function useDocument(kind: DocKind, id: string | undefined) {
  const { base } = useKeys();
  return useQuery({
    queryKey: [...base, kind, 'one', id],
    enabled: !!id,
    queryFn: async () => {
      const row = unwrapMaybe(await supabase.from(TABLE[kind]).select('*').eq('id', id!).maybeSingle()) as InvoiceRow | QuotationRow | null;
      if (!row) return null;
      const items = unwrap(await supabase.from(ITEMS[kind]).select('*').eq('document_id', id!).order('position')) as DocItemRow[];
      return { doc: normalise(kind, row), items };
    },
  });
}

// ---------------------------------------------------------------- write
export type DocItemInput = { product_id?: string | undefined; description: string; hsn_sac?: string | undefined; quantity: number; unit?: string | undefined; rate: number; discount_pct: number; tax_rate: number };
export type DocHeaderInput = {
  contact_id?: string | undefined; company_id?: string | undefined; deal_id?: string | undefined; quotation_id?: string | undefined;
  bill_to: BillTo; place_of_supply: string; issue_date: string; due_date: string; notes?: string | undefined; terms?: string | undefined; warehouse_id?: string | undefined;
};

export function useSaveDocument(kind: DocKind) {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; header: DocHeaderInput; items: DocItemInput[] }) =>
      unwrap(await supabase.rpc('save_billing_document', {
        p_kind: kind, p_id: v.id ?? null, p_header: { ...v.header, org_id: orgId } as unknown as Json, p_items: v.items as unknown as Json,
      })),
    onSuccess: () => invalidate(kind),
  });
}

export function useIssueDocument(kind: DocKind) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('issue_document', { p_kind: kind, p_id: id })),
    onSuccess: () => { void invalidate(kind); void invalidate('overview'); },
  });
}

export function useDeleteDraft(kind: DocKind) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from(TABLE[kind]).delete().eq('id', id).eq('status', 'draft').select('id'));
      if (!rows.length) throw Object.assign(new Error('forbidden'), { code: '42501' });
    },
    onSuccess: () => invalidate(kind),
  });
}

export function useDecideQuote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; status: 'accepted' | 'rejected' }) => unwrap(await supabase.rpc('decide_quotation', { p_id: v.id, p_status: v.status })),
    onSuccess: () => invalidate('quotation'),
  });
}

export function useConvertQuote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('convert_quote_to_invoice', { p_id: id })),
    onSuccess: () => { void invalidate('quotation'); void invalidate('invoice'); },
  });
}

export function useVoidInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; reason: string }) => unwrap(await supabase.rpc('void_invoice', { p_id: v.id, p_reason: v.reason })),
    onSuccess: () => { void invalidate('invoice'); void invalidate('overview'); },
  });
}

// ---------------------------------------------------------------- PDF / email (Edge Function)
async function callDocFn(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('billing-document', { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const b = (await error.context.json().catch(() => null)) as { error?: string } | null;
      throw Object.assign(new Error(b?.error ?? 'generic'), { code: b?.error });
    }
    throw error;
  }
  return data;
}

export function useDownloadPdf() {
  return useMutation({
    mutationFn: async (v: { kind: DocKind; id: string; fileName: string }) => {
      const { data, error } = await supabase.functions.invoke('billing-document', { body: { kind: v.kind, id: v.id, action: 'pdf' } });
      if (error) throw error;
      const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = v.fileName; document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    },
  });
}

export function useSendDocument(kind: DocKind) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; action: 'email' | 'remind'; to: string; message?: string }) => callDocFn({ kind, id: v.id, action: v.action, to: v.to, message: v.message }),
    onSuccess: () => invalidate(kind),
  });
}

// ---------------------------------------------------------------- payments
export type PaymentWithInvoice = { id: string; amount: number; paid_on: string; method: PaymentMethod; reference: string | null; notes: string | null; invoice_id: string; invoice: { id: string; number: string | null; bill_to: BillTo } | null };

export function usePayments(f: { invoiceId?: string; from?: string; to?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'payments', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('payments').select('*, invoice:invoices(id, number, bill_to)', { count: 'exact' }).eq('org_id', orgId);
      if (f.invoiceId) q = q.eq('invoice_id', f.invoiceId);
      if (f.from) q = q.gte('paid_on', f.from);
      if (f.to) q = q.lte('paid_on', f.to);
      const res = await q.order('paid_on', { ascending: false }).order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as unknown as PaymentWithInvoice[], total: res.count ?? 0, page };
    },
  });
}

export function useRecordPayment() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { invoiceId: string; amount: number; paidOn: string; method: PaymentMethod; reference?: string | undefined; notes?: string | undefined }) =>
      unwrap(await supabase.from('payments').insert({
        org_id: orgId, invoice_id: v.invoiceId, amount: v.amount, paid_on: v.paidOn, method: v.method,
        reference: v.reference ?? null, notes: v.notes ?? null, created_by: user!.id,
      })),
    onSuccess: () => { void invalidate('payments'); void invalidate('invoice'); void invalidate('overview'); },
  });
}

export function useDeletePayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('payments').delete().eq('id', id).select('id'));
      if (!rows.length) throw Object.assign(new Error('forbidden'), { code: '42501' });
    },
    onSuccess: () => { void invalidate('payments'); void invalidate('invoice'); void invalidate('overview'); },
  });
}

// ---------------------------------------------------------------- expenses
export function useExpenseCategories() {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'expense-categories'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('expense_categories').select('*').eq('org_id', orgId).order('sort_order').order('name')),
  });
}

export function useExpenses(f: { status?: string; from?: string; to?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'expenses', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('expenses').select('*', { count: 'exact' }).eq('org_id', orgId);
      if (f.status) q = q.eq('status', f.status as never);
      if (f.from) q = q.gte('expense_date', f.from);
      if (f.to) q = q.lte('expense_date', f.to);
      const res = await q.order('expense_date', { ascending: false }).order('created_at', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as ExpenseRow[], total: res.count ?? 0, page };
    },
  });
}

export const RECEIPT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as const;
export const RECEIPT_MAX = 5 * 1024 * 1024;

export function useSaveExpense() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; values: Partial<ExpenseRow>; receipt?: File | null }) => {
      let receipt_path = v.values.receipt_path ?? null;
      if (v.receipt) {
        if (!(RECEIPT_TYPES as readonly string[]).includes(v.receipt.type)) throw Object.assign(new Error('receipt_type'), { code: 'receipt_type' });
        if (v.receipt.size > RECEIPT_MAX) throw Object.assign(new Error('receipt_size'), { code: 'receipt_size' });
        const ext = v.receipt.type === 'application/pdf' ? 'pdf' : v.receipt.type.split('/')[1];
        const path = `${orgId}/receipts/${user!.id}/${Date.now()}.${ext}`;
        const { error } = await supabase.storage.from(ORG_ASSETS_BUCKET).upload(path, v.receipt, { contentType: v.receipt.type });
        if (error) throw error;
        receipt_path = path;
      }
      const values = { ...v.values, receipt_path };
      if (v.id) {
        const rows = unwrap(await supabase.from('expenses').update(values).eq('id', v.id).select('id'));
        if (!rows.length) throw Object.assign(new Error('forbidden'), { code: '42501' });
        return;
      }
      unwrap(await supabase.from('expenses').insert({ ...values, org_id: orgId, submitted_by: user!.id } as never));
    },
    onSuccess: () => { void invalidate('expenses'); void invalidate('report'); },
  });
}

export function useDecideExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; status: ExpenseStatus; reason?: string }) => {
      const rows = unwrap(await supabase.from('expenses').update({ status: v.status, reject_reason: v.reason ?? null }).eq('id', v.id).select('id'));
      if (!rows.length) throw Object.assign(new Error('forbidden'), { code: '42501' });
    },
    onSuccess: () => invalidate('expenses'),
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('expenses').delete().eq('id', id).select('id'));
      if (!rows.length) throw Object.assign(new Error('forbidden'), { code: '42501' });
    },
    onSuccess: () => invalidate('expenses'),
  });
}

export function useReceiptUrl() {
  return useMutation({
    mutationFn: async (path: string) => {
      const { data, error } = await supabase.storage.from(ORG_ASSETS_BUCKET).createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, '_blank', 'noopener');
    },
  });
}

// ---------------------------------------------------------------- dashboards, reports, statement
export function useBillingOverview(enabled = true) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'overview'], enabled, queryFn: async () => unwrap(await supabase.rpc('billing_overview', { p_org: orgId })) });
}

export function useBillingReport(from: string, to: string) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'report', from, to],
    placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await supabase.rpc('billing_report', { p_org: orgId, p_from: from, p_to: to })),
  });
}

export function useStatement(contactId?: string, companyId?: string) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'statement', contactId, companyId],
    enabled: !!(contactId || companyId),
    queryFn: async () => unwrap(await supabase.rpc('customer_statement', { p_org: orgId, p_contact: contactId ?? null, p_company: companyId ?? null })),
  });
}

/** Billing details to prefill "Bill to" from a CRM contact or company. */
export function useCustomerDetails() {
  return useMutation({
    mutationFn: async (v: { contactId?: string; companyId?: string }): Promise<{ billTo: BillTo; companyId?: string }> => {
      if (v.contactId) {
        const c = unwrap(await supabase.from('contacts').select('name, email, phone, company:companies(id, name, gstin, state_code, address, email, phone)').eq('id', v.contactId).single()) as unknown as {
          name: string; email: string | null; phone: string | null;
          company: { id: string; name: string; gstin: string | null; state_code: string | null; address: Record<string, string>; email: string | null; phone: string | null } | null;
        };
        const co = c.company;
        return {
          billTo: {
            name: co?.name ?? c.name, email: c.email ?? co?.email ?? undefined, phone: c.phone ?? co?.phone ?? undefined,
            gstin: co?.gstin ?? undefined, state_code: co?.state_code ?? undefined, ...(co?.address ?? {}),
          },
          ...(co ? { companyId: co.id } : {}),
        };
      }
      const co = unwrap(await supabase.from('companies').select('id, name, gstin, state_code, address, email, phone').eq('id', v.companyId!).single());
      return { billTo: { name: co.name, email: co.email ?? undefined, phone: co.phone ?? undefined, gstin: co.gstin ?? undefined, state_code: co.state_code ?? undefined, ...(co.address ?? {}) }, companyId: co.id };
    },
  });
}
