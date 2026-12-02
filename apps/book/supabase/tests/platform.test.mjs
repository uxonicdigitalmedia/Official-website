// Plans (UXONIC Books vs single apps), sign-up on a plan, Billing-only customers, HR staff limit,
// manual payments, and the owner's panel (platform_* functions).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, owner, ravi, meena, kumar;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const create = async (who, name, plan = null) =>
  (await one(who, `select public.create_organization($1, null, '33', null, 'Asia/Kolkata', $2) as r`, [name, plan])).r;
const access = async (who, org) => (await one(who, `select public.org_access($1) as r`, [org])).r;
// The website server: publishable key (role anon) + the private x-platform-key header.
const KEY = 'k'.repeat(64);
const asServer = async (key, sql, params) => {
  await t.db.query('begin');
  try {
    await t.db.query('set local role anon');
    await t.db.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.headers', $1, true)`,
      [JSON.stringify(key ? { 'x-platform-key': key } : {})]);
    const r = await t.db.query(sql, params);
    await t.db.query('commit');
    return r.rows;
  } catch (e) { await t.db.query('rollback'); throw e; }
};
const call = async (fn, ...args) =>
  (await asServer(KEY, `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(', ')}) as r`, args))[0].r;

before(async () => {
  t = await createTestDb();
  ravi = await t.user('ravi@shop.test', 'Ravi');
  meena = await t.user('meena@bills.test', 'Meena');
  kumar = await t.user('kumar@staff.test', 'Kumar');
  owner = await t.user('uxonicdigitalmedia@gmail.com', 'UXONIC Owner'); // a normal Books user, not a panel login
  await t.sql(`update public.platform_settings set value = to_jsonb(encode(extensions.digest($1, 'sha256'), 'hex')) where key = 'platform_key_sha256'`, [KEY]);
});
after(async () => { await t?.close(); });

describe('plans', () => {
  test('Books plans carry every app; single-app plans carry one', async () => {
    const rows = await t.as('anon', `select code, kind, modules, price_monthly_paise as m, max_users as u from public.plans order by sort_order`);
    assert.deepEqual(rows.map((r) => [r.code, r.kind, r.modules.join('+'), r.m, r.u]), [
      ['starter', 'suite', 'crm+billing+erp+hr', 59900, 2],
      ['growth', 'suite', 'crm+billing+erp+hr', 99900, 5],
      ['business', 'suite', 'crm+billing+erp+hr', 199900, 15],
      ['crm_app', 'app', 'crm', 29900, 2],
      ['billing_app', 'app', 'billing', 29900, 2],
      ['erp_app', 'app', 'erp', 39900, 2],
      ['hr_app', 'app', 'hr', 29900, 2],
    ]);
  });

  test('sign-up starts the trial on the chosen plan; unknown plans fall back to the default', async () => {
    const crm = await create(ravi, 'Ravi Traders', 'crm_app');
    assert.equal(crm.plan, 'crm_app');
    const a = await access(ravi, crm.id);
    assert.deepEqual(a.modules, ['crm']);
    assert.equal(a.subscription.plan_kind, 'app');
    assert.equal(a.subscription.status, 'trialing');
    assert.equal((await create(ravi, 'Ravi Two', 'nope')).plan, 'growth');
    assert.deepEqual((await access(ravi, (await create(ravi, 'Ravi Books')).id)).modules, ['crm', 'billing', 'erp', 'hr']);
  });
});

describe('a single app only reaches its own data', () => {
  let bill;
  before(async () => { bill = (await create(meena, 'Meena Bills', 'billing_app')).id; });

  test('Billing on its own still manages customers (contacts and companies)', async () => {
    const co = await one(meena, `insert into public.companies (org_id, name, created_by) values ($1, 'Sri Ram Stores', $2) returning id`, [bill, meena.id]);
    const c = await one(meena, `insert into public.contacts (org_id, company_id, name, created_by) values ($1, $2, 'Ramesh', $3) returning id`, [bill, co.id, meena.id]);
    assert.equal((await t.as(meena, `select id from public.contacts where org_id = $1`, [bill])).length, 1);
    await t.as(meena, `update public.contacts set phone = '9876543210' where id = $1`, [c.id]);
    assert.equal((await one(meena, `select public.crm_soft_delete('contacts', $1) as n`, [[c.id]])).n, 1);
  });

  test('but not CRM leads, ERP or HR', async () => {
    await rejects(t.as(meena, `insert into public.leads (org_id, name, created_by) values ($1, 'Lead', $2)`, [bill, meena.id]), /row-level security/);
    assert.equal((await t.as(meena, `select 1 from public.pipelines where org_id = $1`, [bill])).length, 0);
    await rejects(t.as(meena, `select public.hr_overview($1)`, [bill]), /forbidden/);
  });
});

