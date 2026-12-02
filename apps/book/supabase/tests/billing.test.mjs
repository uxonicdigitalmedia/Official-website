// UXONIC Billing: GST maths (same cases as the TypeScript), numbering, locking, payments, roles, limits, reports.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createTestDb, rejects } from './helpers.mjs';
import { BILLING_CASES } from '../../packages/shared/src/billing.cases.ts';

let t, admin, manager, emp, other, A, B;
const one = async (who, sql, params) => (await t.as(who, sql, params))[0];
const num = (v) => Number(v);

const header = (org, pos, extra = {}) => ({
  org_id: org.id, place_of_supply: pos, issue_date: '2026-11-11', due_date: '2026-11-26',
  bill_to: { name: 'Nila Studios', email: 'accounts@nila.test', state_code: pos }, ...extra,
});
const save = async (who, kind, org, pos, items, id = null, extra = {}) =>
  (await one(who, `select public.save_billing_document($1, $2, $3, $4) as id`, [kind, id, JSON.stringify(header(org, pos, extra)), JSON.stringify(items)])).id;
const issue = async (who, kind, id) => (await one(who, `select public.issue_document($1, $2) as n`, [kind, id])).n;
const inv = (id) => t.sql(`select * from public.invoices where id = $1`, [id]).then((r) => r[0]);
const ITEM = { description: 'Website design & build', hsn_sac: '998314', quantity: 1, rate: 35000, discount_pct: 0, tax_rate: 18 };

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@a.test', 'Asha Admin');
  manager = await t.user('manager@a.test', 'Mani Manager');
  emp = await t.user('emp@a.test', 'Esha Employee');
  other = await t.user('owner@b.test', 'Bala Other');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Org A', null, '33')`));
  ({ create_organization: B } = await one(other, `select public.create_organization('Org B', null, '29')`));
  for (const [u, role] of [[manager, 'manager'], [emp, 'employee']]) {
    const { r } = await one(admin, `select public.create_invitation($1, $2, $3) as r`, [A.id, u.email, role]);
    await t.as(u, `select public.accept_invitation($1)`, [r.token]);
  }
});
after(async () => { await t?.close(); });

describe('GST maths matches packages/shared exactly', () => {
  for (const c of BILLING_CASES) {
    test(c.name, async () => {
      const id = await save(admin, 'invoice', A, c.inter ? '29' : '33', c.lines.map((l, i) => ({ description: `Line ${i + 1}`, ...l })));
      const d = await inv(id);
      const got = Object.fromEntries(Object.keys(c.expect).map((k) => [k, num(d[k])]));
      assert.deepEqual(got, c.expect);
      await t.as(admin, `delete from public.invoices where id = $1`, [id]);
    });
  }

  test('changing place of supply re-taxes the draft', async () => {
    const id = await save(admin, 'invoice', A, '33', [ITEM]);
    assert.deepEqual([num((await inv(id)).cgst), num((await inv(id)).igst)], [3150, 0]);
    await t.as(admin, `update public.invoices set place_of_supply = '29' where id = $1`, [id]);
    const d = await inv(id);
    assert.deepEqual([num(d.cgst), num(d.igst), num(d.total)], [0, 6300, 41300]);
    await t.as(admin, `delete from public.invoices where id = $1`, [id]);
  });

  test('clients cannot write totals directly', async () => {
    const id = await save(admin, 'invoice', A, '33', [ITEM]);
    await rejects(t.as(admin, `update public.invoices set total = 1 where id = $1`, [id]), /permission denied/);
    await t.as(admin, `delete from public.invoices where id = $1`, [id]);
  });
});

