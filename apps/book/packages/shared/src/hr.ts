import { z } from 'zod';
import { normalizeIndianPhone } from './india.ts';

export const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract', 'intern'] as const;
export const ATTENDANCE_STATUSES = ['present', 'half_day', 'absent', 'on_leave'] as const;
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
/** 0 = Sunday … 6 = Saturday (same as JavaScript's getDay and Postgres' dow). */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

const opt = (max: number) => z.string().trim().max(max, 'validation.too_long').optional().transform((v) => (v ? v : undefined));
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date');
const optDate = z.string().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^\d{4}-\d{2}-\d{2}$/.test(v), 'validation.date');

export const employeeSchema = z.object({
  fullName: z.string().trim().min(1, 'validation.required').max(120, 'validation.too_long'),
  employeeCode: z.string().trim().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^[A-Za-z0-9/-]{1,20}$/.test(v), 'validation.employee_code'),
  userId: z.string().optional().transform((v) => (v ? v : undefined)),
  email: z.string().trim().toLowerCase().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || z.string().email().safeParse(v).success, 'validation.email'),
  phone: z.string().trim().optional().transform((v) => (v ? normalizeIndianPhone(v) : undefined)).refine((v) => v === undefined || /^\+?[0-9 ()-]{7,20}$/.test(v), 'validation.phone'),
  departmentId: z.string().optional().transform((v) => (v ? v : undefined)),
  designation: opt(80),
  shiftId: z.string().optional().transform((v) => (v ? v : undefined)),
  managerId: z.string().optional().transform((v) => (v ? v : undefined)),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  dateOfJoining: optDate,
  dateOfBirth: optDate,
  weeklyOffs: z.array(z.coerce.number().int().min(0).max(6)).max(6, 'validation.weekly_offs'),
  emergencyContact: opt(200),
  notes: opt(2000),
});

export const leaveRequestSchema = z.object({
  employeeId: z.string().min(1, 'validation.required'),
  leaveTypeId: z.string().min(1, 'validation.required'),
  fromDate: isoDate,
  toDate: isoDate,
  halfDay: z.boolean(),
  reason: opt(500),
}).refine((v) => v.toDate >= v.fromDate, { path: ['toDate'], message: 'validation.to_after_from' })
  .refine((v) => !v.halfDay || v.fromDate === v.toDate, { path: ['halfDay'], message: 'validation.half_day_one_date' });

export const shiftSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(60, 'validation.too_long'),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, 'validation.time'),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, 'validation.time'),
  graceMinutes: z.coerce.number('validation.number').int().min(0, 'validation.range').max(240, 'validation.range'),
}).refine((v) => v.startTime !== v.endTime, { path: ['endTime'], message: 'validation.time' });

export type EmployeeInput = z.infer<typeof employeeSchema>;
export type LeaveRequestInput = z.infer<typeof leaveRequestSchema>;

/** Minutes → "7h 45m". */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null || minutes < 0) return '—';
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