describe('UXONIC HR staff limit', () => {
  let hr;
  const add = (name) => t.as(kumar, `insert into public.employees (org_id, full_name, created_by) values ($1, $2, $3) returning id`, [hr, name, kumar.id]);
  before(async () => { hr = (await create(kumar, 'Kumar Textiles', 'hr_app')).id; });

  test('10 active staff on the HR app; leavers free a place; restoring needs one', async () => {
    const ids = [];
    for (let i = 1; i <= 10; i++) ids.push((await add(`Staff ${i}`))[0].id);
    await rejects(add('Staff 11'), 'employee_limit_reached');
    await t.as(kumar, `update public.employees set exit_date = current_date where id = $1`, [ids[0]]);
    const [{ id }] = await add('Staff 11');
    await rejects(t.as(kumar, `update public.employees set exit_date = null, is_active = true where id = $1`, [ids[0]]), 'employee_limit_reached');
    assert.equal((await access(kumar, hr)).limits.max_employees, 10);
    assert.ok(id);
  });
});

describe("owner's panel", () => {
  let org;
  before(async () => { org = (await create(ravi, 'Panel Test Co', 'starter')).id; });

  test('only the website server (private key) gets in', async () => {
    await rejects(t.as(ravi, `select public.platform_overview()`), 'forbidden');
    await rejects(t.as(ravi, `select public.platform_save_plan('starter', '{}')`), 'forbidden');
    await rejects(t.as(ravi, `select public.platform_record_payment($1, 100, 'starter', 'monthly', 'upi')`, [org]), 'forbidden');
    await rejects(t.as('anon', `select public.platform_overview()`), 'forbidden');
    // A Google sign-in to Books never opens the panel — not even the owner's email.
    await rejects(t.as(owner, `select public.platform_overview()`), 'forbidden');
    assert.equal((await one('service', `select count(*)::int n from public.platform_admins`)).n, 0);
    await rejects(asServer('x'.repeat(64), `select public.platform_overview()`), 'forbidden');
    await rejects(asServer(null, `select public.platform_overview()`), 'forbidden');
    await rejects(asServer(KEY, `select public.platform_guard()`), /permission denied/);
  });

  test('a UPI payment starts a paid month; paying early adds to the end', async () => {
    const r = await call('platform_record_payment', org, 59900, 'starter', 'monthly', 'upi', 'UPI-123', 'Paid on GPay', null, true);
    const s = await one('service', `select status, plan_code, current_period_end - now() as left from public.subscriptions where org_id = $1`, [org]);
    assert.equal(s.status, 'active');
    assert.ok(s.left.days >= 27 || s.left.months === 1);
    await call('platform_record_payment', org, 59900, 'starter', 'monthly', 'upi', null, null, null, true);
    const end = (await one('service', `select current_period_end > now() + interval '55 days' as ok from public.subscriptions where org_id = $1`, [org])).ok;
    assert.equal(end, true);
    assert.ok(r.payment_id);
    // The customer sees it in their payment history.
    const hist = await t.as(ravi, `select method, reference, amount_paise from public.subscription_payments where org_id = $1 order by created_at`, [org]);
    assert.deepEqual(hist[0], { method: 'upi', reference: 'UPI-123', amount_paise: 59900 });
  });

  test('overview counts customers, MRR and revenue', async () => {
    const o = await call('platform_overview');
    assert.equal(o.paying, 1);
    assert.equal(Number(o.mrr_paise), 59900);
    assert.equal(Number(o.revenue.this_month), 119800);
    assert.equal(Number(o.revenue.total), 119800);
    assert.equal(o.months.length, 12);
    assert.equal(o.months[11].revenue, 119800);
    assert.ok(o.workspaces >= 6);
    assert.equal(o.states.active, 1);
    assert.equal(o.plans.find((p) => p.code === 'starter').paying, 1);
  });

  test('customer list: search and filter by state', async () => {
    const all = await call('platform_orgs', 'panel', null, null, 25, 0);
    assert.equal(all.total, 1);
    assert.equal(all.rows[0].owner_email, 'ravi@shop.test');
    assert.equal(Number(all.rows[0].paid_paise), 119800);
    assert.equal((await call('platform_orgs', null, 'trial', 'hr_app', 25, 0)).total, 1);
    const detail = await call('platform_org', org);
    assert.equal(detail.org.state, 'active');
    assert.equal(detail.members.length, 1);
    assert.equal(detail.payments.length, 2);
    assert.deepEqual(Object.keys(detail.usage).sort(), ['contacts', 'employees', 'invoices', 'leads', 'products']);
  });

  test('a manual plan that ran out is read-only until paid again', async () => {
    await t.sql(`update public.subscriptions set current_period_end = now() - interval '1 day' where org_id = $1`, [org]);
    assert.equal((await access(ravi, org)).writable, false);
    assert.equal((await call('platform_orgs', 'panel', 'lapsed', null, 25, 0)).total, 1);
    assert.equal(Number((await call('platform_overview')).mrr_paise), 0);
    await call('platform_record_payment', org, 599000, 'starter', 'yearly', 'bank', 'NEFT-9', null, null, true);
    assert.equal((await access(ravi, org)).writable, true);
    assert.equal(Number((await call('platform_overview')).mrr_paise), 49917); // 5,990 ÷ 12
  });

  test('change plan, extend a trial, suspend', async () => {
    const trial = (await create(meena, 'Trial Co')).id;
    await call('platform_update_subscription', trial, 'business', 'trialing', 'monthly', new Date(Date.now() + 30 * 864e5).toISOString(), null);
    const a = await access(meena, trial);
    assert.equal(a.subscription.plan_code, 'business');
    assert.equal(a.limits.max_users, 15);
    await rejects(call('platform_update_subscription', trial, 'business', 'trialing', 'monthly', null, null), 'invalid_input');
    await call('platform_set_org_status', trial, 'suspended');
    assert.equal((await access(meena, trial)).writable, false);
    await call('platform_set_org_status', trial, 'active');
  });

  test('plans and trial settings are edited from the panel', async () => {
    const p = (await call('platform_plans')).plans.find((x) => x.code === 'crm_app');
    await call('platform_save_plan', 'crm_app', { ...p, price_monthly_paise: 34900, price_yearly_paise: 349000 });
    assert.equal((await one('anon', `select price_monthly_paise as m from public.plans where code = 'crm_app'`)).m, 34900);
    await rejects(call('platform_save_plan', 'crm_app', { ...p, modules: ['crm', 'payroll'] }), 'invalid_input');
    await rejects(call('platform_save_plan', 'crm_app', { ...p, max_users: 'many' }), 'invalid_input');
    await rejects(call('platform_save_plan', 'growth', { ...p, is_active: false }), 'invalid_input'); // the trial plan
    await call('platform_save_plan', 'books_pro', { ...p, name: 'Books Pro', kind: 'suite', modules: ['hr', 'crm', 'erp', 'billing'], is_active: false });
    const pro = await one('service', `select modules, is_active from public.plans where code = 'books_pro'`);
    assert.deepEqual(pro, { modules: ['crm', 'billing', 'erp', 'hr'], is_active: false });
    assert.equal((await one('anon', `select count(*)::int as n from public.plans where code = 'books_pro'`)).n, 0); // hidden while inactive

    await call('platform_save_settings', 30, 'starter');
    const fresh = (await create(kumar, 'Fresh Co')).id;
    const s = await one('service', `select plan_code, round(extract(epoch from trial_ends_at - now()) / 86400) as d from public.subscriptions where org_id = $1`, [fresh]);
    assert.deepEqual({ ...s, d: Number(s.d) }, { plan_code: 'starter', d: 30 });
    await rejects(call('platform_save_settings', 0, 'starter'), 'invalid_input');
  });

  test('payments list and refunds', async () => {
    const list = await call('platform_payments', 'NEFT', 50, 0);
    assert.equal(list.total, 1);
    await call('platform_set_payment_status', list.rows[0].id, 'refunded');
    assert.equal(Number((await call('platform_overview')).revenue.total), 119800);
  });
});

