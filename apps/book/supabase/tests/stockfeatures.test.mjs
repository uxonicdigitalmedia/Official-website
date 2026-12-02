// Batch & expiry (FEFO) and box ↔ piece units.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, emp, other, A, main, med;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@med.test', 'Asha');
  emp = await t.user('emp@med.test', 'Esha');
  other = await t.user('x@other.test', 'X');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Asha Medicals', null, '33')`));
  await one(other, `select public.create_organization('Other', null, '33')`);
  const { r } = await one(admin, `select public.create_invitation($1, $2, 'employee') as r`, [A.id, emp.email]);
  await t.as(emp, `select public.accept_invitation($1)`, [r.token]);
  main = (await one(admin, `select id from public.warehouses where org_id = $1 and is_default`, [A.id])).id;
  med = (await one(admin, `insert into public.products (org_id, name, unit, sale_price, created_by) values ($1, 'Paracetamol 500', 'strip', 20, $2) returning id`, [A.id, admin.id])).id;
});
after(async () => { await t?.close(); });

test('batches in, sales out: what remains belongs to the latest expiries (FEFO)', async () => {
  await t.as(admin, `select public.record_stock_batch($1, $2, 'opening', 10, 'b1', $3)`, [med, main, day(20)]);
  await t.as(admin, `select public.record_stock_batch($1, $2, 'in', 30, 'B2', $3)`, [med, main, day(200)]);
  let rows = await t.as(admin, `select batch_no, quantity::float q from public.stock_batches($1, $2)`, [A.id, med]);
  assert.deepEqual(rows, [{ batch_no: 'B1', q: 10 }, { batch_no: 'B2', q: 30 }]);
  await t.as(admin, `select public.record_stock($1, $2, 'out', 12, 'Sold')`, [med, main]); // 10 of B1 + 2 of B2
  rows = await t.as(admin, `select batch_no, quantity::float q from public.stock_batches($1, $2)`, [A.id, med]);
  assert.deepEqual(rows, [{ batch_no: 'B2', q: 28 }]);
});

test('expiring soon lists only batches within the window; employees can read, not write; other workspaces see nothing', async () => {
  await t.as(admin, `select public.record_stock_batch($1, $2, 'in', 5, 'B3', $3)`, [med, main, day(10)]);
  // B3 came in after the sale, so it is all still in hand (B2 28 + B3 5)
  const soon = await t.as(emp, `select batch_no, quantity::float q from public.stock_batches($1, null, 30)`, [A.id]);
  assert.deepEqual(soon, [{ batch_no: 'B3', q: 5 }]);
  await rejects(t.as(emp, `select public.record_stock_batch($1, $2, 'in', 5, 'B4', null)`, [med, main]), 'forbidden');
  assert.equal((await t.as(other, `select * from public.stock_batches($1)`, [A.id])).length, 0);
  await rejects(t.as(admin, `select public.record_stock_batch($1, $2, 'in', 5, null, null)`, [med, main]), 'invalid_input');
});

test('goods received on a purchase order carry batch & expiry', async () => {
  const sup = (await one(admin, `insert into public.suppliers (org_id, name, created_by) values ($1, 'Pharma Dist', $2) returning id`, [A.id, admin.id])).id;
  const po = (await one(admin, `select public.save_purchase_order(null, $1::jsonb, $2::jsonb) as r`, [
    JSON.stringify({ org_id: A.id, supplier_id: sup, warehouse_id: main, order_date: day(0) }),
    JSON.stringify([{ product_id: med, description: 'Paracetamol 500', quantity: 50, rate: 12, tax_rate: 12 }])])).r;
  const poId = po;
  await t.as(admin, `select public.order_purchase_order($1)`, [poId]);
  const item = (await one(admin, `select id from public.purchase_order_items where po_id = $1`, [poId])).id;
  await t.as(admin, `select public.receive_purchase_order($1, $2::jsonb)`, [poId, JSON.stringify([{ item_id: item, quantity: 50, batch_no: 'p77', expiry_date: day(400) }])]);
  const b = await t.as(admin, `select batch_no, quantity::float q, expiry_date::text e from public.stock_batches($1, $2) where batch_no = 'P77'`, [A.id, med]);
  assert.deepEqual(b, [{ batch_no: 'P77', q: 50, e: day(400) }]);
});

test('box ↔ piece is stored on the product', async () => {
  const p = (await one(admin, `insert into public.products (org_id, name, unit, purchase_unit, units_per_purchase, sale_price, created_by) values ($1, 'Screws 6mm', 'pcs', 'box', 100, 1, $2) returning purchase_unit, units_per_purchase::float n`, [A.id, admin.id]));
  assert.deepEqual(p, { purchase_unit: 'box', n: 100 });
  await rejects(t.as(admin, `insert into public.products (org_id, name, units_per_purchase, created_by) values ($1, 'Bad', 0, $2)`, [A.id, admin.id]), /check constraint/);
});
