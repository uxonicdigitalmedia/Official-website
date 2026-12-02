// UXONIC HR: employees, check-in/out, late marks, manager corrections, leave rules, approvals, register, roles, isolation.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, mgr, emp, other, A, B, eAdmin, eMgr, eEmp, eShop, cl, lop;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const invite = async (who, email, role) => {
  const { r } = await one(admin, `select public.create_invitation($1, $2, $3) as r`, [A.id, email, role]);
  await t.as(who, `select public.accept_invitation($1)`, [r.token]);
};
const addEmployee = async (name, user = null, extra = {}) => (await one(admin,
  `insert into public.employees (org_id, full_name, user_id, weekly_offs, date_of_joining, created_by) values ($1, $2, $3, $4, $5, $6) returning id`,
  [A.id, name, user, extra.weekly_offs ?? '{0}', extra.doj ?? '2026-01-01', admin.id])).id;

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@a.test', 'Asha Admin');
  mgr = await t.user('mgr@a.test', 'Mani Manager');
  emp = await t.user('emp@a.test', 'Esha Employee');
  other = await t.user('owner@b.test', 'Bala Other');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Org A', null, '33')`));
  ({ create_organization: B } = await one(other, `select public.create_organization('Org B', null, '29')`));
  await invite(mgr, mgr.email, 'manager');
  await invite(emp, emp.email, 'employee');
  eAdmin = await addEmployee('Asha Admin', admin.id);
  eMgr = await addEmployee('Mani Manager', mgr.id);
  eEmp = await addEmployee('Esha Employee', emp.id);
  eShop = await addEmployee('Shop Helper'); // never logs in
  cl = (await one(admin, `select id from public.leave_types where org_id = $1 and code = 'CL'`, [A.id])).id;
  lop = (await one(admin, `select id from public.leave_types where org_id = $1 and code = 'LOP'`, [A.id])).id;
});
after(async () => { await t?.close(); });

describe('setup and records', () => {
  test('every workspace gets a default shift and leave types', async () => {
    assert.deepEqual(await t.as(other, `select name, start_time::text, is_default from public.shifts`), [{ name: 'General', start_time: '09:30:00', is_default: true }]);
    assert.deepEqual((await t.as(other, `select code from public.leave_types order by code`)).map((r) => r.code), ['CL', 'LOP', 'SL']);
  });

  test('only admins edit employees; a linked user must be a member', async () => {
    await rejects(t.as(mgr, `insert into public.employees (org_id, full_name, created_by) values ($1, 'X', $2)`, [A.id, mgr.id]), /row-level security/);
    await rejects(t.as(admin, `insert into public.employees (org_id, full_name, user_id, created_by) values ($1, 'Y', $2, $3)`, [A.id, other.id, admin.id]), 'not_a_member');
    await rejects(t.as(admin, `insert into public.employees (org_id, full_name, user_id, created_by) values ($1, 'Dup', $2, $3)`, [A.id, emp.id, admin.id]), /employees_user_uq/);
  });

  test('employees see only themselves; managers see the team; other workspaces see nothing', async () => {
    assert.deepEqual((await t.as(emp, `select full_name from public.employees`)).map((r) => r.full_name), ['Esha Employee']);
    assert.equal((await one(mgr, `select count(*)::int n from public.employees`)).n, 4);
    assert.equal((await one(other, `select count(*)::int n from public.employees`)).n, 0);
  });
});