describe('support conversations', () => {
  let org, ticket;
  before(async () => {
    org = (await create(meena, 'Support Test Co')).id;
    ticket = (await one(meena, `insert into public.support_tickets (org_id, created_by, subject, body) values ($1, $2, 'GST rate', 'How do I change the GST rate?') returning id`, [org, meena.id])).id;
  });

  test('UXONIC sees the ticket and replies; the customer is notified', async () => {
    const inbox = await call('platform_tickets', 'open', null, 25, 0);
    assert.ok(inbox.rows.some((r) => r.id === ticket && r.org_name === 'Support Test Co' && r.creator_email === 'meena@bills.test'));
    const r = await call('platform_reply_ticket', ticket, 'Open Billing defaults → Default GST.', false);
    assert.equal(r.email, 'meena@bills.test');
    const [tk] = await t.as(meena, `select status, last_from from public.support_tickets where id = $1`, [ticket]);
    assert.deepEqual(tk, { status: 'pending', last_from: 'uxonic' });
    const msgs = await t.as(meena, `select author_kind, body from public.support_messages where ticket_id = $1`, [ticket]);
    assert.deepEqual(msgs.map((m) => m.author_kind), ['uxonic']);
    const [n] = await t.as(meena, `select kind, link from public.notifications where kind = 'support.reply'`);
    assert.match(n.link, /\/help\?ticket=/);
  });

  test('the customer answers back, which reopens it; others cannot see or write', async () => {
    await t.as(meena, `select public.support_reply($1, 'Thanks, done.')`, [ticket]);
    const detail = await call('platform_ticket', ticket);
    assert.equal(detail.ticket.status, 'open');
    assert.deepEqual(detail.messages.map((m) => m.author_kind), ['uxonic', 'customer']);
    await rejects(t.as(ravi, `select public.support_reply($1, 'hi')`, [ticket]), 'forbidden');
    assert.equal((await t.as(ravi, `select 1 from public.support_messages where ticket_id = $1`, [ticket])).length, 0);
    await rejects(t.as(meena, `insert into public.support_messages (ticket_id, author_kind, body) values ($1, 'uxonic', 'fake')`, [ticket]), /permission denied/);
    await rejects(t.as(meena, `select public.platform_reply_ticket($1, 'x')`, [ticket]), 'forbidden');
    await call('platform_set_ticket_status', ticket, 'closed');
    assert.equal((await call('platform_tickets', 'closed', 'GST', 25, 0)).total, 1);
  });
});

