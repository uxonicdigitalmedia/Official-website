// Core platform: tenancy, RLS, invitations, roles, plan limits, read-only mode, audit.
// Run: npm run test:db   (needs TEST_DATABASE_URL → a local Postgres superuser)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';
import { PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } from '../../packages/shared/src/permissions.ts';

let t;          // test db context
let alice, bob, carol, dave, eve; // users
let orgA, orgB; // { id, slug }

before(async () => {
  t = await createTestDb();
  alice = await t.user('alice@abc.test', 'Alice Admin');
  bob = await t.user('bob@xyz.test', 'Bob Owner');
  carol = await t.user('carol@abc.test', 'Carol Manager');
  dave = await t.user('dave@abc.test', 'Dave Employee');
  eve = await t.user('eve@outside.test', 'Eve Outsider');
  [{ create_organization: orgA }] = await t.as(alice, `select public.create_organization('ABC Digital', '9843021717', '33', null) `);
  [{ create_organization: orgB }] = await t.as(bob, `select public.create_organization('XYZ Interiors', null, '29', '29ABCDE1234F1Z5')`);
});
after(async () => { await t?.close(); });

const invite = async (who, org, email, role) =>
  (await t.as(who, `select public.create_invitation($1, $2, $3) as r`, [org.id, email, role]))[0].r;
const accept = async (who, token) => (await t.as(who, `select public.accept_invitation($1) as r`, [token]))[0].r;

describe('schema hygiene', () => {
  test('every public table has RLS enabled', async () => {
    const rows = await t.sql(`select tablename from pg_tables where schemaname = 'public' and not rowsecurity`);
    assert.deepEqual(rows, []);
  });

  test('anon can read only the public catalogue', async () => {
    const rows = await t.sql(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
        and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
          or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))
      order by 1`);
    assert.deepEqual(rows.map((r) => r.relname), ['business_types', 'modules', 'plans']);
    assert.equal((await t.as('anon', `select count(*)::int as n from public.plans`))[0].n, 7);
    await rejects(t.as('anon', `select * from public.organizations`), /permission denied/);
  });

  test('clients can never write platform tables', async () => {
    for (const table of ['plans', 'modules', 'subscriptions', 'subscription_payments', 'webhook_events',
                         'platform_admins', 'platform_settings', 'role_permissions', 'audit_logs', 'memberships',
                         'invitations', 'organizations']) {
      const [p] = await t.sql(`select has_table_privilege('authenticated', 'public.${table}', 'insert') as ins,
                                      has_table_privilege('authenticated', 'public.${table}', 'delete') as del`);
      assert.equal(p.ins, false, `${table} insert`);
      assert.equal(p.del, false, `${table} delete`);
    }
    await rejects(t.as(alice, `update public.subscriptions set status = 'active' where org_id = $1`, [orgA.id]), /permission denied/);
    await rejects(t.as(alice, `insert into public.platform_admins (user_id) values ($1)`, [alice.id]), /permission denied/);
    await rejects(t.as(alice, `update public.plans set price_monthly_paise = 1`), /permission denied/);
  });

  test('no function is executable by PUBLIC; anon can call only invitation_preview and the key-guarded owner panel', async () => {
    const open = await t.sql(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f'
        and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
      order by 1`);
    assert.deepEqual(open.map((r) => r.proname), []);
    const anon = await t.sql(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    // platform_* run platform_guard() first: without the website server's private key they raise "forbidden".
    assert.deepEqual(anon.map((r) => r.proname).filter((n) => !n.startsWith('platform_')), ['invitation_preview']);
    assert.deepEqual(anon.map((r) => r.proname).filter((n) => n.startsWith('platform_')),
      ['platform_business_types', 'platform_check', 'platform_delete_org', 'platform_org', 'platform_org_business', 'platform_orgs', 'platform_overview', 'platform_payments', 'platform_plans', 'platform_record_payment',
       'platform_reply_ticket', 'platform_save_business_type', 'platform_save_plan', 'platform_save_settings', 'platform_set_org_business', 'platform_set_org_status', 'platform_set_payment_status',
       'platform_set_ticket_status', 'platform_ticket', 'platform_tickets', 'platform_update_subscription']);
  });

  test('role permissions match packages/shared', async () => {
    const rows = await t.sql(`select role::text, permission from public.role_permissions where org_id is null order by 1, 2`);
    for (const role of ['admin', 'manager', 'employee']) {
      const db = rows.filter((r) => r.role === role).map((r) => r.permission).sort();
      assert.deepEqual(db, [...DEFAULT_ROLE_PERMISSIONS[role]].sort(), role);
    }
    const all = [...new Set(rows.map((r) => r.permission))].sort();
    assert.deepEqual(all, [...PERMISSIONS].sort());
  });
});

