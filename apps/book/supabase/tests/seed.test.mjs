// The development seed loads cleanly on top of the migrations and respects RLS.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDb } from './helpers.mjs';

let t;
before(async () => {
  t = await createTestDb();
  await t.sql(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'));
});
after(async () => { await t?.close(); });

test('two workspaces with admin, manager and employee each', async () => {
  const rows = await t.sql(`select o.slug, m.role::text, count(*)::int n from public.memberships m
                            join public.organizations o on o.id = m.org_id group by 1, 2 order by 1, 2`);
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => r.n === 1));
});

test('seeded users are isolated by workspace', async () => {
  const xyzEmployee = { id: 'b0000000-0000-4000-8000-000000000003', email: 'employee@xyzinteriors.test' };
  const orgs = await t.as(xyzEmployee, `select slug from public.organizations`);
  assert.deepEqual(orgs.map((o) => o.slug), ['xyz-interiors']);
});

test('seed can be re-run safely', async () => {
  await t.sql(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'));
  assert.equal((await t.sql(`select count(*)::int n from public.organizations`))[0].n, 2);
});

test('CRM sample data loads and respects roles', async () => {
  const abcEmp = { id: 'a0000000-0000-4000-8000-000000000003', email: 'employee@abcdigital.test' };
  const abcMgr = { id: 'a0000000-0000-4000-8000-000000000002', email: 'manager@abcdigital.test' };
  const empLeads = (await t.as(abcEmp, `select count(*)::int n from public.leads`))[0].n;
  const mgrLeads = (await t.as(abcMgr, `select count(*)::int n from public.leads`))[0].n;
  assert.equal(mgrLeads, 7);
  assert.ok(empLeads > 0 && empLeads < mgrLeads, `employee sees ${empLeads} of ${mgrLeads}`);
  const deals = await t.as(abcMgr, `select count(*)::int n from public.deals`);
  assert.equal(deals[0].n, 4);
  const xyzEmp = { id: 'b0000000-0000-4000-8000-000000000003', email: 'employee@xyzinteriors.test' };
  const crossOrg = await t.as(xyzEmp, `select count(*)::int n from public.contacts where org_id = 'c0000000-0000-4000-8000-00000000000a'`);
  assert.equal(crossOrg[0].n, 0);
});

test('Billing sample data: numbered invoices, statuses and payments', async () => {
  const rows = await t.sql(`select number, status from public.invoices where org_id = 'c0000000-0000-4000-8000-00000000000a' order by created_at`);
  assert.deepEqual(rows.map((r) => r.status).sort(), ['draft', 'overdue', 'paid', 'partially_paid']); // same transaction → same created_at
  const numbers = rows.filter((r) => r.number).map((r) => r.number.split('/')[2]).sort();
  assert.deepEqual(numbers, ['0001', '0002', '0003']);
  const igst = await t.sql(`select igst from public.invoices where bill_to->>'name' = 'Bengaluru Bakes'`);
  assert.equal(Number(igst[0].igst), 2700);
  const exp = await t.sql(`select status from public.expenses where org_id = 'c0000000-0000-4000-8000-00000000000a' order by expense_date`);
  assert.equal(exp.length, 3);
});
