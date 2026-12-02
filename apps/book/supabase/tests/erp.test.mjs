// UXONIC ERP: stock ledger, transfers, counts, purchase orders, invoice → stock, roles, isolation.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, emp, other, A, B, main, branch, pen, service;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const qty = async (product, wh) => Number((await t.sql(`select coalesce((select quantity from public.stock_levels where product_id = $1 and warehouse_id = $2), 0) q`, [product, wh]))[0].q);

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@a.test', 'Asha Admin');
  emp = await t.user('emp@a.test', 'Esha Employee');
  other = await t.user('owner@b.test', 'Bala Other');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Org A', null, '33')`));
  ({ create_organization: B } = await one(other, `select public.create_organization('Org B', null, '29')`));
  const { r } = await one(admin, `select public.create_invitation($1, $2, 'employee') as r`, [A.id, emp.email]);
  await t.as(emp, `select public.accept_invitation($1)`, [r.token]);
  main = (await one(admin, `select id from public.warehouses where org_id = $1 and is_default`, [A.id])).id;
  branch = (await one(admin, `insert into public.warehouses (org_id, name, code) values ($1, 'Karur branch', 'KRR') returning id`, [A.id])).id;
  pen = (await one(admin, `insert into public.products (org_id, name, sku, unit, hsn_sac, tax_rate, sale_price, purchase_price, reorder_level, created_by)
                           values ($1, 'Office chair', 'CHR-01', 'nos', '9401', 18, 4500, 3200, 5, $2) returning id`, [A.id, admin.id])).id;
  service = (await one(admin, `insert into public.products (org_id, type, name, track_stock, sale_price, created_by) values ($1, 'service', 'Installation', false, 500, $2) returning id`, [A.id, admin.id])).id;
});
after(async () => { await t?.close(); });

describe('setup', () => {
  test('every workspace gets a default godown', async () => {
    const w = await t.as(other, `select name, is_default from public.warehouses`);
    assert.deepEqual(w, [{ name: 'Main godown', is_default: true }]);
  });
});

describe('stock ledger', () => {
  test('opening, in, out and counts keep levels right', async () => {
    await t.as(admin, `select public.record_stock($1, $2, 'opening', 20, 'Opening stock')`, [pen, main]);
    await t.as(admin, `select public.record_stock($1, $2, 'in', 5)`, [pen, main]);
    await t.as(admin, `select public.record_stock($1, $2, 'out', 3, 'Damaged')`, [pen, main]);
    assert.equal(await qty(pen, main), 22);
    await t.as(admin, `select public.record_stock($1, $2, 'count', 20, 'Monthly count')`, [pen, main]);
    assert.equal(await qty(pen, main), 20);
    const types = (await t.sql(`select type from public.stock_movements where product_id = $1 order by created_at, type`, [pen])).map((r) => r.type);
    assert.ok(types.includes('adjustment_out') && types.includes('opening'));
  });

  test('cannot take out more than is there; sales may go negative', async () => {
    await rejects(t.as(admin, `select public.record_stock($1, $2, 'out', 999)`, [pen, main]), 'insufficient_stock');
    assert.equal(await qty(pen, main), 20); // rolled back
  });

  test('transfer moves stock between godowns', async () => {
    await t.as(admin, `select public.record_stock($1, $2, 'transfer', 8, null, $3)`, [pen, main, branch]);
    assert.deepEqual([await qty(pen, main), await qty(pen, branch)], [12, 8]);
    await rejects(t.as(admin, `select public.record_stock($1, $2, 'transfer', 100, null, $3)`, [pen, branch, main]), 'insufficient_stock');
  });

  test('the ledger cannot be edited or deleted; services carry no stock', async () => {
    await rejects(t.as(admin, `update public.stock_movements set quantity = 1`), /permission denied/);
    await rejects(t.sql(`delete from public.stock_movements where product_id = $1`, [pen]), 'stock_ledger_locked');
    await rejects(t.as(admin, `select public.record_stock($1, $2, 'in', 1)`, [service, main]), 'not_stock_item');
  });

  test('employees can see stock but not change it', async () => {
    assert.equal((await t.as(emp, `select count(*)::int n from public.products`))[0].n, 2);
    await rejects(t.as(emp, `select public.record_stock($1, $2, 'in', 1)`, [pen, main]), 'forbidden');
    await rejects(t.as(emp, `insert into public.products (org_id, name, created_by) values ($1, 'x', $2)`, [A.id, emp.id]), /row-level security/);
  });
});

