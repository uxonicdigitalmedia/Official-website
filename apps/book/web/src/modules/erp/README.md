# UXONIC ERP

Products & services (shared with Billing lines), categories, godowns/branches, stock per godown, an immutable
stock ledger, suppliers, purchase orders with goods received, low-stock alerts and Code 128 barcode labels.

- Database: `supabase/migrations/20261114000100_erp_schema.sql`, tests in `supabase/tests/erp.test.mjs`.
- Stock only changes through `stock_movements` (trigger keeps `stock_levels` in sync; rows can't be edited).
  Manual changes go through `record_stock` (in / out / count / transfer / opening).
- Issuing an invoice writes `sale_out` from the invoice's godown (or the default one); voiding writes `sale_return`.
  Sales may take stock below zero (the shop already handed the goods over); manual outs and transfers may not.
- Receiving a PO (`receive_purchase_order`) writes `purchase_in` at the PO rate; over-receipt is refused.
- Permissions: `erp.products.manage`, `erp.stock.adjust`, `erp.purchases.manage` (admin, manager). Employees read only.
- Billing workspaces without ERP can still read products, so the invoice product picker works for both.
