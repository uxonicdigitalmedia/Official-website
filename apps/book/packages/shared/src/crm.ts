import { z } from 'zod';
import { GSTIN_PATTERN, normalizeIndianPhone } from './india.ts';

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'unqualified', 'converted', 'lost'] as const;
export const OPEN_LEAD_STATUSES = ['new', 'contacted', 'qualified', 'unqualified', 'lost'] as const; // 'converted' only via convert_lead
export const PRIORITIES = ['low', 'medium', 'high'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;
export const USER_ACTIVITY_KINDS = ['note', 'call', 'email', 'meeting'] as const;

const CRM_PHONE = /^\+?[0-9 ()-]{7,20}$/;

const opt = (max: number) =>
  z.string().trim().max(max, 'validation.too_long').optional().transform((v) => (v ? v : undefined));

const phone = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? normalizeIndianPhone(v) : undefined))
  .refine((v) => v === undefined || CRM_PHONE.test(v), 'validation.phone');

const email = z
  .string()
  .trim()
  .toLowerCase()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || z.string().email().safeParse(v).success, 'validation.email');

const optionalId = z.string().optional().transform((v) => (v ? v : undefined));

/** "2026-11-10T15:30" from <input type="datetime-local"> → ISO string (browser local time). */
const localDateTime = z
  .string()
  .optional()
  .transform((v) => (v ? new Date(v).toISOString() : undefined))
  .refine((v) => v === undefined || !Number.isNaN(Date.parse(v)), 'validation.date');

export const leadSchema = z
  .object({
    name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
    phone,
    email,
    companyName: opt(160),
    sourceId: optionalId,
    status: z.enum(OPEN_LEAD_STATUSES),
    priority: z.enum(PRIORITIES),
    ownerId: z.string().min(1, 'validation.required'),
    followUpAt: localDateTime,
    notes: opt(5000),
  })
  .refine((v) => v.phone || v.email, { path: ['phone'], message: 'validation.phone_or_email' });

export const contactSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  phone,
  email,
  designation: opt(80),
  companyId: optionalId,
  ownerId: optionalId,
  notes: opt(5000),
});

export const companySchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  industry: opt(80),
  phone,
  email,
  website: opt(200),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || GSTIN_PATTERN.test(v), 'validation.gstin'),
  ownerId: optionalId,
  notes: opt(5000),
});

export const dealSchema = z.object({
  title: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  value: z.coerce.number('validation.number').min(0, 'validation.range').max(999999999999, 'validation.range'),
  stageId: z.string().min(1, 'validation.required'),
  contactId: optionalId,
  companyId: optionalId,
  ownerId: z.string().min(1, 'validation.required'),
  expectedClose: z.string().optional().transform((v) => (v ? v : undefined)),
  probability: z
    .union([z.literal(''), z.coerce.number().int('validation.whole_number').min(0, 'validation.range').max(100, 'validation.range')])
    .optional()
    .transform((v) => (v === '' || v === undefined ? undefined : v)),
});

export const lostReasonSchema = z.object({
  reason: z.string().trim().min(3, 'validation.min_3').max(500, 'validation.too_long'),
});

export const taskSchema = z.object({
  title: z.string().trim().min(1, 'validation.required').max(200, 'validation.too_long'),
  description: opt(5000),
  assigneeId: z.string().min(1, 'validation.required'),
  dueAt: localDateTime,
  remindAt: localDateTime,
  priority: z.enum(PRIORITIES),
  status: z.enum(TASK_STATUSES),
});

export const activitySchema = z.object({
  kind: z.enum(USER_ACTIVITY_KINDS),
  body: z.string().trim().min(1, 'validation.required').max(5000, 'validation.too_long'),
});

export const convertLeadSchema = z.object({
  createCompany: z.boolean(),
  createDeal: z.boolean(),
  dealTitle: opt(160),
  dealValue: z.union([z.literal(''), z.coerce.number().min(0, 'validation.range')]).optional().transform((v) => (v === '' ? undefined : v)),
}).refine((v) => !v.createDeal || !!v.dealTitle, { path: ['dealTitle'], message: 'validation.required' });

export type LeadInput = z.infer<typeof leadSchema>;
export type ContactInput = z.infer<typeof contactSchema>;
export type CompanyInput = z.infer<typeof companySchema>;
export type DealInput = z.infer<typeof dealSchema>;
export type TaskInput = z.infer<typeof taskSchema>;
