// Instant billing: save + issue + paid in one step.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, emp, A, prod, main;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@shop.test', 'Asha');
  emp = await t.user('emp@shop.test', 'Esha');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Asha Silks', null, '33')`));
  const { r } = await one(admin, `select public.create_invitation($1, $2, 'employee') as r`, [A.id, emp.email]);
  await t.as(emp, `select public.accept_invitation($1)`, [r.token]);
  main = (await one(admin, `select id from public.warehouses where org_id = $1 and is_default`, [A.id])).id;
  prod = (await one(admin, `insert into public.products (org_id, name, unit, hsn_sac, tax_rate, sale_price, created_by) values ($1, 'Silk saree', 'pcs', '5007', 5, 1000, $2) returning id`, [A.id, admin.id])).id;
  await t.as(admin, `select public.record_stock($1, $2, 'opening', 10)`, [prod, main]);
});
after(async () => { await t?.close(); });

const bill = (extra = {}) => JSON.stringify({ bill_to: { name: '', phone: '9876543210' }, method: 'cash', tendered: 2200,
  items: [{ product_id: prod, description: 'Silk saree', hsn_sac: '5007', quantity: 2, unit: 'pcs', rate: 1000, discount_pct: 0, tax_rate: 5 }], ...extra });

test('one call: numbered, paid in full, stock reduced, change worked out', async () => {
  const r = (await one(admin, `select public.instant_bill($1, $2::jsonb) as r`, [A.id, bill()])).r;
  assert.ok(r.number);
  assert.equal(Number(r.total), 2100);
  assert.equal(Number(r.change), 100);
  const inv = await one(admin, `select status::text s, amount_paid::float p, bill_to from public.invoices where id = $1`, [r.id]);
  assert.equal(inv.s, 'paid'); assert.equal(inv.p, 2100);
  assert.equal(inv.bill_to.name, 'Cash customer');
  const [{ q }] = await t.sql(`select quantity::float q from public.stock_levels where product_id = $1`, [prod]);
  assert.equal(q, 8);
  const [{ m }] = await t.sql(`select method::text m from public.payments where invoice_id = $1`, [r.id]);
  assert.equal(m, 'cash');
});

test('only where Instant bill is switched on (Settings → Business & features)', async () => {
  await t.as(admin, `select public.set_business_type($1, 'services')`, [A.id]);
  await rejects(t.as(admin, `select public.instant_bill($1, $2::jsonb)`, [A.id, bill()]), 'feature_off');
  await t.as(admin, `select public.save_product_features($1, '{"instant_bill":true,"track_stock":true}'::jsonb)`, [A.id]);
  const r = (await one(admin, `select public.instant_bill($1, $2::jsonb) as r`, [A.id, bill()])).r;
  assert.ok(r.number);
  await t.as(admin, `select public.set_business_type($1, 'clothing')`, [A.id]);
});

test('bad input is refused and nothing is left half-done', async () => {
  const before = (await t.sql(`select count(*)::int n from public.invoices`))[0].n;
  await rejects(t.as(admin, `select public.instant_bill($1, $2::jsonb)`, [A.id, bill({ method: 'cheque' })]), 'invalid_input');
  await rejects(t.as(admin, `select public.instant_bill($1, $2::jsonb)`, [A.id, bill({ items: [] })]), 'invalid_input');
  assert.equal((await t.sql(`select count(*)::int n from public.invoices`))[0].n, before);
});
