# UXONIC HR

Employees (with or without an app login), departments, shifts, holidays, attendance (phone check-in/out with optional
location, late marks, half days, manager corrections), leave types and balances, leave requests and approvals, and a
monthly attendance register (CSV export).

- Database: `supabase/migrations/20261115000100_hr_schema.sql`, tests in `supabase/tests/hr.test.mjs`.
- Attendance and leave decisions only change through RPCs (`hr_check_in`, `hr_check_out`, `hr_set_attendance`,
  `hr_decide_leave`, `hr_cancel_leave`). Worked time, late minutes and leave days are computed in the database.
- Days are in the workspace timezone. Leave days skip the employee's weekly offs and the workspace holidays.
- Permissions: `hr.employees.manage` (admin), `hr.attendance.manage` and `hr.leave.approve` (admin, manager).
  Employees see only their own record, attendance and leave. A manager cannot approve their own leave; an admin can.
- Payroll is not built yet.
