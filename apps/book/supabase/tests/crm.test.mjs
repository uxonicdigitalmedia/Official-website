// UXONIC CRM: visibility by role, workspace isolation, plan gates, pipeline rules, conversion, import/export.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb, rejects } from './helpers.mjs';

let t, admin, manager, emp, emp2, other;
let A, B; // orgs { id, slug }
let stages; // name → id for org A
let pipeA;

const one = async (who, sql, params) => (await t.as(who, sql, params))[0];

before(async () => {
  t = await createTestDb();
  admin = await t.user('admin@a.test', 'Asha Admin');
  manager = await t.user('manager@a.test', 'Mani Manager');
  emp = await t.user('emp@a.test', 'Esha Employee');
  emp2 = await t.user('emp2@a.test', 'Ezhil Employee');
  other = await t.user('owner@b.test', 'Bala Other');
  ({ create_organization: A } = await one(admin, `select public.create_organization('Org A')`));
  ({ create_organization: B } = await one(other, `select public.create_organization('Org B')`));
  for (const [u, role] of [[manager, 'manager'], [emp, 'employee'], [emp2, 'employee']]) {
    const { r } = await one(admin, `select public.create_invitation($1, $2, $3) as r`, [A.id, u.email, role]);
    await t.as(u, `select public.accept_invitation($1)`, [r.token]);
  }
  const rows = await t.sql(`select s.name, s.id, s.pipeline_id from public.pipeline_stages s where s.org_id = $1`, [A.id]);
  stages = Object.fromEntries(rows.map((r) => [r.name, r.id]));
  pipeA = rows[0].pipeline_id;
});
after(async () => { await t?.close(); });

const addLead = (who, fields = {}) =>
  one(who, `insert into public.leads (org_id, name, phone, email, owner_id, created_by, company_name)
            values ($1, $2, $3, $4, $5, $6, $7) returning *`,
    [fields.org ?? A.id, fields.name ?? 'Lead', fields.phone ?? null, fields.email ?? null, fields.owner ?? who.id, who.id, fields.company ?? null]);

describe('workspace setup', () => {
  test('every workspace gets a default 7-stage pipeline and lead sources', async () => {
    assert.deepEqual(Object.keys(stages).sort(), ['Contacted', 'Lost', 'Negotiation', 'New', 'Proposal Sent', 'Qualified', 'Won'].sort());
    const src = await t.as(emp, `select name from public.lead_sources where org_id = $1 order by sort_order`, [A.id]);
    assert.equal(src[0].name, 'Website');
    assert.equal(src.length, 9);
  });
});