describe('attendance', () => {
  test('check in, no double check-in, check out', async () => {
    const a = await one(emp, `select * from public.hr_check_in($1, '{"lat": 10.8, "lng": 78.7}')`, [A.id]);
    assert.equal(a.status, 'present');
    assert.equal(a.source, 'self');
    await rejects(t.as(emp, `select public.hr_check_in($1)`, [A.id]), 'already_checked_in');
    // pretend they checked in at 09:50 IST (20 min late, grace 10) and worked 8 hours
    await t.sql(`update public.attendance set check_in = (date + time '09:50') at time zone 'Asia/Kolkata' where id = $1`, [a.id]);
    await t.sql(`update public.attendance set check_in = check_in where id = $1`, [a.id]);
    assert.equal((await t.sql(`select late_minutes from public.attendance where id = $1`, [a.id]))[0].late_minutes, 20);
    await t.sql(`update public.attendance set check_in = now() - interval '8 hours' where id = $1`, [a.id]);
    const out = await one(emp, `select * from public.hr_check_out($1)`, [A.id]);
    assert.ok(out.worked_minutes >= 479 && out.worked_minutes <= 481);
    assert.equal(out.status, 'present');
    await rejects(t.as(emp, `select public.hr_check_out($1)`, [A.id]), 'not_checked_in');
  });

  test('a short self check-out is a half day', async () => {
    const a = await one(mgr, `select * from public.hr_check_in($1)`, [A.id]);
    await t.sql(`update public.attendance set check_in = now() - interval '2 hours' where id = $1`, [a.id]);
    assert.equal((await one(mgr, `select * from public.hr_check_out($1)`, [A.id])).status, 'half_day');
  });

  test('a member without an employee record cannot check in', async () => {
    await rejects(t.as(other, `select public.hr_check_in($1)`, [B.id]), 'not_an_employee');
  });

  test('attendance cannot be written directly; employees cannot correct it', async () => {
    await rejects(t.as(emp, `update public.attendance set status = 'present'`), /permission denied/);
    await rejects(t.as(emp, `select public.hr_set_attendance($1, '2026-11-02', 'present')`, [eEmp]), 'forbidden');
  });

  test('managers mark and correct days; not in the future', async () => {
    await t.as(mgr, `select public.hr_set_attendance($1, '2026-11-02', 'present', '2026-11-02 04:00+00', '2026-11-02 12:30+00', 'Forgot to check in')`, [eShop]);
    const a = (await t.sql(`select status, worked_minutes, source, late_minutes from public.attendance where employee_id = $1 and date = '2026-11-02'`, [eShop]))[0];
    assert.deepEqual(a, { status: 'present', worked_minutes: 510, source: 'manager', late_minutes: 0 });
    await t.as(mgr, `select public.hr_set_attendance($1, '2026-11-02', 'absent')`, [eShop]);
    assert.equal((await t.sql(`select check_in from public.attendance where employee_id = $1 and date = '2026-11-02'`, [eShop]))[0].check_in, null);
    await rejects(t.as(mgr, `select public.hr_set_attendance($1, current_date + 5, 'present')`, [eShop]), 'date_in_future');
  });

  test('employees see only their own attendance', async () => {
    const rows = await t.as(emp, `select employee_id from public.attendance`);
    assert.ok(rows.length >= 1 && rows.every((r) => r.employee_id === eEmp));
  });
});

