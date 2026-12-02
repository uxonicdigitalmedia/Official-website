/**
 * Permission keys and the default role mapping.
 * The database is the authority (table role_permissions); this copy drives the UI.
 * supabase/tests/core.test.mjs fails if the two ever drift apart.
 */
export const ROLES = ['admin', 'manager', 'employee'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'crm.records.create',
  'crm.leads.read_all',
  'crm.leads.update_any',
  'crm.leads.delete',
  'crm.assign',
  'crm.pipeline.manage',
  'crm.import',
  'billing.documents.create',
  'billing.documents.manage',
  'billing.invoices.void',
  'billing.payments.record',
  'billing.expenses.submit',
  'billing.expenses.approve',
  'billing.settings.manage',
  'reports.view_team',
  'data.export',
  'team.manage',
  'org.settings.manage',
  'org.billing.manage',
  'audit.view',
  'erp.products.manage',
  'erp.stock.adjust',
  'erp.purchases.manage',
  'hr.employees.manage',
  'hr.attendance.manage',
  'hr.leave.approve',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const EVERYONE: Permission[] = ['crm.records.create', 'billing.documents.create', 'billing.expenses.submit'];
const MANAGERS: Permission[] = [
  ...EVERYONE,
  'crm.leads.read_all',
  'crm.leads.update_any',
  'crm.leads.delete',
  'crm.assign',
  'crm.pipeline.manage',
  'crm.import',
  'billing.documents.manage',
  'billing.invoices.void',
  'billing.payments.record',
  'billing.expenses.approve',
  'reports.view_team',
  'data.export',
  'erp.products.manage',
  'erp.stock.adjust',
  'erp.purchases.manage',
  'hr.attendance.manage',
  'hr.leave.approve',
];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  manager: MANAGERS,
  employee: EVERYONE,
};

export function isRole(v: unknown): v is Role {
  return typeof v === 'string' && (ROLES as readonly string[]).includes(v);
}