describe('visibility', () => {
  let empLead, mgrLead;
  before(async () => {
    empLead = await addLead(emp, { name: 'Employee lead', phone: '9843021717' });
    mgrLead = await addLead(manager, { name: 'Manager lead' });
  });

  test('employees see only their own leads; managers and admins see all', async () => {
    const e = await t.as(emp, `select name from public.leads order by name`);
    assert.deepEqual(e.map((r) => r.name), ['Employee lead']);
    const e2 = await t.as(emp2, `select count(*)::int n from public.leads`);
    assert.equal(e2[0].n, 0);
    const m = await t.as(manager, `select count(*)::int n from public.leads`);
    assert.equal(m[0].n, 2);
    const a = await t.as(admin, `select count(*)::int n from public.leads`);
    assert.equal(a[0].n, 2);
  });

  test('assigning a lead to an employee makes it visible to them', async () => {
    await t.as(manager, `update public.leads set owner_id = $1 where id = $2`, [emp2.id, mgrLead.id]);
    const e2 = await t.as(emp2, `select name from public.leads`);
    assert.deepEqual(e2.map((r) => r.name), ['Manager lead']);
  });

  test('employees cannot reassign, cannot edit others, cannot delete', async () => {
    await rejects(t.as(emp, `update public.leads set owner_id = $1 where id = $2`, [emp2.id, empLead.id]), 'cannot_reassign');
    const r = await t.as(emp, `update public.leads set name = 'x' where id = $1 returning 1`, [mgrLead.id]);
    assert.equal(r.length, 0);
    await rejects(t.as(emp, `select public.crm_soft_delete('leads', array[$1::uuid])`, [empLead.id]), 'forbidden');
    await rejects(addLead(emp, { name: 'For someone else', owner: emp2.id }), /row-level security/);
  });

  test('timeline follows lead visibility', async () => {
    await t.as(emp, `insert into public.activities (org_id, kind, body, lead_id, actor_id) values ($1, 'note', 'Called, wants a quote', $2, $3)`,
      [A.id, empLead.id, emp.id]);
    const own = await t.as(emp, `select kind from public.activities where lead_id = $1 order by created_at`, [empLead.id]);
    assert.deepEqual(own.map((r) => r.kind), ['system', 'note']);
    const peer = await t.as(emp2, `select count(*)::int n from public.activities where lead_id = $1`, [empLead.id]);
    assert.equal(peer[0].n, 0);
    await rejects(t.as(emp2, `insert into public.activities (org_id, kind, body, lead_id, actor_id) values ($1, 'note', 'x', $2, $3)`,
      [A.id, empLead.id, emp2.id]), /row-level security/);
    await rejects(t.as(emp, `insert into public.activities (org_id, kind, lead_id, actor_id) values ($1, 'system', $2, $3)`,
      [A.id, empLead.id, emp.id]), /row-level security/);
  });

  test('status changes are logged automatically', async () => {
    await t.as(emp, `update public.leads set status = 'contacted' where id = $1`, [empLead.id]);
    const log = await t.as(emp, `select data from public.activities where lead_id = $1 and kind = 'status_change'`, [empLead.id]);
    assert.deepEqual(log[0].data, { from: 'new', to: 'contacted' });
  });

  test('contacts and companies are shared across the workspace', async () => {
    await t.as(emp, `insert into public.companies (org_id, name, owner_id, created_by) values ($1, 'Shared Co', $2, $2)`, [A.id, emp.id]);
    const seen = await t.as(emp2, `select name from public.companies`);
    assert.deepEqual(seen.map((r) => r.name), ['Shared Co']);
    const edit = await t.as(emp2, `update public.companies set name = 'Renamed' returning 1`);
    assert.equal(edit.length, 0); // shared to read, editable by owner/creator/managers only
  });

  test('managers soft-delete; deleted rows disappear', async () => {
    const lead = await addLead(manager, { name: 'Trash me' });
    const [{ n }] = await t.as(manager, `select public.crm_soft_delete('leads', array[$1::uuid]) as n`, [lead.id]);
    assert.equal(n, 1);
    const seen = await t.as(manager, `select count(*)::int n from public.leads where id = $1`, [lead.id]);
    assert.equal(seen[0].n, 0);
    await rejects(t.as(manager, `select public.crm_soft_delete('organizations', array[$1::uuid])`, [A.id]), 'invalid_input');
  });
});

