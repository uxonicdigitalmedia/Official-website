# Phase 5 — UXONIC HR

Built: employees (with or without an app login), departments, shifts with grace minutes, weekly offs, holidays,
phone check-in / check-out with optional location, late marks, automatic half days, manager corrections,
monthly attendance register (CSV export), leave types with yearly allowance, leave requests, balances,
approvals with notifications, "Today" page and HR overview widget.

Plans: Growth and Business include HR. Starter does not.

Checks: `npm run check`, `npm run test:db` (HR suite), `npm run smoke -w web` (HR screens, check-in, leave apply/approve, register correction).

Not built yet: payroll, payslips, geofencing (location is recorded, not enforced), staff-count limits per plan.
