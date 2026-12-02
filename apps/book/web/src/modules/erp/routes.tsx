import { Navigate, type RouteObject } from 'react-router';

export const erpRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="products" replace /> },
  { path: 'products', lazy: async () => ({ Component: (await import('./products/ProductsPage')).ProductsPage }) },
  { path: 'products/:id', lazy: async () => ({ Component: (await import('./products/ProductDetailPage')).ProductDetailPage }) },
  { path: 'stock', lazy: async () => ({ Component: (await import('./stock/StockPage')).StockPage }) },
  { path: 'movements', lazy: async () => ({ Component: (await import('./stock/MovementsPage')).MovementsPage }) },
  { path: 'purchases', lazy: async () => ({ Component: (await import('./purchases/PurchaseOrdersPage')).PurchaseOrdersPage }) },
  { path: 'purchases/new', lazy: async () => ({ Component: (await import('./purchases/PurchaseOrderEditorPage')).PurchaseOrderEditorPage }) },
  { path: 'purchases/:id', lazy: async () => ({ Component: (await import('./purchases/PurchaseOrderViewPage')).PurchaseOrderViewPage }) },
  { path: 'purchases/:id/edit', lazy: async () => ({ Component: (await import('./purchases/PurchaseOrderEditorPage')).PurchaseOrderEditorPage }) },
  { path: 'suppliers', lazy: async () => ({ Component: (await import('./suppliers/SuppliersPage')).SuppliersPage }) },
  { path: 'expiry', lazy: async () => ({ Component: (await import('./expiry/ExpiryPage')).ExpiryPage }) },
  { path: 'serials', lazy: async () => ({ Component: (await import('./serials/SerialsPage')).SerialsPage }) },
  { path: 'labels', lazy: async () => ({ Component: (await import('./labels/LabelsPage')).LabelsPage }) },
  { path: 'settings', lazy: async () => ({ Component: (await import('./settings/ErpSettingsPage')).ErpSettingsPage }) },
];
