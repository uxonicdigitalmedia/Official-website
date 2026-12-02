// Blocking and deleting customers (owner's panel) and "Delete my account" (app).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createTestDb, rejects } from './helpers.mjs';

let t;
const KEY = 'd'.repeat(64);
const ABC_ADMIN = { id: 'a0000000-0000-4000-8000-000000000001', email: 'admin@abcdigital.test' };
const ABC_EMP = { id: 'a0000000-0000-4000-8000-000000000003', email: 'employee@abcdigital.test' };
const XYZ_ADMIN = { id: 'b0000000-0000-4000-8000-000000000001', email: 'admin@xyzinteriors.test' };
const XYZ_MGR = { id: 'b0000000-0000-4000-8000-000000000002', email: 'manager@xyzinteriors.test' };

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
const orgId = async (slug) => (await t.sql(`select id from public.organizations where slug = $1`, [slug]))[0]?.id;
// Every row anywhere in public that still belongs to a workspace
const leftovers = async (org) => {
  const tables = await t.sql(`select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'org_id' and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')`);
  const out = {};
  for (const { table_name: tn } of tables) {
    const [{ n }] = await t.sql(`select count(*)::int n from public."${tn}" where org_id = $1`, [org]);
    if (n) out[tn] = n;
  }
  return out;
};

before(async () => {
  t = await createTestDb();
  await t.sql(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'));
  await t.sql(`update public.platform_settings set value = to_jsonb(encode(extensions.digest($1, 'sha256'), 'hex')) where key = 'platform_key_sha256'`, [KEY]);
});
after(async () => { await t?.close(); });

describe('blocking a customer', () => {
  test('a blocked workspace is closed to its team (not even read), and opens again when unblocked', async () => {
    const abc = await orgId('abc-digital');
    const before = (await one(ABC_EMP, `select count(*)::int n from public.leads`)).n;
    assert.ok(before > 0);
    await asServer(`select public.platform_set_org_status($1, 'blocked')`, [abc]);
    assert.equal((await one(ABC_EMP, `select count(*)::int n from public.leads`)).n, 0);
    assert.equal((await t.as(ABC_ADMIN, `select id from public.organizations where id = $1`, [abc])).length, 0);
    assert.equal((await one(ABC_ADMIN, `select public.workspace_blocked('abc-digital') as b`)).b, true);
    assert.equal((await one(XYZ_ADMIN, `select public.workspace_blocked('abc-digital') as b`)).b, false); // not theirs
    await rejects(t.as(ABC_ADMIN, `update public.organizations set name = 'X' where id = $1 returning id`, [abc]).then((r) => { if (!r.length) throw new Error('forbidden'); }), 'forbidden');
    const st = (await asServer(`select public.platform_org($1) as r`, [abc]))[0].r;
    assert.equal(JSON.stringify(st).includes('"blocked"'), true);
    await asServer(`select public.platform_set_org_status($1, 'active')`, [abc]);
    assert.equal((await one(ABC_EMP, `select count(*)::int n from public.leads`)).n, before);
  });

  test('only the owner can block', async () => {
    const abc = await orgId('abc-digital');
    await rejects(t.as(ABC_ADMIN, `select public.platform_set_org_status($1, 'active')`, [abc]), 'forbidden');
    await rejects(asServer(`select public.platform_set_org_status($1, 'blocked')`, [abc], 'x'.repeat(64)), 'forbidden');
  });
});

describe('deleting a customer', () => {
  test('needs the exact workspace name, then removes every row of it', async () => {
    const abc = await orgId('abc-digital');
    assert.ok(Object.keys(await leftovers(abc)).length > 5, 'seed has data in many tables');
    await rejects(asServer(`select public.platform_delete_org($1, 'wrong name', false)`, [abc]), 'invalid_input');
    await rejects(t.as(ABC_ADMIN, `select public.platform_delete_org($1, 'ABC Digital', false)`, [abc]), 'forbidden');
    const name = (await t.sql(`select name from public.organizations where id = $1`, [abc]))[0].name;
    const r = (await asServer(`select public.platform_delete_org($1, $2, true) as r`, [abc, name]))[0].r;
    assert.equal(r.deleted, name);
    assert.equal(r.logins_deleted, 3); // admin, manager, employee had no other workspace
    assert.deepEqual(await leftovers(abc), {});
    assert.equal((await t.sql(`select count(*)::int n from public.audit_logs where org_id = $1`, [abc]))[0].n, 0);
    assert.equal((await t.sql(`select count(*)::int n from auth.users where id = $1`, [ABC_ADMIN.id]))[0].n, 0);
    // The other customer is untouched
    assert.ok(Object.keys(await leftovers(await orgId('xyz-interiors'))).length > 3);
  });
});

describe('delete my account', () => {
  test('the only admin of a team must hand over first; then they just leave', async () => {
    const xyz = await orgId('xyz-interiors');
    const plan = (await one(XYZ_ADMIN, `select public.my_account_deletion_preview() as p`)).p;
    assert.deepEqual(plan.map((x) => x.action), ['blocked']);
    await rejects(t.as(XYZ_ADMIN, `select public.delete_my_account('DELETE')`), 'transfer_admin_first');
    await t.sql(`update public.memberships set role = 'admin' where org_id = $1 and user_id = $2`, [xyz, XYZ_MGR.id]);
    assert.deepEqual((await one(XYZ_ADMIN, `select public.my_account_deletion_preview() as p`)).p.map((x) => x.action), ['leave']);
    await rejects(t.as(XYZ_ADMIN, `select public.delete_my_account('yes')`), 'invalid_input');
    const r = (await one(XYZ_ADMIN, `select public.delete_my_account('delete') as r`)).r;
    assert.deepEqual(r.deleted_workspaces, []);
    assert.equal((await t.sql(`select count(*)::int n from auth.users where id = $1`, [XYZ_ADMIN.id]))[0].n, 0);
    assert.ok(Object.keys(await leftovers(xyz)).length > 3, 'the team keeps its workspace');
    assert.ok((await one(XYZ_MGR, `select count(*)::int n from public.organizations`)).n === 1);
  });

  test('a one-person workspace is deleted with the account', async () => {
    const solo = await t.user('solo@shop.test', 'Solo');
    const org = (await one(solo, `select public.create_organization('Solo Shop', null, '33', null, 'Asia/Kolkata', null) as r`)).r.id;
    assert.deepEqual((await one(solo, `select public.my_account_deletion_preview() as p`)).p.map((x) => x.action), ['delete']);
    const r = (await one(solo, `select public.delete_my_account('DELETE') as r`)).r;
    assert.deepEqual(r.deleted_workspaces, ['Solo Shop']);
    assert.deepEqual(await leftovers(org), {});
    assert.equal((await t.sql(`select count(*)::int n from auth.users where id = $1`, [solo.id]))[0].n, 0);
  });
});
