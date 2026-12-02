import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { unwrap, unwrapMaybe } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import type {
  ActivityRow, CompanyRow, ContactRow, CrmPriority, DealRow, Json, LeadRow, LeadStatus, StageRow, TaskRow, TaskStatus,
} from '@/lib/database.types';

export const PAGE_SIZE = 25;

/** PostgREST `or=(...)` filters break on commas/parentheses — strip them from user search text. */
export function searchTerm(q: string): string {
  return q.replace(/[,()*\\%]/g, ' ').trim().slice(0, 80);
}

function useCrmKeys() {
  const { org } = useOrg();
  return { orgId: org.id, base: ['crm', org.id] as const };
}

function useInvalidate() {
  const qc = useQueryClient();
  const { base } = useCrmKeys();
  return (...parts: string[]) => qc.invalidateQueries({ queryKey: [...base, ...parts] });
}

function assertChanged<T>(rows: T[] | null): T {
  if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' }); // RLS filtered it
  return rows[0]!;
}

// ---------------------------------------------------------------- reference data
export type Person = { user_id: string; name: string; role: string; status: string };

/** Workspace members (for owner / assignee pickers and names in lists). */
export function usePeople() {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'people'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Person[]> => {
      const rows = unwrap(
        await supabase.from('memberships').select('user_id, role, status, profile:profiles!memberships_profile_fk(full_name, email)').eq('org_id', orgId),
      ) as unknown as { user_id: string; role: string; status: string; profile: { full_name: string | null; email: string | null } | null }[];
      return rows
        .map((r) => ({ user_id: r.user_id, role: r.role, status: r.status, name: r.profile?.full_name || r.profile?.email || '—' }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });
}

export function usePersonName() {
  const people = usePeople();
  return (id: string | null | undefined) => (id ? people.data?.find((p) => p.user_id === id)?.name ?? '—' : '—');
}

export function useLeadSources() {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'sources'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('lead_sources').select('*').eq('org_id', orgId).order('sort_order').order('name')),
  });
}

export function usePipelines() {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'pipelines'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const [pipes, stages] = await Promise.all([
        supabase.from('pipelines').select('*').eq('org_id', orgId).order('is_default', { ascending: false }).order('sort_order').order('created_at'),
        supabase.from('pipeline_stages').select('*').eq('org_id', orgId).order('position'),
      ]);
      const st = unwrap(stages);
      return unwrap(pipes).map((p) => ({ ...p, stages: st.filter((s) => s.pipeline_id === p.id) }));
    },
  });
}
export type PipelineWithStages = NonNullable<ReturnType<typeof usePipelines>['data']>[number];

// ---------------------------------------------------------------- leads
export type LeadFilters = {
  q?: string;
  status?: LeadStatus | '';
  source?: string;
  owner?: string;
  priority?: CrmPriority | '';
  followUp?: '' | 'overdue' | 'today' | 'week';
  from?: string; // yyyy-mm-dd
  to?: string;
  sort?: 'created_at' | 'name' | 'follow_up_at' | 'status' | 'priority';
  dir?: 'asc' | 'desc';
  page?: number;
};

