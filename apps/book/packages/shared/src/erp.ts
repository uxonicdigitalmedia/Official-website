import { z } from 'zod';
import { GSTIN_PATTERN, normalizeIndianPhone } from './india.ts';
import { GST_RATES } from './billing.ts';

export const MOVEMENT_TYPES = ['opening', 'purchase_in', 'sale_out', 'sale_return', 'adjustment_in', 'adjustment_out', 'transfer_in', 'transfer_out'] as const;
export const STOCK_ACTIONS = ['in', 'out', 'count', 'transfer', 'opening'] as const;
export const PO_STATUSES = ['draft', 'ordered', 'partially_received', 'received', 'cancelled'] as const;
/** Movements that add stock (the rest take it away). */
export const INBOUND = new Set<string>(['opening', 'purchase_in', 'sale_return', 'adjustment_in', 'transfer_in']);

const opt = (max: number) => z.string().trim().max(max, 'validation.too_long').optional().transform((v) => (v ? v : undefined));
const money = z.coerce.number('validation.number').min(0, 'validation.range').max(999999999, 'validation.range');

export const productSchema = z.object({
  type: z.enum(['goods', 'service']),
  name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  sku: z.string().trim().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^[A-Za-z0-9._/-]{1,40}$/.test(v), 'validation.sku'),
  barcode: z.string().trim().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^[0-9A-Za-z-]{4,40}$/.test(v), 'validation.barcode'),
  categoryId: z.string().optional().transform((v) => (v ? v : undefined)),
  unit: z.string().trim().min(1, 'validation.required').max(12, 'validation.too_long'),
  hsnSac: z.string().trim().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || /^[0-9]{4,8}$/.test(v), 'validation.hsn'),
  taxRate: z.coerce.number().refine((v) => (GST_RATES as readonly number[]).includes(v), 'validation.gst_rate'),
  salePrice: money,
  purchasePrice: money,
  mrp: z.union([z.literal(''), z.coerce.number('validation.number').min(0, 'validation.range').max(99999999, 'validation.range')]).optional()
    .transform((v) => (v === '' || v === undefined || Number.isNaN(v) ? undefined : v)),
  purchaseUnit: z.string().trim().max(12, 'validation.too_long').optional().transform((v) => (v ? v : undefined)),
  unitsPerPurchase: z.union([z.literal(''), z.coerce.number('validation.number').positive('validation.range').max(1000000, 'validation.range')]).optional()
    .transform((v) => (v === '' || v === undefined || Number.isNaN(v) ? undefined : v)),
  trackStock: z.boolean(),
  reorderLevel: z.coerce.number('validation.number').min(0, 'validation.range').max(9999999, 'validation.range'),
  description: opt(2000),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(160, 'validation.too_long'),
  contactPerson: opt(120),
  phone: z.string().trim().optional().transform((v) => (v ? normalizeIndianPhone(v) : undefined)).refine((v) => v === undefined || /^\+?[0-9 ()-]{7,20}$/.test(v), 'validation.phone'),
  email: z.string().trim().toLowerCase().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || z.string().email().safeParse(v).success, 'validation.email'),
  gstin: z.string().trim().toUpperCase().optional().transform((v) => (v ? v : undefined)).refine((v) => v === undefined || GSTIN_PATTERN.test(v), 'validation.gstin'),
  stateCode: z.string().optional().transform((v) => (v ? v : undefined)),
  city: opt(80),
  notes: opt(2000),
});

export const stockSchema = z.object({
  action: z.enum(STOCK_ACTIONS),
  warehouseId: z.string().min(1, 'validation.required'),
  toWarehouseId: z.string().optional().transform((v) => (v ? v : undefined)),
  quantity: z.coerce.number('validation.number').min(0, 'validation.range').max(9999999, 'validation.range'),
  unitCost: z.union([z.literal(''), money]).optional().transform((v) => (v === '' ? undefined : v)),
  note: opt(500),
}).refine((v) => v.action === 'count' || v.quantity > 0, { path: ['quantity'], message: 'validation.positive' })
  .refine((v) => v.action !== 'transfer' || (v.toWarehouseId && v.toWarehouseId !== v.warehouseId), { path: ['toWarehouseId'], message: 'validation.other_godown' });

export const poLineSchema = z.object({
  product_id: z.string().min(1, 'validation.required'),
  description: z.string().trim().min(1, 'validation.required').max(500, 'validation.too_long'),
  quantity: z.coerce.number('validation.number').positive('validation.positive').max(9999999, 'validation.range'),
  rate: money,
  tax_rate: z.coerce.number().refine((v) => (GST_RATES as readonly number[]).includes(v), 'validation.gst_rate'),
});

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, 'validation.required'),
  warehouseId: z.string().min(1, 'validation.required'),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.date'),
  expectedDate: z.string().optional().transform((v) => (v ? v : undefined)),
  notes: opt(2000),
  items: z.array(poLineSchema).min(1, 'validation.one_line').max(200, 'validation.too_long'),
}).refine((v) => !v.expectedDate || v.expectedDate >= v.orderDate, { path: ['expectedDate'], message: 'validation.due_after_issue' });

export type ProductInput = z.infer<typeof productSchema>;
export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
