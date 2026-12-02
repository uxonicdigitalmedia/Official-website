import { Navigate, type RouteObject } from 'react-router';

export const hrRoutes: RouteObject[] = [
  { index: true, element: <Navigate to="today" replace /> },
  { path: 'today', lazy: async () => ({ Component: (await import('./today/TodayPage')).TodayPage }) },
  { path: 'employees', lazy: async () => ({ Component: (await import('./employees/EmployeesPage')).EmployeesPage }) },
  { path: 'employees/:id', lazy: async () => ({ Component: (await import('./employees/EmployeeDetailPage')).EmployeeDetailPage }) },
  { path: 'attendance', lazy: async () => ({ Component: (await import('./attendance/AttendancePage')).AttendancePage }) },
  { path: 'leave', lazy: async () => ({ Component: (await import('./leave/LeavePage')).LeavePage }) },
  { path: 'payroll', lazy: async () => ({ Component: (await import('./payroll/PayrollPage')).PayrollPage }) },
  { path: 'payroll/:id', lazy: async () => ({ Component: (await import('./payroll/PayslipPage')).PayslipPage }) },
  { path: 'settings', lazy: async () => ({ Component: (await import('./settings/HrSettingsPage')).HrSettingsPage }) },
];