export function useLeads(f: LeadFilters) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'leads', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('leads').select('*', { count: 'exact' }).eq('org_id', orgId);
      const term = searchTerm(f.q ?? '');
      if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,company_name.ilike.%${term}%`);
      if (f.status) q = q.eq('status', f.status);
      else q = q.neq('status', 'converted');
      if (f.source) q = q.eq('source_id', f.source);
      if (f.owner) q = q.eq('owner_id', f.owner);
      if (f.priority) q = q.eq('priority', f.priority);
      if (f.from) q = q.gte('created_at', new Date(`${f.from}T00:00:00`).toISOString());
      if (f.to) q = q.lt('created_at', new Date(new Date(`${f.to}T00:00:00`).getTime() + 86_400_000).toISOString());
      if (f.followUp) {
        const now = new Date();
        const end = new Date(now);
        if (f.followUp === 'overdue') q = q.lt('follow_up_at', now.toISOString());
        else {
          end.setHours(23, 59, 59, 999);
          if (f.followUp === 'week') end.setDate(end.getDate() + 7);
          q = q.lte('follow_up_at', end.toISOString()).not('follow_up_at', 'is', null);
        }
      }
      const sort = f.sort ?? 'created_at';
      q = q.order(sort, { ascending: (f.dir ?? (sort === 'name' || sort === 'follow_up_at' ? 'asc' : 'desc')) === 'asc', nullsFirst: false });
      if (sort !== 'created_at') q = q.order('created_at', { ascending: false });
      const res = await q.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res), total: res.count ?? 0, page };
    },
  });
}

export function useLead(id: string | undefined) {
  const { base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'leads', 'one', id],
    enabled: !!id,
    queryFn: async () => unwrapMaybe(await supabase.from('leads').select('*').eq('id', id!).maybeSingle()),
  });
}

type LeadWrite = Partial<Pick<LeadRow, 'name' | 'phone' | 'email' | 'company_name' | 'source_id' | 'status' | 'priority' | 'owner_id' | 'follow_up_at' | 'notes'>>;

export function useSaveLead() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: LeadWrite }): Promise<LeadRow> => {
      if (id) return assertChanged(unwrap(await supabase.from('leads').update(values).eq('id', id).select()));
      return unwrap(
        await supabase.from('leads').insert({ ...values, name: values.name!, owner_id: values.owner_id!, org_id: orgId, created_by: user!.id }).select().single(),
      );
    },
    onSuccess: () => { void invalidate('leads'); void invalidate('overview'); },
  });
}

export function useBulkUpdateLeads() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ ids, values }: { ids: string[]; values: Pick<LeadWrite, 'owner_id' | 'status'> }) =>
      unwrap(await supabase.from('leads').update(values).in('id', ids).select('id')).length,
    onSuccess: () => invalidate('leads'),
  });
}

export function useSoftDelete(table: 'leads' | 'contacts' | 'companies' | 'deals' | 'tasks') {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (ids: string[]) => unwrap(await supabase.rpc('crm_soft_delete', { p_table: table, p_ids: ids })),
    onSuccess: () => { void invalidate(table); void invalidate('overview'); },
  });
}

export function useConvertLead() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { leadId: string; createCompany: boolean; dealTitle?: string | undefined; dealValue?: number | undefined }) =>
      unwrap(await supabase.rpc('convert_lead', {
        p_lead: v.leadId, p_create_company: v.createCompany, p_deal_title: v.dealTitle ?? null, p_deal_value: v.dealValue ?? null,
      })),
    onSuccess: () => { void invalidate('leads'); void invalidate('contacts'); void invalidate('companies'); void invalidate('deals'); void invalidate('overview'); },
  });
}

export function useImportLeads() {
  const { orgId } = useCrmKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (rows: Record<string, string>[]) => unwrap(await supabase.rpc('import_leads', { p_org: orgId, p_rows: rows as unknown as Json })),
    onSuccess: () => { void invalidate('leads'); void invalidate('overview'); },
  });
}

export function useExport() {
  const { orgId } = useCrmKeys();
  return useMutation({
    mutationFn: async (kind: 'leads' | 'contacts') =>
      unwrap(await supabase.rpc(kind === 'leads' ? 'export_leads' : 'export_contacts', { p_org: orgId })),
  });
}

// ---------------------------------------------------------------- contacts & companies
export type ContactWithCompany = ContactRow & { company: Pick<CompanyRow, 'id' | 'name'> | null };

export function useContacts(f: { q?: string; company?: string; page?: number }) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'contacts', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('contacts').select('*, company:companies(id, name)', { count: 'exact' }).eq('org_id', orgId);
      const term = searchTerm(f.q ?? '');
      if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,designation.ilike.%${term}%`);
      if (f.company) q = q.eq('company_id', f.company);
      const res = await q.order('name').range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as unknown as ContactWithCompany[], total: res.count ?? 0, page };
    },
  });
}

export function useContact(id: string | undefined) {
  const { base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'contacts', 'one', id],
    enabled: !!id,
    queryFn: async () =>
      unwrapMaybe(await supabase.from('contacts').select('*, company:companies(id, name)').eq('id', id!).maybeSingle()) as ContactWithCompany | null,
  });
}