describe('leave', () => {
  let req;
  test('days skip weekly offs and holidays', async () => {
    await t.as(admin, `insert into public.holidays (org_id, date, name) values ($1, '2030-01-18', 'Pongal')`, [A.id]);
    // Thu 17 Jan → Mon 21 Jan 2030: Thu, (Fri holiday), Sat, (Sun off), Mon = 3 days
    req = (await one(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, reason, created_by)
                            values ($1, $2, $3, '2030-01-17', '2030-01-21', 'Family function', $4) returning id, days, status`, [A.id, eEmp, cl, emp.id]));
    assert.deepEqual([Number(req.days), req.status], [3, 'pending']);
  });

  test('approvers are notified; overlaps and over-balance are refused', async () => {
    const n = await t.sql(`select user_id from public.notifications where kind = 'leave.requested' order by user_id`);
    assert.deepEqual(n.map((r) => r.user_id).sort(), [admin.id, mgr.id].sort());
    await rejects(t.as(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, created_by) values ($1, $2, $3, '2030-01-21', '2030-01-22', $4)`, [A.id, eEmp, cl, emp.id]), 'leave_overlap');
    await rejects(t.as(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, created_by) values ($1, $2, $3, '2030-03-01', '2030-03-31', $4)`, [A.id, eEmp, cl, emp.id]), 'leave_balance_exceeded');
    // unpaid leave has no limit; a Sunday alone has no working days
    await t.as(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, created_by) values ($1, $2, $3, '2030-03-01', '2030-03-31', $4)`, [A.id, eEmp, lop, emp.id]);
    await rejects(t.as(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, created_by) values ($1, $2, $3, '2030-01-20', '2030-01-20', $4)`, [A.id, eEmp, cl, emp.id]), 'leave_no_working_days');
  });

  test('employees cannot apply for someone else or decide', async () => {
    await rejects(t.as(emp, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, created_by) values ($1, $2, $3, '2030-02-01', '2030-02-01', $4)`, [A.id, eShop, cl, emp.id]), /row-level security/);
    await rejects(t.as(emp, `select public.hr_decide_leave($1, 'approved')`, [req.id]), 'forbidden');
  });

  test('a manager cannot approve their own leave; an admin can', async () => {
    const own = (await one(mgr, `insert into public.leave_requests (org_id, employee_id, leave_type_id, from_date, to_date, half_day, created_by) values ($1, $2, $3, '2030-02-04', '2030-02-04', true, $4) returning id, days`, [A.id, eMgr, cl, mgr.id]));
    assert.equal(Number(own.days), 0.5);
    await rejects(t.as(mgr, `select public.hr_decide_leave($1, 'approved')`, [own.id]), 'cannot_approve_own');
    await t.as(admin, `select public.hr_decide_leave($1, 'approved')`, [own.id]);
  });

  test('approve → employee notified, balance updated, cannot decide twice', async () => {
    await t.as(mgr, `select public.hr_decide_leave($1, 'approved', 'Enjoy')`, [req.id]);
    assert.equal((await t.sql(`select count(*)::int n from public.notifications where user_id = $1 and kind = 'leave.approved'`, [emp.id]))[0].n, 1);
    await rejects(t.as(mgr, `select public.hr_decide_leave($1, 'rejected')`, [req.id]), 'invalid_status');
    const bal = (await one(emp, `select public.hr_leave_balances($1, 2030) b`, [eEmp])).b;
    const c = bal.find((x) => x.code === 'CL');
    assert.deepEqual([Number(c.used), Number(c.balance)], [3, 9]);
    await rejects(t.as(other, `select public.hr_leave_balances($1, 2030)`, [eEmp]), 'forbidden');
  });

  test('employees cancel their own future leave', async () => {
    await t.as(emp, `select public.hr_cancel_leave($1)`, [req.id]);
    assert.equal((await t.sql(`select status from public.leave_requests where id = $1`, [req.id]))[0].status, 'cancelled');
    await rejects(t.as(emp, `select public.hr_cancel_leave($1)`, [req.id]), 'invalid_status');
  });

  test('employees see only their own requests', async () => {
    const rows = await t.as(emp, `select employee_id from public.leave_requests`);
    assert.ok(rows.length > 0 && rows.every((r) => r.employee_id === eEmp));
    assert.equal((await one(other, `select count(*)::int n from public.leave_requests`)).n, 0);
  });
});

