import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { unwrap, unwrapMaybe } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { useOrg } from '@/lib/org';
import type { AttendanceRow, AttendanceStatus, DepartmentRow, EmployeeRow, EmployeePayRow, GeofenceMode, PayslipRow, HolidayRow, HrLocationRow, HrPolicyRow, Json, LeaveRequestRow, LeaveTypeRow, ShiftRow } from '@/lib/database.types';

export const PAGE_SIZE = 25;

function useKeys() {
  const { org } = useOrg();
  return { orgId: org.id, base: ['hr', org.id] as const };
}
function useInvalidate() {
  const qc = useQueryClient();
  const { base } = useKeys();
  return (...parts: string[]) => qc.invalidateQueries({ queryKey: [...base, ...parts] });
}
const term = (q: string) => q.replace(/[,()*\\%]/g, ' ').trim().slice(0, 80);
const changed = <T,>(rows: T[] | null): T => {
  if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' });
  return rows[0]!;
};

// ---------------------------------------------------------------- reference data
export function useDepartments() {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'departments'], staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('departments').select('*').eq('org_id', orgId).order('name')) as DepartmentRow[] });
}
export function useShifts() {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'shifts'], staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('shifts').select('*').eq('org_id', orgId).order('is_default', { ascending: false }).order('name')) as ShiftRow[] });
}
export function useLeaveTypes() {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'leave_types'], staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('leave_types').select('*').eq('org_id', orgId).order('name')) as LeaveTypeRow[] });
}
export function useHolidays(year: number) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'holidays', year],
    queryFn: async () => unwrap(await supabase.from('holidays').select('*').eq('org_id', orgId).gte('date', `${year}-01-01`).lte('date', `${year}-12-31`).order('date')) as HolidayRow[] });
}

// ---------------------------------------------------------------- employees
export function useEmployees(f: { q?: string; department?: string; status?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'employees', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('employees').select('*', { count: 'exact' }).eq('org_id', orgId).eq('is_active', f.status !== 'inactive');
      const t = term(f.q ?? '');
      if (t) q = q.or(`full_name.ilike.%${t}%,employee_code.ilike.%${t}%,phone.ilike.%${t}%,designation.ilike.%${t}%`);
      if (f.department) q = q.eq('department_id', f.department);
      const res = await q.order('full_name').range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as EmployeeRow[], total: res.count ?? 0, page };
    },
  });
}

/** Active employees for pickers (managers, leave on behalf). */
export function useEmployeeOptions() {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'employees', 'options'], staleTime: 60_000,
    queryFn: async () => unwrap(await supabase.from('employees').select('id, full_name, user_id, employee_code').eq('org_id', orgId).eq('is_active', true).order('full_name').limit(1000)) as Pick<EmployeeRow, 'id' | 'full_name' | 'user_id' | 'employee_code'>[] });
}

export function useEmployee(id: string | undefined) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'employees', 'one', id], enabled: !!id,
    queryFn: async () => unwrapMaybe(await supabase.from('employees').select('*').eq('id', id!).maybeSingle()) as EmployeeRow | null });
}

type EmployeeWrite = Partial<Omit<EmployeeRow, 'id' | 'org_id' | 'created_at' | 'updated_at' | 'created_by'>>;
export function useSaveEmployee() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: EmployeeWrite }): Promise<EmployeeRow> => {
      if (id) return changed(unwrap(await supabase.from('employees').update(values).eq('id', id).select()));
      return unwrap(await supabase.from('employees').insert({ ...values, full_name: values.full_name!, org_id: orgId, created_by: user!.id }).select().single());
    },
    onSuccess: () => { void invalidate('employees'); void invalidate('overview'); void invalidate('month'); },
  });
}

// ---------------------------------------------------------------- attendance
export function useHrOverview(enabled = true) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'overview'], enabled, refetchInterval: 60_000,
    queryFn: async () => unwrap(await supabase.rpc('hr_overview', { p_org: orgId })) });
}

export function useCheck() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { kind: 'in'; location?: { lat: number; lng: number; accuracy?: number } | null } | { kind: 'out' }) =>
      v.kind === 'in'
        ? unwrap(await supabase.rpc('hr_check_in', { p_org: orgId, p_location: (v.location ?? null) as Json | null }))
        : unwrap(await supabase.rpc('hr_check_out', { p_org: orgId })),
    onSuccess: () => { void invalidate('overview'); void invalidate('attendance'); void invalidate('month'); },
  });
}

export function useHrMonth(month: string) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'month', month], placeholderData: keepPreviousData,
    queryFn: async () => unwrap(await supabase.rpc('hr_month', { p_org: orgId, p_month: `${month}-01` })) });
}