type ContactWrite = Partial<Pick<ContactRow, 'name' | 'email' | 'phone' | 'designation' | 'company_id' | 'owner_id' | 'notes'>>;
export function useSaveContact() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: ContactWrite }): Promise<ContactRow> => {
      if (id) return assertChanged(unwrap(await supabase.from('contacts').update(values).eq('id', id).select()));
      return unwrap(await supabase.from('contacts').insert({ ...values, name: values.name!, org_id: orgId, created_by: user!.id }).select().single());
    },
    onSuccess: () => { void invalidate('contacts'); void invalidate('companies'); },
  });
}

export function useCompanies(f: { q?: string; page?: number; all?: boolean }) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'companies', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('companies').select('*, contacts(count), deals(count)', { count: 'exact' }).eq('org_id', orgId);
      const term = searchTerm(f.q ?? '');
      if (term) q = q.or(`name.ilike.%${term}%,industry.ilike.%${term}%,email.ilike.%${term}%`);
      q = q.order('name');
      const res = f.all ? await q.limit(500) : await q.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return {
        rows: unwrap(res) as unknown as (CompanyRow & { contacts: { count: number }[]; deals: { count: number }[] })[],
        total: res.count ?? 0,
        page,
      };
    },
  });
}

export function useCompany(id: string | undefined) {
  const { base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'companies', 'one', id],
    enabled: !!id,
    queryFn: async () => unwrapMaybe(await supabase.from('companies').select('*').eq('id', id!).maybeSingle()),
  });
}

type CompanyWrite = Partial<Pick<CompanyRow, 'name' | 'industry' | 'phone' | 'email' | 'website' | 'gstin' | 'owner_id' | 'notes'>>;
export function useSaveCompany() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: CompanyWrite }): Promise<CompanyRow> => {
      if (id) return assertChanged(unwrap(await supabase.from('companies').update(values).eq('id', id).select()));
      return unwrap(await supabase.from('companies').insert({ ...values, name: values.name!, org_id: orgId, created_by: user!.id }).select().single());
    },
    onSuccess: () => invalidate('companies'),
  });
}

/** Small lists for pickers. */
export function useContactOptions(q: string) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'contacts', 'options', q],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('contacts').select('id, name, email, company_id').eq('org_id', orgId);
      const term = searchTerm(q);
      if (term) query = query.or(`name.ilike.%${term}%,email.ilike.%${term}%`);
      return unwrap(await query.order('name').limit(20));
    },
  });
}

export function useCompanyOptions(q: string) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'companies', 'options', q],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase.from('companies').select('id, name').eq('org_id', orgId);
      const term = searchTerm(q);
      if (term) query = query.ilike('name', `%${term}%`);
      return unwrap(await query.order('name').limit(20));
    },
  });
}

// ---------------------------------------------------------------- deals
export type DealWithRefs = DealRow & { contact: { id: string; name: string } | null; company: { id: string; name: string } | null };

export function useDeals(filter: { pipelineId?: string; contactId?: string; companyId?: string }) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'deals', filter],
    enabled: !!(filter.pipelineId || filter.contactId || filter.companyId),
    queryFn: async () => {
      let q = supabase.from('deals').select('*, contact:contacts(id, name), company:companies(id, name)').eq('org_id', orgId);
      if (filter.pipelineId) q = q.eq('pipeline_id', filter.pipelineId);
      if (filter.contactId) q = q.eq('contact_id', filter.contactId);
      if (filter.companyId) q = q.eq('company_id', filter.companyId);
      return unwrap(await q.order('position').order('created_at').limit(1000)) as unknown as DealWithRefs[];
    },
  });
}

type DealWrite = Partial<Pick<DealRow, 'pipeline_id' | 'stage_id' | 'title' | 'value' | 'contact_id' | 'company_id' | 'owner_id' | 'expected_close' | 'probability' | 'lost_reason' | 'position'>>;

export function useSaveDeal() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: DealWrite }): Promise<DealRow> => {
      if (id) return assertChanged(unwrap(await supabase.from('deals').update(values).eq('id', id).select()));
      return unwrap(
        await supabase.from('deals').insert({
          ...values, org_id: orgId, created_by: user!.id, title: values.title!, owner_id: values.owner_id!,
          pipeline_id: values.pipeline_id!, stage_id: values.stage_id!,
        }).select().single(),
      );
    },
    onSuccess: () => { void invalidate('deals'); void invalidate('overview'); },
  });
}

