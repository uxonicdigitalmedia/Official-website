// Sizes & colours (variants) and MRP.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, emp, A, main, shirt;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const qty = async (product) => Number((await t.sql(`select coalesce(sum(quantity), 0) q from public.stock_levels where product_id = $1`, [product]))[0].q);

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@tex.test', 'Asha');
  emp = await t.user('emp@tex.test', 'Esha');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Asha Textiles', null, '33')`));
  const { r } = await one(admin, `select public.create_invitation($1, $2, 'employee') as r`, [A.id, emp.email]);
  await t.as(emp, `select public.accept_invitation($1)`, [r.token]);
  main = (await one(admin, `select id from public.warehouses where org_id = $1 and is_default`, [A.id])).id;
  shirt = (await one(admin, `insert into public.products (org_id, name, sku, unit, hsn_sac, tax_rate, sale_price, purchase_price, mrp, created_by)
                             values ($1, 'Cotton shirt', 'SHT', 'pcs', '6205', 5, 499, 250, 799, $2) returning id`, [A.id, admin.id])).id;
});
after(async () => { await t?.close(); });

test('variants get their own name, SKU, barcode, price, MRP and opening stock; the parent is not stocked', async () => {
  const r = (await one(admin, `select public.add_product_variants($1, $2::jsonb) as r`, [shirt, JSON.stringify([
    { attrs: { size: 'M', colour: 'Blue' }, opening_qty: 10 },
    { attrs: { size: 'L', colour: 'Blue' }, sale_price: 549, mrp: 849, opening_qty: 4 },
    { attrs: { size: 'XL' } },
  ])])).r;
  assert.equal(r.ids.length, 3);
  const rows = await t.as(admin, `select name, sku, barcode, sale_price::float p, mrp::float m, track_stock, variant_attrs from public.products where parent_id = $1 order by sale_price, name`, [shirt]);
  assert.deepEqual(rows.map((x) => x.name), ['Cotton shirt — M / Blue', 'Cotton shirt — XL', 'Cotton shirt — L / Blue']);
  assert.deepEqual(rows.map((x) => x.sku), ['SHT-M-BLUE', 'SHT-XL', 'SHT-L-BLUE']);
  assert.ok(rows.every((x) => /^2\d{12}$/.test(x.barcode) && x.track_stock));
  assert.deepEqual(rows.map((x) => [x.p, x.m]), [[499, 799], [499, 799], [549, 849]]);
  assert.equal(await qty(r.ids[0]), 10);
  assert.equal(await qty(r.ids[1]), 4);
  const p = await one(admin, `select has_variants, track_stock, barcode from public.products where id = $1`, [shirt]);
  assert.deepEqual(p, { has_variants: true, track_stock: false, barcode: null });
});

test('the same size/colour twice is refused; more sizes can be added later', async () => {
  await rejects(t.as(admin, `select public.add_product_variants($1, '[{"attrs":{"size":"M","colour":"Blue"}}]'::jsonb)`, [shirt]), 'duplicate_variant');
  await t.as(admin, `select public.add_product_variants($1, '[{"attrs":{"size":"S","colour":"Blue"}}]'::jsonb)`, [shirt]);
  assert.equal((await one(admin, `select count(*)::int n from public.products where parent_id = $1`, [shirt])).n, 4);
});

test('renaming or archiving the parent updates every variant', async () => {
  await t.as(admin, `update public.products set name = 'Linen shirt', tax_rate = 12 where id = $1`, [shirt]);
  const rows = await t.as(admin, `select name, tax_rate::float g from public.products where parent_id = $1 order by name`, [shirt]);
  assert.ok(rows.every((x) => x.name.startsWith('Linen shirt — ') && x.g === 12));
  await t.as(admin, `update public.products set is_active = false where id = $1`, [shirt]);
  assert.equal((await one(admin, `select count(*)::int n from public.products where parent_id = $1 and is_active`, [shirt])).n, 0);
  await t.as(admin, `update public.products set is_active = true where id = $1`, [shirt]);
});

test('a product with stock history cannot become a parent; employees cannot add variants', async () => {
  const pant = (await one(admin, `insert into public.products (org_id, name, unit, sale_price, created_by) values ($1, 'Jeans', 'pcs', 999, $2) returning id`, [A.id, admin.id])).id;
  await t.as(admin, `select public.record_stock($1, $2, 'opening', 5)`, [pant, main]);
  await rejects(t.as(admin, `select public.add_product_variants($1, '[{"attrs":{"size":"32"}}]'::jsonb)`, [pant]), 'has_stock');
  await rejects(t.as(emp, `select public.add_product_variants($1, '[{"attrs":{"size":"XXL"}}]'::jsonb)`, [shirt]), 'forbidden');
  await rejects(t.as(admin, `select public.add_product_variants($1, '[{"attrs":{"weight":"1kg"}}]'::jsonb)`, [shirt]), 'invalid_input');
});

test('a variant sells like any product: an issued invoice takes its stock', async () => {
  const v = (await one(admin, `select id from public.products where parent_id = $1 and variant_attrs = '{"size":"M","colour":"Blue"}'`, [shirt])).id;
  assert.equal(await qty(v), 10);
  await t.as(admin, `select public.record_stock($1, $2, 'out', 2, 'Sold at counter')`, [v, main]);
  assert.equal(await qty(v), 8);
});
