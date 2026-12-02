import type { FeatureKey } from '@/lib/business';
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import { BarChart3, BookUser, Boxes, Building2, CalendarCheck, CalendarClock, CalendarDays, ClipboardList, FileSignature, FileText, Fingerprint, History, IdCard, IndianRupee, KanbanSquare, type LucideIcon, Package, PieChart, Receipt, ReceiptIndianRupee, Settings2, Sun, Truck, UserPlus, UsersRound, Wallet, Warehouse, Zap } from 'lucide-react';
import type { ModuleKey, Permission } from '@uxonic/shared';
import type { RouteObject } from 'react-router';
import { crmRoutes } from '@/modules/crm/routes';
import { billingRoutes } from '@/modules/billing/routes';
import { erpRoutes } from '@/modules/erp/routes';
import { hrRoutes } from '@/modules/hr/routes';

export type ModuleNavItem = {
  labelKey: string;
  path: string;
  icon: LucideIcon;
  permission?: Permission;
  /** Shown only when the workspace has this product feature switched on (Settings → Business & features). */
  feature?: FeatureKey;
  /** The path lives under another module's base (shared screens, e.g. customers). */
  under?: ModuleKey;
  /** Only shown when the workspace does NOT have this module (it would list the item itself). */
  unless?: ModuleKey;
};

export type ModuleDefinition = {
  key: ModuleKey;
  nameKey: string;
  descriptionKey: string;
  icon: LucideIcon;
  /** URL segment under /:orgSlug/ */
  basePath: string;
  /** Sidebar items shown when the module is live and on the workspace's plan. */
  nav: ModuleNavItem[];
  /** Routes mounted under /:orgSlug/<basePath>/ when enabled. Empty until the module ships. */
  routes: RouteObject[];
  /** Planned scope shown on the "coming soon" page. */
  plannedKeys: string[];
  /** Optional block on the workspace overview (lazy). */
  OverviewWidget?: LazyExoticComponent<ComponentType>;
  /** Optional search box in the top bar (lazy). */
  TopbarSearch?: LazyExoticComponent<ComponentType>;
};

/**
 * Single list of product modules. Adding ERP or HR later means filling in its
 * routes/nav here and flipping modules.status to 'live' in a migration — the
 * shell, sidebar, permissions and billing do not change.
 */
export const MODULES: ModuleDefinition[] = [
  {
    key: 'crm',
    nameKey: 'modules.crm.name',
    descriptionKey: 'modules.crm.description',
    icon: UsersRound,
    basePath: 'crm',
    nav: [
      { labelKey: 'crm.leads', path: 'leads', icon: UserPlus },
      { labelKey: 'crm.pipeline', path: 'pipeline', icon: KanbanSquare },
      { labelKey: 'crm.contacts', path: 'contacts', icon: BookUser },
      { labelKey: 'crm.companies', path: 'companies', icon: Building2 },
      { labelKey: 'crm.tasks', path: 'tasks', icon: CalendarCheck },
      { labelKey: 'crm.reports', path: 'reports', icon: BarChart3 },
      { labelKey: 'crm.settings_nav', path: 'settings', icon: Settings2, permission: 'crm.pipeline.manage' },
    ],
    routes: crmRoutes,
    OverviewWidget: lazy(() => import('@/modules/crm/OverviewWidget')),
    TopbarSearch: lazy(() => import('@/modules/crm/components/GlobalSearch')),
    plannedKeys: ['modules.crm.p1', 'modules.crm.p2', 'modules.crm.p3', 'modules.crm.p4'],
  },
  {
    key: 'billing',
    nameKey: 'modules.billing.name',
    descriptionKey: 'modules.billing.description',
    icon: ReceiptIndianRupee,
    basePath: 'billing',
    nav: [
      { labelKey: 'billing.pos.nav', path: 'instant', icon: Zap, permission: 'billing.payments.record', feature: 'instant_bill' },
      { labelKey: 'billing.invoices', path: 'invoices', icon: FileText },
      { labelKey: 'billing.customers', path: 'contacts', icon: BookUser, under: 'crm', unless: 'crm' },
      { labelKey: 'crm.companies', path: 'companies', icon: Building2, under: 'crm', unless: 'crm' },
      { labelKey: 'billing.quotations', path: 'quotations', icon: FileSignature },
      { labelKey: 'billing.payments', path: 'payments', icon: IndianRupee },
      { labelKey: 'billing.expenses', path: 'expenses', icon: Receipt },
      { labelKey: 'billing.reports', path: 'reports', icon: PieChart },
    ],
    routes: billingRoutes,
    OverviewWidget: lazy(() => import('@/modules/billing/OverviewWidget')),
    plannedKeys: ['modules.billing.p1', 'modules.billing.p2', 'modules.billing.p3', 'modules.billing.p4'],
  },
  {
    key: 'erp',
    nameKey: 'modules.erp.name',
    descriptionKey: 'modules.erp.description',
    icon: Boxes,
    basePath: 'erp',
    nav: [
      { labelKey: 'erp.products', path: 'products', icon: Package },
      { labelKey: 'erp.stock', path: 'stock', icon: Warehouse },
      { labelKey: 'erp.movements', path: 'movements', icon: History },
      { labelKey: 'erp.batch.nav', path: 'expiry', icon: CalendarClock, feature: 'batch_expiry' },
      { labelKey: 'erp.serial.nav', path: 'serials', icon: Fingerprint, feature: 'serial_numbers' },
      { labelKey: 'erp.purchase_orders', path: 'purchases', icon: ClipboardList },
      { labelKey: 'erp.suppliers', path: 'suppliers', icon: Truck },
      { labelKey: 'erp.settings_nav', path: 'settings', icon: Settings2, permission: 'erp.products.manage' },
    ],
    routes: erpRoutes,
    OverviewWidget: lazy(() => import('@/modules/erp/OverviewWidget')),
    plannedKeys: ['modules.erp.p1', 'modules.erp.p2', 'modules.erp.p3', 'modules.erp.p4'],
  },
  {
    key: 'hr',
    nameKey: 'modules.hr.name',
    descriptionKey: 'modules.hr.description',
    icon: IdCard,
    basePath: 'hr',
    nav: [
      { labelKey: 'hr.today', path: 'today', icon: Sun },
      { labelKey: 'hr.employees', path: 'employees', icon: IdCard },
      { labelKey: 'hr.attendance', path: 'attendance', icon: CalendarClock },
      { labelKey: 'hr.leave', path: 'leave', icon: CalendarDays },
      { labelKey: 'hr.payroll', path: 'payroll', icon: Wallet, permission: 'hr.employees.manage' },
      { labelKey: 'hr.settings_nav', path: 'settings', icon: Settings2, permission: 'hr.employees.manage' },
    ],
    routes: hrRoutes,
    OverviewWidget: lazy(() => import('@/modules/hr/OverviewWidget')),
    plannedKeys: ['modules.hr.p1', 'modules.hr.p2', 'modules.hr.p3', 'modules.hr.p4'],
  },
];

export function moduleByKey(key: string): ModuleDefinition | undefined {
  return MODULES.find((m) => m.key === key);
}