export function useAttendanceDay(employeeId: string | undefined, date: string | undefined) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'attendance', employeeId, date], enabled: !!employeeId && !!date,
    queryFn: async () => unwrapMaybe(await supabase.from('attendance').select('*').eq('employee_id', employeeId!).eq('date', date!).maybeSingle()) as AttendanceRow | null });
}

export function useAttendanceList(employeeId: string | undefined, month: string) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'attendance', employeeId, month], enabled: !!employeeId,
    queryFn: async () => {
      const [y, m] = month.split('-').map(Number) as [number, number];
      const last = new Date(y, m, 0).getDate();
      return unwrap(await supabase.from('attendance').select('*').eq('employee_id', employeeId!).gte('date', `${month}-01`).lte('date', `${month}-${String(last).padStart(2, '0')}`).order('date', { ascending: false })) as AttendanceRow[];
    } });
}

export function useSetAttendance() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { employeeId: string; date: string; status: AttendanceStatus | null; checkIn?: string | null; checkOut?: string | null; note?: string | null }) =>
      unwrap(await supabase.rpc('hr_set_attendance', { p_employee: v.employeeId, p_date: v.date, p_status: v.status, p_check_in: v.checkIn ?? null, p_check_out: v.checkOut ?? null, p_note: v.note ?? null })),
    onSuccess: () => { void invalidate('month'); void invalidate('attendance'); void invalidate('overview'); },
  });
}

// ---------------------------------------------------------------- leave
export type LeaveWithRefs = LeaveRequestRow & { employee: { id: string; full_name: string; user_id: string | null } | null; leave_type: { name: string; code: string } | null };
export function useLeaveRequests(f: { status?: string; employee?: string; page?: number }) {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'leave', f],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const page = Math.max(1, f.page ?? 1);
      let q = supabase.from('leave_requests').select('*, employee:employees(id, full_name, user_id), leave_type:leave_types(name, code)', { count: 'exact' }).eq('org_id', orgId);
      if (f.status) q = q.eq('status', f.status as never);
      if (f.employee) q = q.eq('employee_id', f.employee);
      const res = await q.order('from_date', { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      return { rows: unwrap(res) as unknown as LeaveWithRefs[], total: res.count ?? 0, page };
    },
  });
}

export function useLeaveBalances(employeeId: string | undefined, year?: number) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'leave', 'balances', employeeId, year], enabled: !!employeeId,
    queryFn: async () => unwrap(await supabase.rpc('hr_leave_balances', { p_employee: employeeId!, p_year: year ?? null })) });
}

export function useApplyLeave() {
  const { orgId } = useKeys();
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { employeeId: string; leaveTypeId: string; fromDate: string; toDate: string; halfDay: boolean; reason?: string | undefined }) =>
      unwrap(await supabase.from('leave_requests').insert({
        org_id: orgId, employee_id: v.employeeId, leave_type_id: v.leaveTypeId, from_date: v.fromDate, to_date: v.toDate, half_day: v.halfDay,
        reason: v.reason ?? null, created_by: user!.id,
      }).select().single()),
    onSuccess: () => { void invalidate('leave'); void invalidate('overview'); },
  });
}

export function useLeaveAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id: string; action: 'approved' | 'rejected'; note?: string } | { id: string; action: 'cancel' }) => {
      if (v.action === 'cancel') return unwrap(await supabase.rpc('hr_cancel_leave', { p_id: v.id }));
      return unwrap(await supabase.rpc('hr_decide_leave', { p_id: v.id, p_status: v.action, p_note: v.note ?? null }));
    },
    onSuccess: () => { void invalidate('leave'); void invalidate('overview'); void invalidate('month'); },
  });
}

// ---------------------------------------------------------------- settings
type SettingsTable = 'departments' | 'shifts' | 'holidays' | 'leave_types';
export function useHrSetting<T extends SettingsTable>(table: T) {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { id?: string; values?: Record<string, unknown>; remove?: boolean }) => {
      const from = supabase.from(table as 'departments');
      if (v.remove) { changed(unwrap(await from.delete().eq('id', v.id!).select('id'))); return null; }
      if (v.id) return changed(unwrap(await from.update(v.values as never).eq('id', v.id).select()));
      return unwrap(await from.insert({ ...v.values, org_id: orgId } as never).select().single());
    },
    onSuccess: () => { void invalidate(table === 'leave_types' ? 'leave_types' : table); void invalidate('month'); },
  });
}