describe('subscription reminders', () => {
  test('trial ending and renewal due go once to workspace admins', async () => {
    const org = (await create(kumar, 'Reminder Co')).id;
    await t.sql(`update public.subscriptions set trial_ends_at = now() + interval '2 days' where org_id = $1`, [org]);
    const first = (await t.as('service', `select * from public.subscription_reminders_due()`)).filter((r) => r.org_id === org);
    assert.deepEqual(first.map((r) => [r.kind, r.email]), [['trial_ending', 'kumar@staff.test']]);
    assert.equal((await t.as('service', `select * from public.subscription_reminders_due()`)).filter((r) => r.org_id === org).length, 0);
    await t.sql(`update public.subscriptions set status = 'active', current_period_end = now() + interval '4 days' where org_id = $1`, [org]);
    assert.deepEqual((await t.as('service', `select kind from public.subscription_reminders_due()`)).filter(Boolean).map((r) => r.kind).includes('renewal_due'), true);
    await rejects(t.as(kumar, `select * from public.subscription_reminders_due()`), /permission denied/);
    await rejects(t.as(kumar, `select public.schedule_jobs('https://x.supabase.co/functions/v1')`), /permission denied/);
  });
});

describe('online payments (Razorpay)', () => {
  test('a paid order extends the plan once, whichever path arrives first', async () => {
    const org = (await create(meena, 'Online Pay Co')).id;
    await t.as('service', `select public.checkout_create('order_T1', $1, 'growth', 'monthly', 99900, $2)`, [org, meena.id]);
    const r = (await one('service', `select public.checkout_complete('order_T1', 'pay_T1', 99900) as r`)).r;
    assert.equal(r.already, false);
    const s = await one('service', `select status, plan_code, current_period_end > now() + interval '27 days' as ok from public.subscriptions where org_id = $1`, [org]);
    assert.deepEqual(s, { status: 'active', plan_code: 'growth', ok: true });
    // The webhook arrives later with the same payment: nothing changes.
    assert.equal((await one('service', `select public.checkout_complete('order_T1', 'pay_T1') as r`)).r.already, true);
    assert.equal((await one('service', `select count(*)::int n from public.subscription_payments where org_id = $1`, [org])).n, 1);
    const [p] = await t.as(meena, `select method, amount_paise, rzp_payment_id from public.subscription_payments where org_id = $1`, [org]);
    assert.deepEqual(p, { method: 'razorpay', amount_paise: 99900, rzp_payment_id: 'pay_T1' });
    // Wrong amount is refused; customers cannot call these directly.
    await t.as('service', `select public.checkout_create('order_T2', $1, 'growth', 'yearly', 999000, $2)`, [org, meena.id]);
    await rejects(t.as('service', `select public.checkout_complete('order_T2', 'pay_T2', 100)`), 'invalid_input');
    await rejects(t.as(meena, `select public.checkout_complete('order_T2', 'pay_T2')`), /permission denied/);
    await rejects(t.as(meena, `select public.checkout_create('order_X', $1, 'growth', 'monthly', 1, $2)`, [org, meena.id]), /permission denied/);
  });
});

