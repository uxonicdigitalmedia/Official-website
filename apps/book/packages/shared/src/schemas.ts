import { z } from 'zod';
import { GSTIN_PATTERN, INDIAN_STATES, PHONE_PATTERN, normalizeIndianPhone } from './india.ts';
import { ROLES } from './permissions.ts';

/** Messages are i18n keys; the web app translates them. */
const optionalText = (max: number) =>
  z.string().trim().max(max, 'validation.too_long').optional().transform((v) => (v ? v : undefined));

const phone = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? normalizeIndianPhone(v) : undefined))
  .refine((v) => v === undefined || PHONE_PATTERN.test(v), 'validation.phone');

const stateCodes = INDIAN_STATES.map(([c]) => c) as [string, ...string[]];

export const emailSchema = z.string().trim().toLowerCase().email('validation.email').max(254, 'validation.too_long');

export const passwordSchema = z
  .string()
  .min(8, 'validation.password_min')
  .max(72, 'validation.too_long')
  .regex(/[A-Za-z]/, 'validation.password_letter')
  .regex(/[0-9]/, 'validation.password_number');

export const signUpSchema = z.object({
  fullName: z.string().trim().min(2, 'validation.name_min').max(120, 'validation.too_long'),
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'validation.required'),
});

export const forgotSchema = z.object({ email: emailSchema });

export const resetSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'validation.password_match' });

export const workspaceSchema = z
  .object({
    name: z.string().trim().min(2, 'validation.name_min').max(120, 'validation.too_long'),
    phone,
    stateCode: z.enum(stateCodes, 'validation.required'),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || GSTIN_PATTERN.test(v), 'validation.gstin'),
    timezone: z.string().min(1).default('Asia/Kolkata'),
  })
  .refine((v) => !v.gstin || v.gstin.startsWith(v.stateCode), { path: ['gstin'], message: 'validation.gstin_state' });

export const addressSchema = z.object({
  line1: optionalText(200),
  line2: optionalText(200),
  city: optionalText(80),
  pincode: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^[1-9][0-9]{5}$/.test(v), 'validation.pincode'),
});

export const orgProfileSchema = z
  .object({
    name: z.string().trim().min(2, 'validation.name_min').max(120, 'validation.too_long'),
    phone,
    email: z
      .string()
      .trim()
      .toLowerCase()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || z.string().email().safeParse(v).success, 'validation.email'),
    stateCode: z.enum(stateCodes, 'validation.required'),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .optional()
      .transform((v) => (v ? v : undefined))
      .refine((v) => v === undefined || GSTIN_PATTERN.test(v), 'validation.gstin'),
    timezone: z.string().min(1),
    address: addressSchema,
  })
  .refine((v) => !v.gstin || v.gstin.startsWith(v.stateCode), { path: ['gstin'], message: 'validation.gstin_state' });

export const billingDefaultsSchema = z.object({
  invoicePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{1,12}$/, 'validation.prefix'),
  quotePrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{1,12}$/, 'validation.prefix'),
  defaultTermsDays: z.coerce.number().int('validation.whole_number').min(0, 'validation.range').max(365, 'validation.range'),
  defaultTaxRate: z.coerce.number().min(0, 'validation.range').max(100, 'validation.range'),
  upiId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || /^[a-zA-Z0-9.\-_]{2,255}@[a-zA-Z]{2,64}$/.test(v), 'validation.upi'),
  invoiceNotes: optionalText(2000),
  invoiceTerms: optionalText(4000),
  quoteValidDays: z.coerce.number().int('validation.whole_number').min(1, 'validation.range').max(365, 'validation.range'),
  autoReminders: z.boolean(),
  reminderEveryDays: z.coerce.number().int('validation.whole_number').min(1, 'validation.range').max(60, 'validation.range'),
});

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, 'validation.name_min').max(120, 'validation.too_long'),
  phone,
});

export const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(ROLES),
});

export const supportTicketSchema = z.object({
  subject: z.string().trim().min(3, 'validation.min_3').max(200, 'validation.too_long'),
  body: z.string().trim().min(3, 'validation.min_3').max(5000, 'validation.too_long'),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type WorkspaceInput = z.infer<typeof workspaceSchema>;
export type OrgProfileInput = z.infer<typeof orgProfileSchema>;
export type BillingDefaultsInput = z.infer<typeof billingDefaultsSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type InviteInput = z.infer<typeof inviteSchema>;