describe('numbering and issuing', () => {
  test('numbers follow prefix / financial year / sequence and drafts take no number', async () => {
    const d1 = await save(admin, 'invoice', A, '33', [ITEM]);
    const d2 = await save(admin, 'invoice', A, '33', [ITEM]);
    assert.equal((await inv(d1)).number, null);
    assert.equal(await issue(admin, 'invoice', d2), 'INV/2026-27/0001');
    assert.equal(await issue(admin, 'invoice', d1), 'INV/2026-27/0002');
    const q = await save(admin, 'quotation', A, '33', [ITEM]);
    assert.equal(await issue(admin, 'quotation', q), 'QT/2026-27/0001');
    const march = await save(admin, 'invoice', A, '33', [ITEM], null, { issue_date: '2027-03-31', due_date: '2027-04-10' });
    assert.equal(await issue(admin, 'invoice', march), 'INV/2026-27/0003');
    const april = await save(admin, 'invoice', A, '33', [ITEM], null, { issue_date: '2027-04-01', due_date: '2027-04-10' });
    assert.equal(await issue(admin, 'invoice', april), 'INV/2027-28/0001');
  });

  test('concurrent issues never duplicate or skip', async () => {
    const ids = [];
    for (let i = 0; i < 8; i++) ids.push(await save(admin, 'invoice', A, '33', [ITEM], null, { issue_date: '2026-12-01', due_date: '2026-12-15' }));
    // Issue all 8 at the same time from separate connections.
    const clients = await Promise.all(ids.map(async () => { const c = new pg.Client({ connectionString: t.url }); await c.connect(); return c; }));
    const claims = JSON.stringify({ sub: admin.id, email: admin.email, role: 'authenticated' });
    let numbers;
    try {
      numbers = await Promise.all(ids.map(async (id, i) => {
        const c = clients[i];
        await c.query('begin');
        await c.query('set local role authenticated');
        await c.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
        const r = await c.query(`select public.issue_document('invoice', $1) as n`, [id]);
        await c.query('commit');
        return r.rows[0].n;
      }));
    } finally {
      await Promise.all(clients.map((c) => c.end().catch(() => {})));
    }
    const seqs = numbers.map((n) => Number(n.split('/')[2])).sort((a, b) => a - b);
    assert.equal(new Set(numbers).size, 8);
    assert.deepEqual(seqs, [4, 5, 6, 7, 8, 9, 10, 11]); // 0001–0003 already used (incl. March, same FY): 8 unique, no gaps
  });

  test('cannot issue an empty or zero document, or without the workspace state', async () => {
    const zero = await save(admin, 'invoice', A, '33', [{ ...ITEM, rate: 0 }]);
    await rejects(issue(admin, 'invoice', zero), 'document_empty');
    await t.sql(`update public.organizations set state_code = null where id = $1`, [A.id]);
    const d = await save(admin, 'invoice', A, '33', [ITEM]);
    await rejects(issue(admin, 'invoice', d), 'org_state_required');
    await t.sql(`update public.organizations set state_code = '33' where id = $1`, [A.id]);
  });

  test('issued invoices are locked and never deleted', async () => {
    const id = await save(admin, 'invoice', A, '33', [ITEM]);
    await issue(admin, 'invoice', id);
    await rejects(save(admin, 'invoice', A, '33', [ITEM], id), 'document_locked');
    await rejects(t.as(admin, `update public.invoices set notes = 'changed' where id = $1`, [id]), 'document_locked');
    await rejects(t.as(admin, `update public.invoice_items set rate = 1 where document_id = $1`, [id]), 'document_locked');
    const del = await t.as(admin, `delete from public.invoices where id = $1 returning id`, [id]);
    assert.equal(del.length, 0); // RLS: only drafts can be deleted
    await rejects(t.sql(`delete from public.invoices where id = $1`, [id]), 'document_locked'); // even the service role
    await t.as(admin, `update public.invoices set sent_at = now() where id = $1`, [id]); // workflow columns still move
  });
});