describe('isolation between workspaces', () => {
  test('cannot point records at another workspace', async () => {
    // An open stage: a random pick could be "Lost", whose own rule (lost reason) would fire before the foreign key.
    const [bStage] = await t.sql(`select id, pipeline_id from public.pipeline_stages where org_id = $1 and kind = 'open' order by position limit 1`, [B.id]);
    // A deal in org A using org B's pipeline/stage is rejected by the composite foreign key.
    await rejects(t.as(admin, `insert into public.deals (org_id, pipeline_id, stage_id, title, owner_id, created_by) values ($1, $2, $3, 'x', $4, $4)`,
      [A.id, bStage.pipeline_id, bStage.id, admin.id]), /foreign key/);
    const [{ id: bCompany }] = await t.as(other, `insert into public.companies (org_id, name, created_by) values ($1, 'B Co', $2) returning id`, [B.id, other.id]);
    await rejects(t.as(admin, `insert into public.contacts (org_id, company_id, name, created_by) values ($1, $2, 'x', $3)`,
      [A.id, bCompany, admin.id]), /foreign key/);
    // Owner must be a member of the same workspace.
    await rejects(t.as(admin, `insert into public.leads (org_id, name, owner_id, created_by) values ($1, 'x', $2, $3)`,
      [A.id, other.id, admin.id]), /row-level security|foreign key/);
    await rejects(t.as(other, `insert into public.leads (org_id, name, owner_id, created_by) values ($1, 'x', $2, $2)`,
      [A.id, other.id]), /row-level security/);
  });

  test('search and reports only return the caller’s workspace and visible rows', async () => {
    const hits = await t.as(other, `select * from public.crm_search($1, 'lead')`, [A.id]);
    assert.equal(hits.length, 0);
    const empHits = await t.as(emp, `select title from public.crm_search($1, 'lead')`, [A.id]);
    assert.deepEqual(empHits.map((h) => h.title), ['Employee lead']);
    const byPhone = await t.as(emp, `select title from public.crm_search($1, '+91 98430 21717')`, [A.id]);
    assert.deepEqual(byPhone.map((h) => h.title), ['Employee lead']);
    const [{ r }] = await t.as(emp, `select public.crm_report($1, now() - interval '30 days', now() + interval '1 day') as r`, [A.id]);
    assert.equal(r.leads, 1);
    assert.deepEqual(r.team.map((m) => m.name), ['Esha Employee']); // employees see only their own stats
    const [{ r: mr }] = await t.as(manager, `select public.crm_report($1, now() - interval '30 days', now() + interval '1 day') as r`, [A.id]);
    assert.equal(mr.team.length, 4);
  });

  test('cannot move a record into another workspace', async () => {
    const lead = await addLead(admin, { name: 'Stay home' });
    await rejects(t.as(admin, `update public.leads set org_id = $1 where id = $2`, [B.id, lead.id]), /permission denied/);
  });
});

describe('pipeline and deals', () => {
  let deal;
  test('deal gets the stage probability; Won stamps won_at', async () => {
    deal = await one(emp, `insert into public.deals (org_id, pipeline_id, stage_id, title, value, owner_id, created_by)
                           values ($1, $2, $3, 'Website revamp', 45000, $4, $4) returning *`, [A.id, pipeA, stages.New, emp.id]);
    assert.equal(deal.probability, 10);
    const won = await one(emp, `update public.deals set stage_id = $1 where id = $2 returning won_at, probability`, [stages.Won, deal.id]);
    assert.ok(won.won_at);
    assert.equal(won.probability, 100);
  });

  test('Lost requires a reason; moving back clears it', async () => {
    await rejects(t.as(emp, `update public.deals set stage_id = $1 where id = $2`, [stages.Lost, deal.id]), 'lost_reason_required');
    const lost = await one(emp, `update public.deals set stage_id = $1, lost_reason = 'Budget' where id = $2 returning won_at, lost_at, lost_reason`, [stages.Lost, deal.id]);
    assert.equal(lost.won_at, null);
    assert.ok(lost.lost_at);
    const back = await one(emp, `update public.deals set stage_id = $1 where id = $2 returning lost_at, lost_reason`, [stages.Qualified, deal.id]);
    assert.deepEqual(back, { lost_at: null, lost_reason: null });
    const log = await t.as(emp, `select data->>'to' as "to" from public.activities where deal_id = $1 and kind = 'status_change' order by created_at`, [deal.id]);
    assert.deepEqual(log.map((l) => l.to), ['Won', 'Lost', 'Qualified']);
  });

  test('a second pipeline or custom stage needs the Business plan', async () => {
    await rejects(t.as(admin, `insert into public.pipelines (org_id, name) values ($1, 'Second')`, [A.id]), 'feature_not_in_plan');
    await rejects(t.as(admin, `insert into public.pipeline_stages (org_id, pipeline_id, name, position) values ($1, $2, 'Extra', 9)`, [A.id, pipeA]), 'feature_not_in_plan');
    await t.sql(`update public.subscriptions set plan_code = 'business' where org_id = $1`, [A.id]);
    await t.as(admin, `insert into public.pipelines (org_id, name) values ($1, 'Second')`, [A.id]);
    await t.sql(`update public.subscriptions set plan_code = 'growth' where org_id = $1`, [A.id]);
  });

  test('only pipeline managers edit stages', async () => {
    const r = await t.as(emp, `update public.pipeline_stages set name = 'X' where id = $1 returning 1`, [stages.New]);
    assert.equal(r.length, 0);
    const ok = await t.as(manager, `update public.pipeline_stages set name = 'Fresh' where id = $1 returning name`, [stages.New]);
    assert.equal(ok[0].name, 'Fresh');
  });
});

