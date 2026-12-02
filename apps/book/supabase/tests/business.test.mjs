// Business types (clothing, pharmacy …) and the product features they switch on.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, ravi, kumar, org;
const KEY = 'b'.repeat(64);
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const asServer = async (sql, params, key = KEY) => {
  await t.db.query('begin');
  try {
    await t.db.query('set local role anon');
    await t.db.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.headers', $1, true)`, [JSON.stringify({ 'x-platform-key': key })]);
    const r = await t.db.query(sql, params);
    await t.db.query('commit');
    return r.rows;
  } catch (e) { await t.db.query('rollback'); throw e; }
};

before(async () => {
  t = await createTestDb();
  ravi = await t.user('ravi@textiles.test', 'Ravi');
  kumar = await t.user('kumar@textiles.test', 'Kumar');
  org = (await one(ravi, `select public.create_organization('Ravi Textiles', null, '33', null, 'Asia/Kolkata', null) as r`)).r.id;
  await t.sql(`insert into public.memberships (org_id, user_id, role) values ($1, $2, 'employee')`, [org, kumar.id]);
  await t.sql(`update public.platform_settings set value = to_jsonb(encode(extensions.digest($1, 'sha256'), 'hex')) where key = 'platform_key_sha256'`, [KEY]);
});
after(async () => { await t?.close(); });

test('everyone (even before sign-in) can see the business types', async () => {
  const rows = await t.as('anon', `select code from public.business_types where is_active order by sort_order`);
  assert.deepEqual(rows.map((r) => r.code), ['clothing', 'supermarket', 'pharmacy', 'electronics', 'hardware', 'services', 'general']);
});

test('a new workspace has no type yet and general features', async () => {
  const b = (await one(ravi, `select public.org_business($1) as b`, [org])).b;
  assert.equal(b.business_type, null);
  assert.equal(b.features.auto_barcode, true);
});

test('choosing clothing switches on variants; pharmacy switches on batch & expiry', async () => {
  let b = (await one(ravi, `select public.set_business_type($1, 'clothing') as b`, [org])).b;
  assert.equal(b.business_type_name, 'Clothing & Footwear');
  assert.equal(b.features.variants, true);
  assert.equal(b.features.batch_expiry ?? false, false);
  b = (await one(ravi, `select public.set_business_type($1, 'pharmacy') as b`, [org])).b;
  assert.equal(b.features.batch_expiry, true);
  assert.equal(b.features.variants ?? false, false);
  // Team members see it but can't change it
  assert.equal((await one(kumar, `select public.org_business($1) as b`, [org])).b.business_type, 'pharmacy');
  await rejects(t.as(kumar, `select public.set_business_type($1, 'clothing')`, [org]), 'forbidden');
  await rejects(t.as(ravi, `select public.set_business_type($1, 'nope')`, [org]), 'invalid_input');
});

test('owners fine-tune features; unknown keys are dropped; choosing a type again resets them', async () => {
  const b = (await one(ravi, `select public.save_product_features($1, '{"variants":true,"mrp":false,"hack":true}'::jsonb) as b`, [org])).b;
  assert.equal(b.customised, true);
  assert.deepEqual(b.features, { variants: true, mrp: false });
  const r = (await one(ravi, `select public.set_business_type($1, 'pharmacy') as b`, [org])).b;
  assert.equal(r.customised, false);
});

test("UXONIC's panel: edit a type, and set any workspace's type and features", async () => {
  await rejects(asServer(`select public.platform_business_types()`, [], 'x'.repeat(64)), 'forbidden');
  const list = (await asServer(`select public.platform_business_types() as r`))[0].r;
  assert.equal(list.find((x) => x.code === 'pharmacy').workspaces, 1);
  assert.equal(list.at(-1).name, 'Not chosen yet');
  await asServer(`select public.platform_save_business_type('bakery', '{"name":"Bakery & Sweets","icon":"cake","features":{"batch_expiry":true,"loose_weight":true}}'::jsonb)`);
  assert.equal((await one('anon', `select name from public.business_types where code = 'bakery'`)).name, 'Bakery & Sweets');
  const s = (await asServer(`select public.platform_set_org_business($1, 'bakery', null) as r`, [org]))[0].r;
  assert.deepEqual(s.features, { batch_expiry: true, loose_weight: true });
  const c = (await asServer(`select public.platform_set_org_business($1, 'bakery', '{"labels":true}'::jsonb) as r`, [org]))[0].r;
  assert.deepEqual(c.features, { labels: true });
  assert.equal((await one(ravi, `select public.org_business($1) as b`, [org])).b.features.labels, true);
  await rejects(t.as(ravi, `select public.platform_set_org_business($1, 'clothing', null)`, [org]), 'forbidden');
});

test('generated barcodes are valid EAN-13 in the in-store range, unique per workspace', async () => {
  assert.equal((await one('service', `select public.ean13('400638133393') as c`)).c, '4006381333931'); // a real EAN
  const a = (await one(ravi, `select public.next_barcode($1) as c`, [org])).c;
  const b = (await one(ravi, `select public.next_barcode($1) as c`, [org])).c;
  assert.match(a, /^2\d{12}$/);
  assert.notEqual(a, b);
  await rejects(t.as(kumar, `select public.next_barcode($1)`, [org]), 'forbidden');
});