describe('invoices and account emails', () => {
  test('every captured payment gets the next invoice number for its financial year, and its paid period', async () => {
    const org = (await create(ravi, 'Invoice Co')).id;
    await t.as('service', `select public.checkout_create('order_I1', $1, 'growth', 'monthly', 99900, $2)`, [org, ravi.id]);
    const r = (await one('service', `select public.checkout_complete('order_I1', 'pay_I1', 99900) as r`)).r;
    assert.ok(r.payment_id);
    // The second path (webhook) gets the same payment id back, so it can't email a second invoice.
    assert.equal((await one('service', `select public.checkout_complete('order_I1', 'pay_I1') as r`)).r.payment_id, r.payment_id);
    const m = await call('platform_record_payment', org, 99900, 'growth', 'monthly', 'upi', 'UPI-77', null, null, true);
    const rows = await t.as(ravi, `select id, invoice_no, period_start, period_end, receipt_sent_at from public.subscription_payments where org_id = $1 order by created_at`, [org]);
    const fy = (await one('service', `select public.financial_year(now()) as fy`)).fy;
    assert.match(fy, /^\d{4}-\d{2}$/);
    const nums = rows.map((x) => x.invoice_no);
    assert.ok(nums.every((n) => n.startsWith(`UXB/${fy}/`)));
    assert.equal(Number(nums[1].slice(-4)), Number(nums[0].slice(-4)) + 1);
    assert.equal(rows[1].id, m.payment_id);
    // Paying early: the second month starts where the first ends.
    assert.equal(rows[1].period_start.getTime(), rows[0].period_end.getTime());
    assert.equal(rows[0].receipt_sent_at, null);
    // A failed payment has no invoice number.
    const f = await one('service', `insert into public.subscription_payments (org_id, amount_paise, status) values ($1, 100, 'failed') returning invoice_no`, [org]);
    assert.equal(f.invoice_no, null);
  });

  test('financial years switch in April (India time)', async () => {
    const r = await one('service', `select public.financial_year('2027-03-31 18:00:00+00') as a, public.financial_year('2027-03-31 19:00:00+00') as b, public.financial_year('2026-04-01 00:00:00+05:30') as c`);
    assert.deepEqual(r, { a: '2026-27', b: '2027-28', c: '2026-27' });
  });

  test('the server key check, and the email log is server-only', async () => {
    assert.equal(await call('platform_check'), true);
    await rejects(asServer('x'.repeat(64), `select public.platform_check()`), 'forbidden');
    await rejects(t.as(ravi, `select * from public.email_log`), /permission denied/);
    await rejects(t.as(ravi, `select public.next_subscription_invoice_no(now())`), /permission denied/);
    await t.as('service', `insert into public.email_log (user_id, kind) values ($1, 'welcome')`, [ravi.id]);
    await rejects(t.as('service', `insert into public.email_log (user_id, kind) values ($1, 'welcome')`, [ravi.id]), /duplicate key/);
  });
});
