# ERP customer onboarding

Run `apps/website/database/erp_onboarding.sql` once in the website Supabase SQL Editor before using this feature. The new table is separate from `erp_clients`, which remains the billing customer list.

Staff with admin or accountant role can create and edit onboarding records; admin, accountant and HR can read them. Open ERP → Onboard Clients to see project references and delivery deadlines. Each record has a print-ready Customer Onboarding Form and customer acknowledgement; use the browser’s Save as PDF option.

ERP report exports and UXONIC Books CRM, stock, attendance and payroll exports use the same print-to-PDF browser flow. Books billing invoice and quotation downloads remain direct PDF downloads. JSON backup and CSV import templates stay machine-readable.