describe('convert, import, export, limits', () => {
  test('converting a lead creates contact, company and deal and keeps the timeline', async () => {
    const lead = await addLead(emp, { name: 'Priya Raman', email: 'priya@nila.test', company: 'Nila Studios' });
    await t.as(emp, `insert into public.activities (org_id, kind, body, lead_id, actor_id) values ($1, 'call', 'Intro call', $2, $3)`, [A.id, lead.id, emp.id]);
    const [{ r }] = await t.as(emp, `select public.convert_lead($1, true, 'Studio website', 60000) as r`, [lead.id]);
    assert.ok(r.contact_id && r.company_id && r.deal_id);
    const c = await one(emp, `select c.name, co.name as company from public.contacts c join public.companies co on co.id = c.company_id where c.id = $1`, [r.contact_id]);
    assert.deepEqual(c, { name: 'Priya Raman', company: 'Nila Studios' });
    const tl = await t.as(emp, `select kind from public.activities where contact_id = $1 order by created_at`, [r.contact_id]);
    assert.ok(tl.some((a) => a.kind === 'call'));
    const l = await one(emp, `select status from public.leads where id = $1`, [lead.id]);
    assert.equal(l.status, 'converted');
    await rejects(t.as(emp, `select public.convert_lead($1)`, [lead.id]), 'already_converted');
    await rejects(t.as(emp2, `select public.convert_lead($1)`, [lead.id]), 'forbidden');
  });

  test('import skips duplicates and bad rows; employees cannot import', async () => {
    const rows = [
      { name: 'Fresh One', phone: '9000000001', source: 'instagram' },
      { name: 'Dup Phone', phone: '+91 98430 21717' },        // existing lead
      { name: 'Dup Email', email: 'PRIYA@nila.test' },       // existing contact
      { name: 'Fresh Two', email: 'two@x.test', status: 'qualified', priority: 'high' },
      { name: 'Same File', phone: '9000000001' },             // duplicate within the file
      { name: '', phone: '9000000002' },
      { name: 'Bad Mail', email: 'nope' },
    ];
    const [{ r }] = await t.as(manager, `select public.import_leads($1, $2::jsonb) as r`, [A.id, JSON.stringify(rows)]);
    assert.equal(r.inserted, 2);
    assert.deepEqual(r.skipped.map((s) => s.reason), ['duplicate', 'duplicate', 'duplicate', 'missing_name', 'invalid_email']);
    const two = await one(manager, `select status, priority from public.leads where email = 'two@x.test'`);
    assert.deepEqual(two, { status: 'qualified', priority: 'high' });
    const src = await one(manager, `select s.name from public.leads l join public.lead_sources s on s.id = l.source_id where l.name = 'Fresh One'`);
    assert.equal(src.name, 'Instagram');
    await rejects(t.as(emp, `select public.import_leads($1, '[]'::jsonb)`, [A.id]), 'forbidden');
  });

  test('export needs the Business plan and a manager', async () => {
    await rejects(t.as(manager, `select * from public.export_leads($1)`, [A.id]), 'feature_not_in_plan');
    await t.sql(`update public.subscriptions set plan_code = 'business' where org_id = $1`, [A.id]);
    const rows = await t.as(manager, `select * from public.export_leads($1)`, [A.id]);
    assert.ok(rows.length >= 4);
    await rejects(t.as(emp, `select * from public.export_leads($1)`, [A.id]), 'feature_not_in_plan');
    await t.sql(`update public.subscriptions set plan_code = 'growth' where org_id = $1`, [A.id]);
  });

  test('contact limit counts open leads and contacts', async () => {
    await t.sql(`update public.plans set max_contacts = (select public.crm_contact_usage($1)) where code = 'growth'`, [A.id]);
    await rejects(addLead(admin, { name: 'Over limit' }), 'contact_limit_reached');
    await rejects(t.as(admin, `insert into public.contacts (org_id, name, created_by) values ($1, 'Over', $2)`, [A.id, admin.id]), 'contact_limit_reached');
    await t.sql(`update public.plans set max_contacts = 5000 where code = 'growth'`);
  });

  test('read-only workspace blocks CRM writes but keeps reads', async () => {
    await t.sql(`update public.subscriptions set status = 'expired' where org_id = $1`, [A.id]);
    await rejects(addLead(admin, { name: 'Blocked' }), /row-level security/);
    const upd = await t.as(admin, `update public.leads set name = 'x' returning 1`);
    assert.equal(upd.length, 0);
    const read = await t.as(admin, `select count(*)::int n from public.leads`);
    assert.ok(read[0].n > 0);
    await t.sql(`update public.subscriptions set status = 'trialing' where org_id = $1`, [A.id]);
  });
});