describe('Google sign-in', () => {
  test('profile takes the name and picture Google sends', async () => {
    const [u] = await t.sql(`insert into auth.users (email, raw_user_meta_data, email_confirmed_at) values ('g@gmail.test', $1, now()) returning id`,
      [{ name: 'Gowri Shankar', picture: 'https://lh3.googleusercontent.com/a/x', email_verified: true }]);
    const [p] = await t.sql(`select full_name, avatar_url from public.profiles where id = $1`, [u.id]);
    assert.deepEqual(p, { full_name: 'Gowri Shankar', avatar_url: 'https://lh3.googleusercontent.com/a/x' });
  });
});

describe('workspace creation', () => {
  test('creates org, admin membership, settings and a 14-day Growth trial', async () => {
    assert.match(orgA.slug, /^abc-digital/);
    const [m] = await t.sql(`select role, status from public.memberships where org_id = $1 and user_id = $2`, [orgA.id, alice.id]);
    assert.deepEqual(m, { role: 'admin', status: 'active' });
    const [s] = await t.sql(`select plan_code, status, round(extract(epoch from trial_ends_at - now()) / 86400) as days
                             from public.subscriptions where org_id = $1`, [orgA.id]);
    assert.deepEqual({ ...s, days: Number(s.days) }, { plan_code: 'growth', status: 'trialing', days: 14 });
    assert.equal((await t.sql(`select count(*)::int n from public.org_settings where org_id = $1`, [orgA.id]))[0].n, 1);
  });

  test('anonymous callers cannot create a workspace', async () => {
    await rejects(t.as('anon', `select public.create_organization('Nope')`), /permission denied/);
  });

  test('validates input in the database too', async () => {
    await rejects(t.as(eve, `select public.create_organization('X')`), /organizations_name_check/);
    await rejects(t.as(eve, `select public.create_organization('Eve Co', null, '33', '29ABCDE1234F1Z5')`), /gstin_matches_state/);
    await rejects(t.as(eve, `select public.create_organization('Eve Co', null, null, null, 'Mars/Base')`), 'invalid_timezone');
  });

  test('reserved and duplicate names get distinct slugs', async () => {
    const [{ create_organization: a }] = await t.as(eve, `select public.create_organization('Login')`);
    const [{ create_organization: b }] = await t.as(eve, `select public.create_organization('ABC Digital')`);
    assert.notEqual(a.slug, 'login');
    assert.notEqual(b.slug, orgA.slug);
  });

  test('org_access describes role, plan, modules and permissions', async () => {
    const [{ r }] = await t.as(alice, `select public.org_access($1) as r`, [orgA.id]);
    assert.equal(r.role, 'admin');
    assert.equal(r.writable, true);
    assert.equal(r.subscription.plan_code, 'growth');
    assert.deepEqual(r.modules, ['crm', 'billing', 'erp', 'hr']); // Growth trial includes every live module
    assert.ok(r.permissions.includes('team.manage'));
    assert.deepEqual(r.usage, { seats: 1 });
    await rejects(t.as(bob, `select public.org_access($1)`, [orgA.id]), 'forbidden');
  });
});

