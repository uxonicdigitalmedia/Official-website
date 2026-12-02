export const MODULE_KEYS = ['crm', 'billing', 'erp', 'hr'] as const;
export type ModuleKey = (typeof MODULE_KEYS)[number];

/** Plans shipped with the app. More can be added from the owner's panel, so treat plan codes as strings. */
export const PLAN_CODES = ['starter', 'growth', 'business', 'crm_app', 'billing_app', 'erp_app', 'hr_app'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export const FEATURE_KEYS = [
  'tasks',
  'reminders',
  'basic_reports',
  'quotations',
  'invoices',
  'expenses',
  'team_assignment',
  'advanced_reports',
  'multi_pipeline',
  'advanced_permissions',
  'export',
  'analytics',
  'priority_support',
  'custom_branding',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'halted', 'cancelled', 'expired'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];