describe('register and overview', () => {
  test('monthly register codes days and totals', async () => {
    await t.as(admin, `insert into public.holidays (org_id, date, name) values ($1, '2026-10-02', 'Gandhi Jayanti')`, [A.id]);
    await t.as(mgr, `select public.hr_set_attendance($1, '2026-10-01', 'present', '2026-10-01 04:00+00', '2026-10-01 12:30+00')`, [eShop]);
    await t.as(mgr, `select public.hr_set_attendance($1, '2026-10-03', 'half_day')`, [eShop]);
    const m = (await one(mgr, `select public.hr_month($1, '2026-10-01') m`, [A.id])).m;
    const shop = m.employees.find((e) => e.id === eShop);
    assert.deepEqual(shop.cells.slice(0, 5), ['P', 'HO', 'H', 'WO', 'A']); // 1 Oct Thu … 4 Oct Sun, 5 Oct Mon absent
    assert.equal(shop.cells.length, 31);
    assert.equal(shop.present, 1);
    assert.equal(m.holidays.length, 1);
    // employees only get their own row
    const mine = (await one(emp, `select public.hr_month($1, '2026-10-01') m`, [A.id])).m;
    assert.deepEqual(mine.employees.map((e) => e.id), [eEmp]);
  });

  test('overview: team numbers for managers, "me" for everyone', async () => {
    const o = (await one(mgr, `select public.hr_overview($1) o`, [A.id])).o;
    assert.equal(o.team.headcount, 4);
    assert.ok(o.team.present >= 2);
    const e = (await one(emp, `select public.hr_overview($1) o`, [A.id])).o;
    assert.equal(e.team, null);
    assert.equal(e.me.employee_id, eEmp);
    assert.ok(e.me.attendance.check_in);
  });

  test('HR is gated by plan', async () => {
    await t.sql(`update public.subscriptions set plan_code = 'crm_app', status = 'active' where org_id = $1`, [B.id]);
    await rejects(t.as(other, `select public.hr_overview($1)`, [B.id]), 'forbidden');
    assert.equal((await one(other, `select count(*)::int n from public.shifts`)).n, 0);
  });
});

describe('check-in at the office (geofencing)', () => {
  const near = '{"lat": 10.8053, "lng": 78.6859, "accuracy": 20}';     // ~40 m from the office
  const far = '{"lat": 13.0827, "lng": 80.2707, "accuracy": 20}';      // Chennai, ~300 km away
  const reset = () => t.sql(`delete from public.attendance where employee_id = $1`, [eAdmin]);

  test('only admins set offices and the mode', async () => {
    await rejects(t.as(emp, `insert into public.hr_locations (org_id, name, lat, lng) values ($1, 'Office', 10.805, 78.6856)`, [A.id]), /row-level security/);
    await t.as(admin, `insert into public.hr_locations (org_id, name, lat, lng, radius_m) values ($1, 'Trichy office', 10.8050, 78.6856, 150)`, [A.id]);
    await t.as(admin, `insert into public.hr_policies (org_id, geofence) values ($1, 'block')`, [A.id]);
    assert.equal((await t.as(emp, `select name from public.hr_locations where org_id = $1`, [A.id])).length, 1);
  });

  test('block: no location or far away is refused; at the office works', async () => {
    await reset();
    await rejects(t.as(admin, `select public.hr_check_in($1)`, [A.id]), 'location_required');
    await rejects(t.as(admin, `select public.hr_check_in($1, $2)`, [A.id, far]), 'outside_office');
    const a = await one(admin, `select * from public.hr_check_in($1, $2)`, [A.id, near]);
    assert.equal(a.check_in_outside, false);
    assert.ok(a.check_in_distance_m < 100);
  });

  test('warn: away check-in works but is marked for the manager', async () => {
    await reset();
    await t.as(admin, `update public.hr_policies set geofence = 'warn' where org_id = $1`, [A.id]);
    const a = await one(admin, `select * from public.hr_check_in($1, $2)`, [A.id, far]);
    assert.equal(a.check_in_outside, true);
    assert.ok(a.check_in_distance_m > 250000);
    await t.as(admin, `update public.hr_policies set geofence = 'off' where org_id = $1`, [A.id]);
  });
});