describe('tenant isolation', () => {
  test('every table with org_id hides other workspaces', async () => {
    const tables = (await t.sql(`
      select c.table_name from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'org_id' and tb.table_type = 'BASE TABLE'
      order by 1`)).map((r) => r.table_name);
    assert.ok(tables.length >= 9, `found ${tables.length} tenant tables`);
    for (const table of tables) {
      // There is data for org A in every table that the core creates rows for.
      const rows = await t.as(bob, `select count(*)::int as n from public.${table} where org_id = $1`, [orgA.id]).catch((e) => {
        if (/permission denied/.test(e.message)) return [{ n: 0 }];
        throw e;
      });
      assert.equal(rows[0].n, 0, `bob sees org A rows in ${table}`);
    }
    const orgs = await t.as(bob, `select id from public.organizations`);
    assert.deepEqual(orgs.map((o) => o.id), [orgB.id]);
  });

  test('cannot modify another workspace', async () => {
    const r = await t.as(bob, `update public.organizations set name = 'Hacked' where id = $1 returning id`, [orgA.id]);
    assert.equal(r.length, 0);
    const s = await t.as(bob, `update public.org_settings set upi_id = 'bob@okaxis' where org_id = $1 returning org_id`, [orgA.id]);
    assert.equal(s.length, 0);
    await rejects(invite(bob, orgA, 'spy@xyz.test', 'admin'), 'forbidden');
    await rejects(t.as(bob, `insert into public.support_tickets (org_id, created_by, subject, body) values ($1, $2, 'Hi', 'Hello')`,
      [orgA.id, bob.id]), /row-level security/);
  });

  test('profiles are visible only to people who share a workspace', async () => {
    const seen = await t.as(bob, `select id from public.profiles where id = $1`, [alice.id]);
    assert.equal(seen.length, 0);
    const self = await t.as(bob, `select full_name from public.profiles where id = $1`, [bob.id]);
    assert.equal(self[0].full_name, 'Bob Owner');
    const r = await t.as(bob, `update public.profiles set full_name = 'X' where id = $1 returning id`, [alice.id]);
    assert.equal(r.length, 0);
  });

  test('protected organization columns cannot be changed by admins', async () => {
    await rejects(t.as(alice, `update public.organizations set status = 'active' where id = $1`, [orgA.id]), /permission denied/);
    await rejects(t.as(alice, `update public.organizations set slug = 'x' where id = $1`, [orgA.id]), /permission denied/);
  });
});

describe('invitations and roles', () => {
  let carolToken;

  test('invitation preview is safe for anonymous users', async () => {
    const inv = await invite(alice, orgA, 'Carol@ABC.test', 'manager');
    carolToken = inv.token;
    assert.equal(inv.email, 'carol@abc.test');
    const [{ r }] = await t.as('anon', `select public.invitation_preview($1) as r`, [carolToken]);
    assert.deepEqual(r, { org_name: 'ABC Digital', role: 'manager', email_hint: 'c•••@abc.test', valid: true });
    const stored = await t.sql(`select token_hash from public.invitations where id = $1`, [inv.id]);
    assert.notEqual(stored[0].token_hash, carolToken); // only the hash is stored
  });

  test('only the invited email can accept', async () => {
    await rejects(accept(eve, carolToken), 'invitation_wrong_account');
    await rejects(accept(eve, 'not-a-token'), 'invitation_invalid');
    const r = await accept(carol, carolToken);
    assert.equal(r.org_id, orgA.id);
    await rejects(accept(carol, carolToken), 'invitation_used');
    const [{ r: access }] = await t.as(carol, `select public.org_access($1) as r`, [orgA.id]);
    assert.equal(access.role, 'manager');
  });

  test('the inviter is notified when someone joins', async () => {
    const rows = await t.as(alice, `select kind, data, link from public.notifications where kind = 'team.member_joined'`);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].data, { name: 'Carol Manager', org: 'ABC Digital', role: 'manager' });
    assert.equal(rows[0].link, `/${orgA.slug}/team`);
  });

  test('members now see each other', async () => {
    const seen = await t.as(carol, `select full_name from public.profiles where id = $1`, [alice.id]);
    assert.equal(seen[0].full_name, 'Alice Admin');
  });

  test('expired invitations are rejected', async () => {
    const inv = await invite(alice, orgA, 'dave@abc.test', 'employee');
    await t.sql(`update public.invitations set expires_at = now() - interval '1 minute' where id = $1`, [inv.id]);
    await rejects(accept(dave, inv.token), 'invitation_expired');
    const again = await invite(alice, orgA, 'dave@abc.test', 'employee'); // re-invite works
    await accept(dave, again.token);
  });

  test('cannot invite an existing member; revoked invites stop working', async () => {
    await rejects(invite(alice, orgA, 'dave@abc.test', 'employee'), 'already_member');
    const inv = await invite(alice, orgA, 'frank@abc.test', 'employee');
    await t.as(alice, `select public.revoke_invitation($1)`, [inv.id]);
    const frank = await t.user('frank@abc.test');
    await rejects(accept(frank, inv.token), 'invitation_invalid');
  });

  test('managers and employees cannot manage the team or settings', async () => {
    await rejects(invite(carol, orgA, 'x@abc.test', 'employee'), 'forbidden');
    const r1 = await t.as(carol, `update public.memberships set role = 'admin' where org_id = $1 and user_id = $2 returning 1`, [orgA.id, dave.id]);
    assert.equal(r1.length, 0);
    const r2 = await t.as(dave, `update public.org_settings set upi_id = 'dave@okaxis' where org_id = $1 returning 1`, [orgA.id]);
    assert.equal(r2.length, 0);
    const r3 = await t.as(carol, `select count(*)::int n from public.invitations where org_id = $1`, [orgA.id]);
    assert.equal(r3[0].n, 0);
    const [{ r }] = await t.as(dave, `select public.org_access($1) as r`, [orgA.id]);
    assert.deepEqual(r.permissions.sort(), [...DEFAULT_ROLE_PERMISSIONS.employee].sort());
  });

  test('admin changes roles; cannot change own role; last admin is protected', async () => {
    const r = await t.as(alice, `update public.memberships set role = 'admin' where org_id = $1 and user_id = $2 returning role`, [orgA.id, carol.id]);
    assert.equal(r[0].role, 'admin');
    const self = await t.as(alice, `update public.memberships set role = 'employee' where org_id = $1 and user_id = $2 returning 1`, [orgA.id, alice.id]);
    assert.equal(self.length, 0);
    await t.as(alice, `update public.memberships set role = 'manager' where org_id = $1 and user_id = $2`, [orgA.id, carol.id]);
    // Service-role path: the database itself refuses to remove the only admin.
    await rejects(t.sql(`update public.memberships set role = 'manager' where org_id = $1 and user_id = $2`, [orgA.id, alice.id]), 'last_admin');
    await rejects(t.as(alice, `select public.leave_organization($1)`, [orgA.id]), 'last_admin');
  });

  test('deactivated members lose access immediately', async () => {
    await t.as(alice, `update public.memberships set status = 'deactivated' where org_id = $1 and user_id = $2`, [orgA.id, dave.id]);
    const rows = await t.as(dave, `select id from public.organizations where id = $1`, [orgA.id]);
    assert.equal(rows.length, 0);
    await t.as(alice, `update public.memberships set status = 'active' where org_id = $1 and user_id = $2`, [orgA.id, dave.id]);
  });
});