describe('payments and status', () => {
  let id;
  before(async () => {
    id = await save(admin, 'invoice', A, '33', [ITEM]); // total 41300
    await issue(admin, 'invoice', id);
  });

  test('partial then full payment', async () => {
    await t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, method, created_by) values ($1, $2, 20000, '2026-11-01', 'upi', $3)`, [A.id, id, manager.id]);
    let d = await inv(id);
    assert.deepEqual([d.status, num(d.amount_paid), num(d.balance)], ['partially_paid', 20000, 21300]);
    await rejects(t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, method, created_by) values ($1, $2, 21301, '2026-11-01', 'cash', $3)`, [A.id, id, manager.id]), 'payment_exceeds_balance');
    await t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, method, reference, created_by) values ($1, $2, 21300, '2026-11-02', 'bank_transfer', 'NEFT123', $3)`, [A.id, id, manager.id]);
    d = await inv(id);
    assert.deepEqual([d.status, num(d.balance)], ['paid', 0]);
  });

  test('deleting a payment reopens the invoice; overdue after due date', async () => {
    const p = await one(manager, `select id from public.payments where invoice_id = $1 and amount = 21300`, [id]);
    await t.as(manager, `delete from public.payments where id = $1`, [p.id]);
    assert.equal((await inv(id)).status, 'partially_paid');
    const late = await save(admin, 'invoice', A, '33', [ITEM], null, { issue_date: '2026-10-01', due_date: '2026-10-15' });
    await issue(admin, 'invoice', late);
    assert.equal((await inv(late)).status, 'overdue');
  });

  test('employees cannot record payments; payments cannot be future-dated or on drafts', async () => {
    await rejects(t.as(emp, `insert into public.payments (org_id, invoice_id, amount, paid_on, created_by) values ($1, $2, 1, '2026-11-01', $3)`, [A.id, id, emp.id]), /row-level security/);
    await rejects(t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, created_by) values ($1, $2, 1, current_date + 5, $3)`, [A.id, id, manager.id]), 'payment_in_future');
    const draft = await save(admin, 'invoice', A, '33', [ITEM]);
    await rejects(t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, created_by) values ($1, $2, 1, '2026-11-01', $3)`, [A.id, draft, manager.id]), 'invoice_not_payable');
  });

  test('void needs a reason, permission and no payments; number is kept', async () => {
    await rejects(t.as(admin, `select public.void_invoice($1, 'Wrong customer')`, [id]), 'has_payments');
    const v = await save(admin, 'invoice', A, '33', [ITEM]);
    const number = await issue(admin, 'invoice', v);
    await rejects(t.as(emp, `select public.void_invoice($1, 'x')`, [v]), 'forbidden');
    await rejects(t.as(admin, `select public.void_invoice($1, '  ')`, [v]), 'void_reason_required');
    await t.as(admin, `select public.void_invoice($1, 'Duplicate')`, [v]);
    const d = await inv(v);
    assert.deepEqual([d.status, d.number, d.void_reason], ['void', number, 'Duplicate']);
    await rejects(t.as(manager, `insert into public.payments (org_id, invoice_id, amount, paid_on, created_by) values ($1, $2, 1, '2026-11-01', $3)`, [A.id, v, manager.id]), 'invoice_not_payable');
  });
});

describe('quotations', () => {
  test('issue → accept → convert copies lines into a draft invoice', async () => {
    const q = await save(manager, 'quotation', A, '29', [ITEM, { ...ITEM, description: 'SEO (3 months)', hsn_sac: '998361', quantity: 3, rate: 8000 }]);
    await issue(manager, 'quotation', q);
    await t.as(manager, `select public.decide_quotation($1, 'accepted')`, [q]);
    const [{ id: invId }] = await t.as(manager, `select public.convert_quote_to_invoice($1) as id`, [q]);
    const d = await inv(invId);
    const qq = (await t.sql(`select * from public.quotations where id = $1`, [q]))[0];
    assert.deepEqual([d.status, num(d.total), d.quotation_id, num(d.igst)], ['draft', num(qq.total), q, num(qq.igst)]);
    assert.equal(qq.converted_invoice_id, invId);
    await rejects(t.as(manager, `select public.convert_quote_to_invoice($1)`, [q]), 'already_converted');
  });

  test('daily job expires old quotes and marks overdue invoices', async () => {
    const q = await save(admin, 'quotation', A, '33', [ITEM], null, { issue_date: '2026-09-01', due_date: '2026-09-15' });
    await issue(admin, 'quotation', q);
    await t.sql(`select * from public.billing_daily()`);
    assert.equal((await t.sql(`select status from public.quotations where id = $1`, [q]))[0].status, 'expired');
    await rejects(t.as(admin, `select * from public.billing_daily()`), /permission denied/);
  });

  test('automatic reminders pick overdue invoices once per interval', async () => {
    await t.sql(`update public.org_settings set auto_reminders = true where org_id = $1`, [A.id]);
    const first = await t.sql(`select * from public.billing_daily()`);
    assert.ok(first.length >= 1 && first.every((r) => r.email === 'accounts@nila.test'));
    const again = await t.sql(`select * from public.billing_daily()`);
    assert.equal(again.length, 0);
  });
});

describe('roles, isolation, limits', () => {
  test('employees see only their own documents; managers see all', async () => {
    const mine = await save(emp, 'invoice', A, '33', [ITEM]);
    const e = await t.as(emp, `select id from public.invoices`);
    assert.deepEqual(e.map((r) => r.id), [mine]);
    const m = await t.as(manager, `select count(*)::int n from public.invoices`);
    assert.ok(m[0].n > 5);
    await issue(emp, 'invoice', mine); // employees may issue their own
    const items = await t.as(emp, `select count(*)::int n from public.invoice_items`);
    assert.equal(items[0].n, 1);
  });

  test('another workspace sees nothing and cannot write', async () => {
    assert.equal((await t.as(other, `select count(*)::int n from public.invoices where org_id = $1`, [A.id]))[0].n, 0);
    assert.equal((await t.as(other, `select count(*)::int n from public.invoice_items where org_id = $1`, [A.id]))[0].n, 0);
    assert.equal((await t.as(other, `select count(*)::int n from public.payments where org_id = $1`, [A.id]))[0].n, 0);
    await rejects(save(other, 'invoice', A, '33', [ITEM]), /row-level security/);
    const anyA = (await t.sql(`select id from public.invoices where org_id = $1 and status = 'draft' limit 1`, [A.id]))[0];
    await rejects(t.as(other, `insert into public.invoice_items (org_id, document_id, description, quantity, rate, tax_rate) values ($1, $2, 'x', 1, 1, 18)`, [B.id, anyA.id]), /row-level security|foreign key/);
    await rejects(t.as(other, `select public.issue_document('invoice', $1)`, [anyA.id]), 'forbidden');
  });

  test('monthly invoice limit', async () => {
    await t.sql(`update public.plans set max_invoices_per_month = (select count(*) from public.invoices where org_id = $1 and issued_at >= date_trunc('month', now())) where code = 'growth'`, [A.id]);
    const d = await save(admin, 'invoice', A, '33', [ITEM]);
    await rejects(issue(admin, 'invoice', d), 'invoice_limit_reached');
    await t.sql(`update public.plans set max_invoices_per_month = 200 where code = 'growth'`);
  });

  test('read-only workspace cannot create or issue', async () => {
    const d = await save(admin, 'invoice', A, '33', [ITEM]);
    await t.sql(`update public.subscriptions set status = 'expired' where org_id = $1`, [A.id]);
    await rejects(save(admin, 'invoice', A, '33', [ITEM]), /row-level security/);
    await rejects(issue(admin, 'invoice', d), 'forbidden');
    await t.sql(`update public.subscriptions set status = 'trialing' where org_id = $1`, [A.id]);
  });
});

describe('expenses and receipts', () => {
  let cat;
  before(async () => { cat = (await t.sql(`select id from public.expense_categories where org_id = $1 and name = 'Travel'`, [A.id]))[0].id; });

  test('employee submits, manager approves; managers are auto-approved', async () => {
    const e = await one(emp, `insert into public.expenses (org_id, expense_date, category_id, vendor, amount, tax_amount, submitted_by) values ($1, '2026-11-05', $2, 'Ola', 450, 0, $3) returning id, status`, [A.id, cat, emp.id]);
    assert.equal(e.status, 'submitted');
    await rejects(t.as(emp, `update public.expenses set status = 'approved' where id = $1`, [e.id]), 'forbidden');
    await rejects(t.as(manager, `update public.expenses set status = 'rejected' where id = $1`, [e.id]), 'reject_reason_required');
    await t.as(manager, `update public.expenses set status = 'approved' where id = $1`, [e.id]);
    await rejects(t.as(emp, `update public.expenses set amount = 9999 where id = $1`, [e.id]), 'document_locked');
    const m = await one(manager, `insert into public.expenses (org_id, expense_date, category_id, amount, tax_amount, submitted_by) values ($1, '2026-11-06', $2, 12000, 2160, $3) returning status, total`, [A.id, cat, manager.id]);
    assert.deepEqual([m.status, num(m.total)], ['approved', 14160]);
    assert.equal((await t.as(emp, `select count(*)::int n from public.expenses`))[0].n, 1); // only their own
  });

  test('receipts are private to the uploader and approvers', async () => {
    await t.as(emp, `insert into storage.objects (bucket_id, name, owner) values ('org-assets', $1, $2)`, [`${A.id}/receipts/${emp.id}/ola.jpg`, emp.id]);
    await rejects(t.as(emp, `insert into storage.objects (bucket_id, name) values ('org-assets', $1)`, [`${A.id}/receipts/${manager.id}/fake.jpg`]), /row-level security/);
    const peer = await t.user('emp2@a.test');
    const { r } = await one(admin, `select public.create_invitation($1, $2, 'employee') as r`, [A.id, peer.email]);
    await t.as(peer, `select public.accept_invitation($1)`, [r.token]);
    assert.equal((await t.as(peer, `select count(*)::int n from storage.objects where name like '%/receipts/%'`))[0].n, 0);
    assert.equal((await t.as(manager, `select count(*)::int n from storage.objects where name like '%/receipts/%'`))[0].n, 1);
    assert.equal((await t.as(emp, `select count(*)::int n from storage.objects where name like '%/receipts/%'`))[0].n, 1);
  });
});

describe('reports and statement', () => {
  test('report totals, tax summary, ageing and profit', async () => {
    const [{ r }] = await t.as(admin, `select public.billing_report($1, '2026-04-01', '2027-04-01') as r`, [A.id]);
    assert.ok(num(r.sales.total) > 0 && num(r.tax.cgst) > 0 && num(r.tax.igst) >= 0);
    assert.equal(num(r.collections), 20000);
    assert.equal(num(r.expenses.amount), 12450);
    assert.equal(num(r.profit), num(r.sales.taxable) - 12450);
    // The overdue invoice moves to older buckets as the calendar moves on; it is in one of them.
    assert.ok(num(r.ageing.d1_30) + num(r.ageing.d31_60) + num(r.ageing.d61_90) + num(r.ageing.d90_plus) > 0);
    const [{ r: o }] = await t.as(admin, `select public.billing_overview($1) as r`, [A.id]);
    assert.equal(o.monthly.length, 12);
    assert.ok(o.overdue_count >= 1);
  });

  test('customer statement runs a balance', async () => {
    const [{ id: contactId }] = await t.as(admin, `insert into public.contacts (org_id, name, created_by) values ($1, 'Priya', $2) returning id`, [A.id, admin.id]);
    const d = await save(admin, 'invoice', A, '33', [ITEM], null, { contact_id: contactId });
    await issue(admin, 'invoice', d);
    await t.as(admin, `insert into public.payments (org_id, invoice_id, amount, paid_on, created_by) values ($1, $2, 10000, '2026-11-11', $3)`, [A.id, d, admin.id]);
    const rows = await t.as(admin, `select kind, debit, credit, balance from public.customer_statement($1, $2, null)`, [A.id, contactId]);
    assert.deepEqual(rows.map((x) => [x.kind, num(x.debit), num(x.credit), num(x.balance)]), [['invoice', 41300, 0, 41300], ['payment', 0, 10000, 31300]]);
  });

  test('share tokens resolve only issued documents, for the service role', async () => {
    const d = await save(admin, 'invoice', A, '33', [ITEM]);
    const tok = (await inv(d)).share_token;
    assert.equal((await t.sql(`select public.document_by_share_token($1) as r`, [tok]))[0].r, null); // draft: not shareable
    await issue(admin, 'invoice', d);
    assert.equal((await t.sql(`select public.document_by_share_token($1) as r`, [tok]))[0].r.id, d);
    await rejects(t.as('anon', `select public.document_by_share_token($1)`, [tok]), /permission denied/);
  });
});