// ---------------------------------------------------------------- check-in location (geofence)
export function useGeofence() {
  const { orgId, base } = useKeys();
  return useQuery({
    queryKey: [...base, 'geofence'],
    queryFn: async () => {
      const [locations, policy] = await Promise.all([
        supabase.from('hr_locations').select('*').eq('org_id', orgId).order('created_at'),
        supabase.from('hr_policies').select('*').eq('org_id', orgId).maybeSingle(),
      ]);
      return { locations: unwrap(locations) as HrLocationRow[], mode: ((unwrapMaybe(policy) as HrPolicyRow | null)?.geofence ?? 'off') as GeofenceMode };
    },
  });
}

export function useSaveGeofence() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { mode?: GeofenceMode; add?: { name: string; lat: number; lng: number; radius_m: number }; remove?: string }) => {
      if (v.mode) unwrap(await supabase.from('hr_policies').upsert({ org_id: orgId, geofence: v.mode }, { onConflict: 'org_id' }).select());
      if (v.add) unwrap(await supabase.from('hr_locations').insert({ ...v.add, org_id: orgId }).select());
      if (v.remove) changed(unwrap(await supabase.from('hr_locations').delete().eq('id', v.remove).select('id')));
    },
    onSuccess: () => invalidate('geofence'),
  });
}

// ---------------------------------------------------------------- pay and payroll
export function useEmployeePay(employeeId: string | undefined) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'pay', employeeId], enabled: !!employeeId,
    queryFn: async () => unwrapMaybe(await supabase.from('employee_pay').select('*').eq('employee_id', employeeId!).maybeSingle()) as EmployeePayRow | null });
}

export function useSetPay() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (v: { employeeId: string; salary: number; absentDeduction: number | null }) =>
      unwrap(await supabase.rpc('hr_set_pay', { p_employee: v.employeeId, p_salary: v.salary, p_absent_deduction: v.absentDeduction })),
    onSuccess: () => { void invalidate('pay'); void invalidate('payroll'); },
  });
}

export type PayslipWithEmployee = PayslipRow & { employee: Pick<EmployeeRow, 'id' | 'full_name' | 'employee_code' | 'designation' | 'department_id' | 'date_of_joining'> | null };
const PAYSLIP_SELECT = '*, employee:employees(id, full_name, employee_code, designation, department_id, date_of_joining)';

/** Payslips of a month (HR admin: everyone; others: their own — RLS). */
export function usePayroll(month: string) {
  const { orgId, base } = useKeys();
  return useQuery({ queryKey: [...base, 'payroll', month],
    queryFn: async () => unwrap(await supabase.from('payslips').select(PAYSLIP_SELECT).eq('org_id', orgId).eq('month', `${month}-01`).order('created_at')) as unknown as PayslipWithEmployee[] });
}

export function usePayslip(id: string | undefined) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'payroll', 'one', id], enabled: !!id,
    queryFn: async () => unwrapMaybe(await supabase.from('payslips').select(PAYSLIP_SELECT).eq('id', id!).maybeSingle()) as unknown as PayslipWithEmployee | null });
}

/** The signed-in person's own payslips (newest first). */
export function useMyPayslips(employeeId: string | undefined) {
  const { base } = useKeys();
  return useQuery({ queryKey: [...base, 'payroll', 'mine', employeeId], enabled: !!employeeId,
    queryFn: async () => unwrap(await supabase.from('payslips').select('id, month, net_pay, status, paid_on').eq('employee_id', employeeId!).order('month', { ascending: false }).limit(12)) as Pick<PayslipRow, 'id' | 'month' | 'net_pay' | 'status' | 'paid_on'>[] });
}

export function usePayrollActions() {
  const { orgId } = useKeys();
  const invalidate = useInvalidate();
  const done = () => invalidate('payroll');
  return {
    generate: useMutation({ mutationFn: async (month: string) => unwrap(await supabase.rpc('hr_payroll_generate', { p_org: orgId, p_month: `${month}-01` })), onSuccess: done }),
    adjust: useMutation({
      mutationFn: async (v: { id: string; allowances: number; bonus: number; deductions: number; note: string | null }) =>
        unwrap(await supabase.rpc('hr_payslip_update', { p_id: v.id, p_allowances: v.allowances, p_bonus: v.bonus, p_deductions: v.deductions, p_note: v.note })),
      onSuccess: done,
    }),
    status: useMutation({
      mutationFn: async (v: { id: string; status: 'draft' | 'paid'; paidOn?: string | null; method?: string | null }) =>
        unwrap(await supabase.rpc('hr_payslip_status', { p_id: v.id, p_status: v.status, p_paid_on: v.paidOn ?? null, p_method: v.method ?? null })),
      onSuccess: done,
    }),
  };
}