describe('plan limits and read-only mode', () => {
  test('seat limit counts members and pending invitations', async () => {
    // Growth = 5 users. Org A has alice, carol, dave (+ frank's revoked invite does not count).
    await invite(alice, orgA, 'g1@abc.test', 'employee');
    await invite(alice, orgA, 'g2@abc.test', 'employee');
    await rejects(invite(alice, orgA, 'g3@abc.test', 'employee'), 'seat_limit_reached');
    // Re-inviting the same person replaces their pending invite instead of taking another seat.
    await invite(alice, orgA, 'g2@abc.test', 'manager');
  });

  test('a single-app plan allows two users', async () => {
    await t.sql(`update public.subscriptions set plan_code = 'crm_app' where org_id = $1`, [orgB.id]);
    await invite(bob, orgB, 'two@xyz.test', 'employee');
    await rejects(invite(bob, orgB, 'three@xyz.test', 'employee'), 'seat_limit_reached');
    await t.sql(`update public.subscriptions set plan_code = 'growth' where org_id = $1`, [orgB.id]);
  });

  test('expired workspace is read-only but still readable', async () => {
    await t.sql(`update public.subscriptions set status = 'expired' where org_id = $1`, [orgB.id]);
    const [{ r }] = await t.as(bob, `select public.org_access($1) as r`, [orgB.id]);
    assert.equal(r.writable, false);
    const upd = await t.as(bob, `update public.organizations set name = 'XYZ Interiors Pvt' where id = $1 returning 1`, [orgB.id]);
    assert.equal(upd.length, 0);
    await rejects(invite(bob, orgB, 'x@xyz.test', 'employee'), 'workspace_read_only');
    const read = await t.as(bob, `select name from public.organizations where id = $1`, [orgB.id]);
    assert.equal(read[0].name, 'XYZ Interiors');
    // Support stays reachable so they can ask for help renewing.
    await t.as(bob, `insert into public.support_tickets (org_id, created_by, subject, body) values ($1, $2, 'Renewal', 'Please help')`, [orgB.id, bob.id]);
  });

  test('trial past its end date is read-only; cancelled keeps access until period end', async () => {
    await t.sql(`update public.subscriptions set status = 'trialing', trial_ends_at = now() - interval '1 hour' where org_id = $1`, [orgB.id]);
    assert.equal((await t.as(bob, `select public.org_is_writable($1) as w`, [orgB.id]))[0].w, false);
    await t.sql(`update public.subscriptions set status = 'cancelled', current_period_end = now() + interval '3 days' where org_id = $1`, [orgB.id]);
    assert.equal((await t.as(bob, `select public.org_is_writable($1) as w`, [orgB.id]))[0].w, true);
    await t.sql(`update public.organizations set status = 'suspended' where id = $1`, [orgB.id]);
    assert.equal((await t.as(bob, `select public.org_is_writable($1) as w`, [orgB.id]))[0].w, false);
    await t.sql(`update public.organizations set status = 'active' where id = $1`, [orgB.id]);
    await t.sql(`update public.subscriptions set status = 'active' where org_id = $1`, [orgB.id]);
  });
});

