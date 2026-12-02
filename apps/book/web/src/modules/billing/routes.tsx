import { Navigate, type RouteObject } from 'react-router';

export const billingRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="invoices" replace /> },
  { path: 'instant', lazy: async () => ({ Component: (await import('./pos/InstantBillPage')).InstantBillPage }) },
  { path: 'invoices/:id/receipt', lazy: async () => ({ Component: (await import('./pos/ReceiptPage')).ReceiptPage }) },
  { path: 'invoices', lazy: async () => { const m = await import('./documents/DocumentsListPage'); return { Component: () => <m.DocumentsListPage kind="invoice" /> }; } },
  { path: 'invoices/new', lazy: async () => { const m = await import('./documents/DocumentEditorPage'); return { Component: () => <m.DocumentEditorPage kind="invoice" /> }; } },
  { path: 'invoices/:id', lazy: async () => { const m = await import('./documents/DocumentViewPage'); return { Component: () => <m.DocumentViewPage kind="invoice" /> }; } },
  { path: 'invoices/:id/edit', lazy: async () => { const m = await import('./documents/DocumentEditorPage'); return { Component: () => <m.DocumentEditorPage kind="invoice" /> }; } },
  { path: 'quotations', lazy: async () => { const m = await import('./documents/DocumentsListPage'); return { Component: () => <m.DocumentsListPage kind="quotation" /> }; } },
  { path: 'quotations/new', lazy: async () => { const m = await import('./documents/DocumentEditorPage'); return { Component: () => <m.DocumentEditorPage kind="quotation" /> }; } },
  { path: 'quotations/:id', lazy: async () => { const m = await import('./documents/DocumentViewPage'); return { Component: () => <m.DocumentViewPage kind="quotation" /> }; } },
  { path: 'quotations/:id/edit', lazy: async () => { const m = await import('./documents/DocumentEditorPage'); return { Component: () => <m.DocumentEditorPage kind="quotation" /> }; } },
  { path: 'payments', lazy: async () => ({ Component: (await import('./payments/PaymentsPage')).PaymentsPage }) },
  { path: 'expenses', lazy: async () => ({ Component: (await import('./expenses/ExpensesPage')).ExpensesPage }) },
  { path: 'reports', lazy: async () => ({ Component: (await import('./reports/BillingReportsPage')).BillingReportsPage }) },
  { path: 'statement', lazy: async () => ({ Component: (await import('./StatementPage')).StatementPage }) },
];
