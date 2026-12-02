import { Navigate, type RouteObject } from 'react-router';

/** Lazy-loaded so CRM code (and charts) only download when someone opens CRM. */
export const crmRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="leads" replace /> },
  { path: 'leads', lazy: async () => ({ Component: (await import('./leads/LeadsPage')).LeadsPage }) },
  { path: 'leads/:leadId', lazy: async () => ({ Component: (await import('./leads/LeadDetailPage')).LeadDetailPage }) },
  { path: 'contacts', lazy: async () => ({ Component: (await import('./contacts/ContactsPage')).ContactsPage }) },
  { path: 'contacts/:contactId', lazy: async () => ({ Component: (await import('./contacts/DetailPages')).ContactDetailPage }) },
  { path: 'companies', lazy: async () => ({ Component: (await import('./contacts/ContactsPage')).CompaniesPage }) },
  { path: 'companies/:companyId', lazy: async () => ({ Component: (await import('./contacts/DetailPages')).CompanyDetailPage }) },
  { path: 'pipeline', lazy: async () => ({ Component: (await import('./pipeline/PipelinePage')).PipelinePage }) },
  { path: 'tasks', lazy: async () => ({ Component: (await import('./tasks/TasksPage')).TasksPage }) },
  { path: 'reports', lazy: async () => ({ Component: (await import('./reports/ReportsPage')).ReportsPage }) },
  { path: 'settings', lazy: async () => ({ Component: (await import('./settings/CrmSettingsPage')).CrmSettingsPage }) },
];