describe('payroll', () => {
  // September 2026: 30 days, Sundays (6, 13, 20, 27) off → 26 working days.
  const sept = (d) => `2026-09-${String(d).padStart(2, '0')}`;
  const working = Array.from({ length: 30 }, (_, i) => i + 1).filter((d) => ![6, 13, 20, 27].includes(d));
  before(async () => {
    for (const d of working) {
      // 1–2 absent, 3 half day, 4 not marked, 5 paid leave, the rest present
      if (d === 4) continue;
      const status = d <= 2 ? 'absent' : d === 3 ? 'half_day' : d === 5 ? 'on_leave' : 'present';
      await t.sql(`insert into public.attendance (org_id, employee_id, date, status, source) values ($1, $2, $3, $4, 'manager')`, [A.id, eShop, sept(d), status]);
    }
  });
  const slip = async () => one(admin, `select * from public.payslips where employee_id = $1 and month = '2026-09-01'`, [eShop]);

  test('fixed deduction per absent day: half day = half, not marked = absent, paid leave = paid', async () => {
    await t.as(admin, `select public.hr_set_pay($1, 26000, 500)`, [eShop]);
    await t.as(admin, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]);
    const s = await slip();
    assert.deepEqual([s.working_days, s.lost_days, s.unmarked_days, s.leave_days, s.half_days].map(Number), [26, 3.5, 1, 1, 1]);
    assert.equal(Number(s.absent_amount), 1750);   // 3.5 × ₹500
    assert.equal(Number(s.earned), 24250);
    assert.equal(Number(s.net_pay), 24250);
  });

  test('without a fixed rate: salary × paid days ÷ working days', async () => {
    await t.as(admin, `select public.hr_set_pay($1, 26000, null)`, [eShop]);
    await t.as(admin, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]);
    const s = await slip();
    assert.equal(Number(s.absent_amount), 3500);  // 26000 × 3.5 ÷ 26
    assert.equal(Number(s.earned), 22500);
  });

  test('allowances, bonus and deductions; regenerate keeps them; paid is locked', async () => {
    const s = await slip();
    await t.as(admin, `select public.hr_payslip_update($1, 1000, 500, 200, 'Festival bonus')`, [s.id]);
    await t.as(admin, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]);
    assert.equal(Number((await slip()).net_pay), 22500 + 1000 + 500 - 200);
    await t.as(admin, `select public.hr_payslip_status($1, 'paid', '2026-10-01', 'Bank transfer')`, [s.id]);
    await rejects(t.as(admin, `select public.hr_payslip_update($1, 0, 0, 0)`, [s.id]), 'document_locked');
    await t.as(admin, `select public.hr_set_pay($1, 99999, null)`, [eShop]);
    await t.as(admin, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]);
    assert.equal(Number((await slip()).monthly_salary), 26000);   // the paid payslip did not change
    await rejects(t.as(admin, `select public.hr_payroll_generate($1, '2030-01-01')`, [A.id]), 'date_in_future');
  });

  test('pay is private: staff see only their own; only HR admins run payroll', async () => {
    await t.as(admin, `select public.hr_set_pay($1, 30000, null)`, [eEmp]);
    await t.as(admin, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]);
    const mine = await t.as(emp, `select employee_id from public.payslips`);
    assert.ok(mine.length >= 1 && mine.every((r) => r.employee_id === eEmp));
    assert.deepEqual((await t.as(emp, `select employee_id from public.employee_pay`)).map((r) => r.employee_id), [eEmp]);
    await rejects(t.as(mgr, `select public.hr_payroll_generate($1, '2026-09-01')`, [A.id]), 'forbidden');
    await rejects(t.as(emp, `select public.hr_set_pay($1, 1, null)`, [eEmp]), 'forbidden');
    await rejects(t.as(other, `select public.hr_set_pay($1, 1, null)`, [eShop]), 'forbidden');
    await rejects(t.as(emp, `insert into public.payslips (org_id, employee_id, month) values ($1, $2, '2026-08-01')`, [A.id, eEmp]), /permission denied/);
  });
});