describe('tasks and reminders', () => {
  test('tasks: assignee sees them; completion is stamped and logged', async () => {
    const lead = await addLead(emp, { name: 'Task lead' });
    const task = await one(manager, `insert into public.tasks (org_id, title, assignee_id, due_at, lead_id, created_by)
                                     values ($1, 'Call back', $2, now() + interval '10 minutes', $3, $4) returning id`, [A.id, emp.id, lead.id, manager.id]);
    const mine = await t.as(emp, `select title from public.tasks where id = $1`, [task.id]);
    assert.equal(mine.length, 1);
    assert.equal((await t.as(emp2, `select count(*)::int n from public.tasks where id = $1`, [task.id]))[0].n, 0);
    await rejects(t.as(emp, `insert into public.tasks (org_id, title, assignee_id, created_by) values ($1, 'x', $2, $3)`, [A.id, emp2.id, emp.id]), /row-level security/);

    // Reminder fires once, 30 minutes before the due time, as a notification for the assignee.
    const sent = await t.sql(`select * from public.crm_process_reminders()`);
    assert.ok(sent.some((s) => s.kind === 'task.reminder' && s.email === 'emp@a.test' && s.title === 'Call back'));
    assert.equal((await t.sql(`select * from public.crm_process_reminders()`)).filter((s) => s.title === 'Call back').length, 0);
    const notes = await t.as(emp, `select kind, link from public.notifications where kind = 'task.reminder'`);
    assert.equal(notes[0].link, `/${A.slug}/crm/tasks`);

    const done = await one(emp, `update public.tasks set status = 'done' where id = $1 returning completed_at`, [task.id]);
    assert.ok(done.completed_at);
    const log = await t.as(emp, `select data->>'event' e from public.activities where lead_id = $1 and kind = 'task'`, [lead.id]);
    assert.deepEqual(log.map((l) => l.e), ['completed']);
  });

  test('clients cannot run the reminder job', async () => {
    await rejects(t.as(admin, `select * from public.crm_process_reminders()`), /permission denied/);
  });

  test('overview numbers respect visibility', async () => {
    const [{ r }] = await t.as(emp2, `select public.crm_overview($1) as r`, [A.id]);
    assert.equal(r.total_leads, 1); // only the lead reassigned to emp2
    assert.equal(r.by_stage.length, 7);
  });
});