describe('purchase orders', () => {
  let supplier, po;
  test('draft → ordered (numbered) → partly received → received', async () => {
    supplier = (await one(admin, `insert into public.suppliers (org_id, name, gstin, state_code, created_by) values ($1, 'Chennai Furnishers', '33AAACC1234D1Z5', '33', $2) returning id`, [A.id, admin.id])).id;
    const items = [{ product_id: pen, description: 'Office chair', quantity: 10, rate: 3000, tax_rate: 18 }];
    po = (await one(admin, `select public.save_purchase_order(null, $1, $2) as id`, [JSON.stringify({ org_id: A.id, supplier_id: supplier, warehouse_id: branch, order_date: '2026-11-12' }), JSON.stringify(items)])).id;
    const d = (await t.sql(`select total, subtotal from public.purchase_orders where id = $1`, [po]))[0];
    assert.deepEqual([Number(d.subtotal), Number(d.total)], [30000, 35400]);
    assert.equal((await one(admin, `select public.order_purchase_order($1) as n`, [po])).n, 'PO/2026-27/0001');
    await rejects(t.as(admin, `select public.save_purchase_order($1, $2, $3)`, [po, JSON.stringify({ org_id: A.id, supplier_id: supplier, warehouse_id: branch, order_date: '2026-11-12' }), JSON.stringify(items)]), 'document_locked');
    const item = (await t.sql(`select id from public.purchase_order_items where po_id = $1`, [po]))[0].id;
    await t.as(admin, `select public.receive_purchase_order($1, $2)`, [po, JSON.stringify([{ item_id: item, quantity: 4 }])]);
    assert.equal((await t.sql(`select status from public.purchase_orders where id = $1`, [po]))[0].status, 'partially_received');
    await rejects(t.as(admin, `select public.receive_purchase_order($1, $2)`, [po, JSON.stringify([{ item_id: item, quantity: 7 }])]), 'over_receipt');
    await t.as(admin, `select public.receive_purchase_order($1, $2)`, [po, JSON.stringify([{ item_id: item, quantity: 6 }])]);
    assert.equal((await t.sql(`select status from public.purchase_orders where id = $1`, [po]))[0].status, 'received');
    assert.equal(await qty(pen, branch), 18); // 8 transferred + 10 received
  });

  test('employees cannot raise or receive purchase orders', async () => {
    await rejects(t.as(emp, `select public.order_purchase_order($1)`, [po]), 'forbidden');
    await rejects(t.as(emp, `insert into public.suppliers (org_id, name, created_by) values ($1, 'x', $2)`, [A.id, emp.id]), /row-level security/);
  });
});

describe('billing → stock', () => {
  const header = (wh) => JSON.stringify({ org_id: A.id, place_of_supply: '33', issue_date: '2026-11-12', due_date: '2026-11-27', bill_to: { name: 'Kaveri Interiors' }, ...(wh ? { warehouse_id: wh } : {}) });
  test('issuing an invoice takes goods out of its godown; voiding brings them back; services are ignored', async () => {
    const before = await qty(pen, branch);
    const inv = (await one(admin, `select public.save_billing_document('invoice', null, $1, $2) as id`, [header(branch), JSON.stringify([
      { description: 'Office chair', quantity: 3, rate: 4500, discount_pct: 0, tax_rate: 18, product_id: pen },
      { description: 'Installation', quantity: 1, rate: 500, discount_pct: 0, tax_rate: 18, product_id: service },
    ])])).id;
    assert.equal(await qty(pen, branch), before); // drafts don't move stock
    await t.as(admin, `select public.issue_document('invoice', $1)`, [inv]);
    assert.equal(await qty(pen, branch), before - 3);
    await t.as(admin, `select public.void_invoice($1, 'Cancelled order')`, [inv]);
    assert.equal(await qty(pen, branch), before);
  });

  test('without a godown on the invoice, the default godown is used', async () => {
    const before = await qty(pen, main);
    const inv = (await one(admin, `select public.save_billing_document('invoice', null, $1, $2) as id`, [header(null), JSON.stringify([{ description: 'Office chair', quantity: 2, rate: 4500, discount_pct: 0, tax_rate: 18, product_id: pen }])])).id;
    await t.as(admin, `select public.issue_document('invoice', $1)`, [inv]);
    assert.equal(await qty(pen, main), before - 2);
  });
});

describe('isolation and dashboards', () => {
  test('another workspace sees nothing and cannot use our products or godowns', async () => {
    for (const table of ['products', 'warehouses', 'stock_levels', 'stock_movements', 'suppliers', 'purchase_orders']) {
      assert.equal((await t.as(other, `select count(*)::int n from public.${table} where org_id = $1`, [A.id]))[0].n, 0, table);
    }
    await rejects(t.as(other, `select public.record_stock($1, $2, 'in', 1)`, [pen, main]), 'forbidden');
    const bWh = (await one(other, `select id from public.warehouses`)).id;
    await rejects(t.as(admin, `select public.record_stock($1, $2, 'in', 1)`, [pen, bWh]), 'invalid_input');
    // An invoice line in org B pointing at org A's product is rejected by the foreign key.
    await rejects(t.as(other, `select public.save_billing_document('invoice', null, $1, $2)`, [
      JSON.stringify({ org_id: B.id, place_of_supply: '29', issue_date: '2026-11-12', due_date: '2026-11-27', bill_to: { name: 'x' } }),
      JSON.stringify([{ description: 'stolen', quantity: 1, rate: 1, discount_pct: 0, tax_rate: 18, product_id: pen }])]), /foreign key/);
  });

  test('overview shows value, low stock and godowns', async () => {
    const [{ r }] = await t.as(admin, `select public.erp_overview($1) as r`, [A.id]);
    assert.equal(r.products, 2);
    assert.ok(Number(r.stock_value) > 0);
    assert.equal(r.by_warehouse.length, 2);
    await t.sql(`update public.products set reorder_level = 100 where id = $1`, [pen]);
    const [{ r: r2 }] = await t.as(admin, `select public.erp_overview($1) as r`, [A.id]);
    assert.equal(r2.low_stock[0].name, 'Office chair');
  });

  test('ERP is gated by plan: the CRM app has no ERP', async () => {
    await t.sql(`update public.subscriptions set plan_code = 'crm_app' where org_id = $1`, [A.id]);
    await rejects(t.as(admin, `select public.record_stock($1, $2, 'in', 1)`, [pen, main]), 'forbidden');
    assert.equal((await t.as(admin, `select count(*)::int n from public.stock_movements`))[0].n, 0);
    await t.sql(`update public.subscriptions set plan_code = 'growth' where org_id = $1`, [A.id]);
  });
});