/** Drag-and-drop: optimistic move with rollback if the database refuses. */
export function useMoveDeal(pipelineId: string) {
  const qc = useQueryClient();
  const { base } = useCrmKeys();
  const key = [...base, 'deals', { pipelineId }];
  return useMutation({
    mutationFn: async (v: { id: string; stageId: string; position: number; lostReason?: string }) =>
      assertChanged(unwrap(await supabase.from('deals').update({
        stage_id: v.stageId, position: v.position, ...(v.lostReason ? { lost_reason: v.lostReason } : {}),
      }).eq('id', v.id).select())),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<DealWithRefs[]>(key);
      qc.setQueryData<DealWithRefs[]>(key, (old) => old?.map((d) => (d.id === v.id ? { ...d, stage_id: v.stageId, position: v.position } : d)));
      return { prev };
    },
    onError: (_e, _v, ctx) => { if (ctx?.prev) qc.setQueryData(key, ctx.prev); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: [...base, 'overview'] }); },
  });
}

// ---------------------------------------------------------------- tasks
export type TaskView = 'mine' | 'team' | 'today' | 'overdue' | 'upcoming' | 'done';
export type TaskWithRefs = TaskRow & {
  lead: { id: string; name: string } | null;
  contact: { id: string; name: string } | null;
  deal: { id: string; title: string } | null;
};

export function useTasks(f: { view?: TaskView; leadId?: string; contactId?: string; dealId?: string }) {
  const { orgId, base } = useCrmKeys();
  const { user } = useAuth();
  return useQuery({
    queryKey: [...base, 'tasks', f],
    queryFn: async () => {
      let q = supabase.from('tasks').select('*, lead:leads(id, name), contact:contacts(id, name), deal:deals(id, title)').eq('org_id', orgId);
      if (f.leadId) q = q.eq('lead_id', f.leadId);
      if (f.contactId) q = q.eq('contact_id', f.contactId);
      if (f.dealId) q = q.eq('deal_id', f.dealId);
      const now = new Date();
      const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
      const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
      switch (f.view) {
        case 'mine': q = q.eq('assignee_id', user!.id).neq('status', 'done'); break;
        case 'team': q = q.neq('status', 'done'); break;
        case 'today': q = q.neq('status', 'done').gte('due_at', startOfDay.toISOString()).lte('due_at', endOfDay.toISOString()); break;
        case 'overdue': q = q.neq('status', 'done').lt('due_at', now.toISOString()); break;
        case 'upcoming': q = q.neq('status', 'done').gt('due_at', endOfDay.toISOString()); break;
        case 'done': q = q.eq('status', 'done'); break;
        default: break;
      }
      const res = await q.order(f.view === 'done' ? 'completed_at' : 'due_at', { ascending: f.view !== 'done', nullsFirst: false }).limit(300);
      return unwrap(res) as unknown as TaskWithRefs[];
    },
  });
}

type TaskWrite = Partial<Pick<TaskRow, 'title' | 'description' | 'assignee_id' | 'due_at' | 'remind_at' | 'priority' | 'status' | 'lead_id' | 'contact_id' | 'deal_id'>>;

export function useSaveTask() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: TaskWrite }): Promise<TaskRow> => {
      if (id) return assertChanged(unwrap(await supabase.from('tasks').update(values).eq('id', id).select()));
      return unwrap(
        await supabase.from('tasks').insert({ ...values, org_id: orgId, created_by: user!.id, title: values.title!, assignee_id: values.assignee_id! }).select().single(),
      );
    },
    onSuccess: () => { void invalidate('tasks'); void invalidate('activities'); void invalidate('overview'); },
  });
}

export function useToggleTask() {
  const save = useSaveTask();
  return (task: Pick<TaskRow, 'id' | 'status'>) => save.mutateAsync({ id: task.id, values: { status: (task.status === 'done' ? 'todo' : 'done') as TaskStatus } });
}

// ---------------------------------------------------------------- activities
export type EntityRef = { lead_id?: string; contact_id?: string; company_id?: string; deal_id?: string };

