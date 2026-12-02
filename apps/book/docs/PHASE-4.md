# Phase 4 — UXONIC ERP

Built: products & services, categories, godowns, stock per godown, stock ledger, stock in/out/count/transfer/opening,
suppliers, purchase orders (draft → ordered → partly received → received, cancel), invoice ↔ stock link,
invoice product picker + godown, low-stock list, stock valuation at purchase cost, CSV export, barcode labels
(Code 128, A4 sheet), ERP overview widget.

Plans: Growth and Business include ERP. Starter does not.

Checks: `npm run check`, `npm run test:db` (ERP suite), `npm run smoke -w web` (ERP screens, picker, stock update, PO receive, labels).

Next: UXONIC HR (employees, attendance, leave).