describe('audit log', () => {
  test('changes are recorded; only admins can read them; secrets are stripped', async () => {
    await t.as(alice, `update public.org_settings set upi_id = 'abcdigital@okicici' where org_id = $1`, [orgA.id]);
    const logs = await t.as(alice, `select action, entity, actor_id, before, after from public.audit_logs
                                    where org_id = $1 and entity = 'org_settings' order by id desc limit 1`, [orgA.id]);
    assert.equal(logs[0].action, 'update');
    assert.equal(logs[0].actor_id, alice.id);
    assert.equal(logs[0].after.upi_id, 'abcdigital@okicici');
    const inv = await t.as(alice, `select after from public.audit_logs where org_id = $1 and entity = 'invitations' limit 1`, [orgA.id]);
    assert.equal('token_hash' in inv[0].after, false);
    const carolView = await t.as(carol, `select count(*)::int n from public.audit_logs where org_id = $1`, [orgA.id]);
    assert.equal(carolView[0].n, 0);
    await rejects(t.as(alice, `delete from public.audit_logs`), /permission denied/);
  });
});

describe('notifications', () => {
  test('users see only their own notifications', async () => {
    await t.sql(`insert into public.notifications (org_id, user_id, kind, title) values ($1, $2, 'team.joined', 'Carol joined'),
                 ($1, $3, 'team.joined', 'For Dave')`, [orgA.id, alice.id, dave.id]);
    const mine = await t.as(alice, `select title from public.notifications where kind = 'team.joined'`);
    assert.deepEqual(mine.map((n) => n.title), ['Carol joined']);
    const r = await t.as(alice, `update public.notifications set read_at = now() where title = 'For Dave' returning 1`);
    assert.equal(r.length, 0);
    await rejects(t.as(alice, `update public.notifications set title = 'x'`), /permission denied/);
  });
});

describe('storage', () => {
  test('logo uploads are limited to admins of that workspace', async () => {
    await t.as(alice, `insert into storage.objects (bucket_id, name) values ('org-assets', $1)`, [`${orgA.id}/logo.png`]);
    await rejects(t.as(bob, `insert into storage.objects (bucket_id, name) values ('org-assets', $1)`, [`${orgA.id}/evil.png`]), /row-level security/);
    await rejects(t.as(carol, `insert into storage.objects (bucket_id, name) values ('org-assets', $1)`, [`${orgA.id}/m.png`]), /row-level security/);
    await rejects(t.as(alice, `insert into storage.objects (bucket_id, name) values ('org-assets', 'logo.png')`), /row-level security/);
    assert.equal((await t.as(carol, `select count(*)::int n from storage.objects`))[0].n, 1);
    assert.equal((await t.as(bob, `select count(*)::int n from storage.objects`))[0].n, 0);
  });
});

describe('deleting a workspace', () => {
  test('cascades cleanly (no last-admin error during cascade)', async () => {
    const [{ create_organization: tmp }] = await t.as(eve, `select public.create_organization('Temp Co')`);
    await t.sql(`delete from public.organizations where id = $1`, [tmp.id]);
    assert.equal((await t.sql(`select count(*)::int n from public.memberships where org_id = $1`, [tmp.id]))[0].n, 0);
  });
});