export function useActivities(ref: EntityRef) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'activities', ref],
    queryFn: async () => {
      let q = supabase.from('activities').select('*').eq('org_id', orgId);
      if (ref.lead_id) q = q.eq('lead_id', ref.lead_id);
      if (ref.contact_id) q = q.eq('contact_id', ref.contact_id);
      if (ref.company_id) q = q.eq('company_id', ref.company_id);
      if (ref.deal_id) q = q.eq('deal_id', ref.deal_id);
      return unwrap(await q.order('created_at', { ascending: false }).limit(200)) as ActivityRow[];
    },
  });
}

export function useAddActivity() {
  const { orgId } = useCrmKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: EntityRef & { kind: 'note' | 'call' | 'email' | 'meeting'; body: string }) =>
      unwrap(await supabase.from('activities').insert({ ...v, org_id: orgId, actor_id: user!.id })),
    onSuccess: () => invalidate('activities'),
  });
}

export function useDeleteActivity() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('activities').delete().eq('id', id).select('id'));
      assertChanged(rows);
    },
    onSuccess: () => invalidate('activities'),
  });
}

// ---------------------------------------------------------------- dashboards & search
export function useCrmOverview(enabled = true) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'overview'],
    enabled,
    queryFn: async () => unwrap(await supabase.rpc('crm_overview', { p_org: orgId })),
  });
}

export function useCrmReport(from: string, to: string) {
  const { orgId, base } = useCrmKeys();
  return useQuery({
    queryKey: [...base, 'report', from, to],
    placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await supabase.rpc('crm_report', { p_org: orgId, p_from: from, p_to: to })),
  });
}

export function useCrmSearch(q: string) {
  const { orgId, base } = useCrmKeys();
  const term = q.trim();
  return useQuery({
    queryKey: [...base, 'search', term],
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
    queryFn: async () => unwrap(await supabase.rpc('crm_search', { p_org: orgId, p_q: term })),
  });
}

// ---------------------------------------------------------------- CRM settings
export function useSaveStage() {
  const { orgId } = useCrmKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; pipelineId: string; values: Partial<Pick<StageRow, 'name' | 'position' | 'kind' | 'probability'>> }) => {
      if (v.id) return assertChanged(unwrap(await supabase.from('pipeline_stages').update(v.values).eq('id', v.id).select()));
      return unwrap(await supabase.from('pipeline_stages').insert({
        org_id: orgId, pipeline_id: v.pipelineId, name: v.values.name!, position: v.values.position!, kind: v.values.kind ?? 'open',
        probability: v.values.probability ?? 0,
      }).select().single());
    },
    onSuccess: () => invalidate('pipelines'),
  });
}

export function useDeleteStage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => assertChanged(unwrap(await supabase.from('pipeline_stages').delete().eq('id', id).select('id'))),
    onSuccess: () => invalidate('pipelines'),
  });
}

export function useSavePipeline() {
  const { orgId } = useCrmKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; name: string }) => {
      if (v.id) return assertChanged(unwrap(await supabase.from('pipelines').update({ name: v.name }).eq('id', v.id).select()));
      const p = unwrap(await supabase.from('pipelines').insert({ org_id: orgId, name: v.name }).select().single());
      const defaults: [string, 'open' | 'won' | 'lost', number][] = [['New', 'open', 10], ['In progress', 'open', 50], ['Won', 'won', 100], ['Lost', 'lost', 0]];
      for (const [i, [name, kind, probability]] of defaults.entries()) {
        unwrap(await supabase.from('pipeline_stages').insert({ org_id: orgId, pipeline_id: p.id, name, kind, probability, position: i + 1 }));
      }
      return p;
    },
    onSuccess: () => invalidate('pipelines'),
  });
}

export function useSaveSource() {
  const { orgId } = useCrmKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; name?: string; is_active?: boolean; sort_order?: number }) => {
      if (v.id) return assertChanged(unwrap(await supabase.from('lead_sources').update(v).eq('id', v.id).select()));
      return unwrap(await supabase.from('lead_sources').insert({ org_id: orgId, name: v.name!, sort_order: v.sort_order ?? 100 }).select().single());
    },
    onSuccess: () => invalidate('sources'),
  });
}
