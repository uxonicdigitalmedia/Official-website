// Fake Supabase backend for the UI smoke test and the local demo.
// Answers the app's REST / RPC / auth calls from sample data held in memory.
// TEST/DEMO ONLY — never used by the real app.

export const SB = 'https://smoke-test.supabase.co';
export const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const now = Date.now();
const iso = (d) => new Date(now + d * 86400000).toISOString();

const user = { id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'arun@abc.test', email_confirmed_at: iso(-30), user_metadata: { full_name: 'Arun Kumar' }, app_metadata: {}, created_at: iso(-30) };
const org = { id: ORG_ID, name: 'ABC Digital', slug: 'abc-digital', phone: '+91 98430 21717', email: null, gstin: '33ABCDE1234F1Z5', state_code: '33', address: { line1: '12 Main Road', city: 'Trichy', pincode: '620001' }, logo_path: null, timezone: 'Asia/Kolkata', currency: 'INR', status: 'active', deletion_requested_at: null, created_by: USER_ID, created_at: iso(-3), updated_at: iso(-1) };
const ADMIN_PERMS = ['audit.view', 'billing.documents.create', 'billing.documents.manage', 'billing.expenses.approve', 'billing.expenses.submit', 'billing.invoices.void', 'billing.payments.record', 'billing.settings.manage', 'crm.assign', 'crm.import', 'crm.leads.delete', 'crm.leads.read_all', 'crm.leads.update_any', 'crm.pipeline.manage', 'crm.records.create', 'data.export', 'erp.products.manage', 'erp.purchases.manage', 'erp.stock.adjust', 'hr.attendance.manage', 'hr.employees.manage', 'hr.leave.approve', 'org.billing.manage', 'org.settings.manage', 'reports.view_team', 'team.manage'];
const access = { org_id: ORG_ID, role: 'admin', org_status: 'active', writable: true, subscription: { status: 'trialing', plan_code: 'growth', plan_name: 'Books Growth', plan_kind: 'suite', cycle: 'monthly', trial_ends_at: iso(11), current_period_end: null, cancel_at_period_end: false, manual: true }, modules: ['crm', 'billing', 'erp', 'hr'], features: { invoices: true, quotations: true, expenses: true }, limits: { max_users: 5, max_contacts: 5000, max_invoices_per_month: null, max_employees: 50 }, usage: { seats: 3 }, permissions: ADMIN_PERMS };
/** The same workspace on the UXONIC CRM app alone (single-app plan). */
export const crmOnlyAccess = { ...access, subscription: { ...access.subscription, plan_code: 'crm_app', plan_name: 'UXONIC CRM', plan_kind: 'app' }, modules: ['crm'], features: { tasks: true, reminders: true, basic_reports: true }, limits: { max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: null } };
/** The same workspace on the UXONIC Billing app alone (single-app plan). */
export const billingOnlyAccess = { ...access, subscription: { ...access.subscription, status: 'active', plan_code: 'billing_app', plan_name: 'UXONIC Billing', plan_kind: 'app', trial_ends_at: null, current_period_end: iso(5) }, modules: ['billing'], limits: { max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: null } };
const ALL = ['crm', 'billing', 'erp', 'hr'];
const plans = [
  { code: 'starter', name: 'Books Starter', kind: 'suite', tagline: 'For owners and very small teams.', price_monthly_paise: 59900, price_yearly_paise: 599000, max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: 10, modules: ALL, features: { tasks: true, quotations: true, invoices: true }, is_active: true, sort_order: 10 },
  { code: 'growth', name: 'Books Growth', kind: 'suite', tagline: 'For growing teams.', price_monthly_paise: 99900, price_yearly_paise: 999000, max_users: 5, max_contacts: 5000, max_invoices_per_month: null, max_employees: 50, modules: ALL, features: { quotations: true, invoices: true, expenses: true, team_assignment: true, advanced_reports: true }, is_active: true, sort_order: 20 },
  { code: 'business', name: 'Books Business', kind: 'suite', tagline: 'For companies with several teams.', price_monthly_paise: 199900, price_yearly_paise: 1999000, max_users: 15, max_contacts: 20000, max_invoices_per_month: null, max_employees: null, modules: ALL, features: { quotations: true, invoices: true, expenses: true, team_assignment: true, advanced_reports: true, multi_pipeline: true, advanced_permissions: true, export: true }, is_active: true, sort_order: 30 },
  { code: 'crm_app', name: 'UXONIC CRM', kind: 'app', tagline: 'Leads, pipeline, follow-ups and tasks.', price_monthly_paise: 29900, price_yearly_paise: 299000, max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: null, modules: ['crm'], features: { tasks: true }, is_active: true, sort_order: 110 },
  { code: 'billing_app', name: 'UXONIC Billing', kind: 'app', tagline: 'GST invoices, quotations, payments and expenses.', price_monthly_paise: 29900, price_yearly_paise: 299000, max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: null, modules: ['billing'], features: { quotations: true, invoices: true, expenses: true }, is_active: true, sort_order: 120 },
  { code: 'erp_app', name: 'UXONIC ERP', kind: 'app', tagline: 'Products, stock, suppliers and purchases.', price_monthly_paise: 39900, price_yearly_paise: 399000, max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: null, modules: ['erp'], features: {}, is_active: true, sort_order: 130 },
  { code: 'hr_app', name: 'UXONIC HR', kind: 'app', tagline: 'Employees, attendance and leave.', price_monthly_paise: 29900, price_yearly_paise: 299000, max_users: 2, max_contacts: 1000, max_invoices_per_month: null, max_employees: 10, modules: ['hr'], features: {}, is_active: true, sort_order: 140 },
];
const members = [
  { user_id: USER_ID, role: 'admin', status: 'active', created_at: iso(-3), profile: { full_name: 'Arun Kumar', email: 'arun@abc.test', phone: null } },
  { user_id: 'u2', role: 'manager', status: 'active', created_at: iso(-2), profile: { full_name: 'Sneha Raman', email: 'sneha@abc.test', phone: null } },
  { user_id: 'u3', role: 'employee', status: 'deactivated', created_at: iso(-1), profile: { full_name: 'Rahul S', email: 'rahul@abc.test', phone: null } },
];
export const fixtures = {
  'memberships?select=role': [{ role: 'admin', organizations: { id: ORG_ID, name: 'ABC Digital', slug: 'abc-digital', logo_path: null } }],
  'memberships?select=user_id': members,
  organizations: org,
  'rpc/org_access': access,
  'rpc/workspace_blocked': false,
  'rpc/org_business': { business_type: 'clothing', business_type_name: 'Clothing & Footwear', features: { instant_bill: true, variants: true, auto_barcode: true, labels: true, mrp: true, track_stock: true }, customised: false },
  'rpc/next_barcode': '2000000000015',
  'rpc/instant_bill': { id: 'inv1', number: 'INV/2026-27/0118', total: 240, change: 60 },
  'rpc/stock_batches': [{ product_id: 'pr1', product_name: 'LED bulb 9W', unit: 'nos', warehouse_id: 'w1', warehouse_name: 'Main godown', batch_no: 'B12', expiry_date: '2026-12-05', quantity: 14 }],
  business_types: [
    { code: 'clothing', name: 'Clothing & Footwear', description: 'Garments, textiles, footwear, boutiques', icon: 'shirt', features: { variants: true }, sort_order: 10, is_active: true },
    { code: 'pharmacy', name: 'Pharmacy & Medical', description: 'Medical shops, surgicals, ayurveda', icon: 'pill', features: { batch_expiry: true }, sort_order: 30, is_active: true },
  ],
  'rpc/my_account_deletion_preview': [{ org_id: '11111111-1111-4111-8111-111111111111', name: 'ABC Digital', slug: 'abc-digital', action: 'blocked' }],
  'rpc/invitation_preview': { org_name: 'ABC Digital', role: 'manager', email_hint: 's•••@abc.test', valid: true },
  modules: [{ key: 'crm', status: 'live' }, { key: 'billing', status: 'live' }, { key: 'erp', status: 'live' }, { key: 'hr', status: 'live' }],
  profiles: { id: USER_ID, email: 'arun@abc.test', full_name: 'Arun Kumar', phone: null, locale: 'en', created_at: iso(-3), updated_at: iso(-3) },
  notifications: [{ id: 'n1', org_id: ORG_ID, user_id: USER_ID, kind: 'team.member_joined', title: 'Sneha joined', body: null, link: '/abc-digital/team', data: { name: 'Sneha Raman', org: 'ABC Digital', role: 'manager' }, read_at: null, created_at: iso(-1) }],
  invitations: [{ id: 'i1', email: 'priya@abc.test', role: 'employee', expires_at: iso(6), created_at: iso(-1) }],
  org_settings: { org_id: ORG_ID, invoice_prefix: 'INV', quote_prefix: 'QT', default_terms_days: 15, default_tax_rate: 18, upi_id: 'abcdigital@okicici', bank_details: {}, invoice_notes: 'Thank you for your business!', invoice_terms: 'Payment due within 15 days.', auto_reminders: false, reminder_every_days: 7, quote_valid_days: 15, updated_at: iso(-1) },
  plans,
  subscription_payments: [],
  support_tickets: [{ id: 'tk1', org_id: ORG_ID, created_by: USER_ID, subject: 'How do I change the GST rate?', body: 'Our default should be 18%.', status: 'pending', last_message_at: iso(-1), last_from: 'uxonic', created_at: iso(-2), updated_at: iso(-1) }],
  support_messages: [{ id: 'sm1', ticket_id: 'tk1', author_kind: 'uxonic', author_id: null, body: 'Open Settings → Billing defaults → Default GST and choose 18%.', created_at: iso(-1) }],
};

const PIPE = 'p1111111-0000-4000-8000-000000000001';
const STAGE_NAMES = [['New', 'open', 10], ['Contacted', 'open', 20], ['Qualified', 'open', 40], ['Proposal Sent', 'open', 60], ['Negotiation', 'open', 80], ['Won', 'won', 100], ['Lost', 'lost', 0]];
const stages = STAGE_NAMES.map(([name, kind, probability], i) => ({ id: `s${i}`, org_id: ORG_ID, pipeline_id: PIPE, name, position: i + 1, kind, probability }));
const lead = (id, name, extra = {}) => ({ id, org_id: ORG_ID, name, phone: '+91 98430 21717', email: `${id}@lead.test`, company_name: 'Nila Studios', source_id: 'src1', status: 'new', priority: 'medium', owner_id: USER_ID, follow_up_at: iso(1), notes: 'Wants a 5-page website', converted_contact_id: null, converted_at: null, created_by: USER_ID, created_at: iso(-2), updated_at: iso(-1), deleted_at: null, ...extra });
const company = { id: 'co1', org_id: ORG_ID, name: 'Nila Studios', industry: 'Photography', phone: '+91 94430 11223', email: 'hello@nila.test', website: 'nila.test', gstin: null, address: {}, notes: null, owner_id: USER_ID, created_by: USER_ID, created_at: iso(-5), updated_at: iso(-5), deleted_at: null, contacts: [{ count: 2 }], deals: [{ count: 1 }] };
const contact = { id: 'c1', org_id: ORG_ID, company_id: 'co1', name: 'Priya Raman', email: 'priya@nila.test', phone: '+91 98430 21717', designation: 'Founder', notes: null, owner_id: USER_ID, created_by: USER_ID, created_at: iso(-5), updated_at: iso(-5), deleted_at: null, company: { id: 'co1', name: 'Nila Studios' } };
const deal = (id, title, stage, value) => ({ id, org_id: ORG_ID, pipeline_id: PIPE, stage_id: stage, title, value, contact_id: 'c1', company_id: 'co1', lead_id: null, owner_id: USER_ID, expected_close: iso(10).slice(0, 10), probability: 40, lost_reason: null, won_at: null, lost_at: null, position: 1000, created_by: USER_ID, created_at: iso(-3), updated_at: iso(-1), deleted_at: null, contact: { id: 'c1', name: 'Priya Raman' }, company: { id: 'co1', name: 'Nila Studios' } });
Object.assign(fixtures, {
  'leads': [lead('l1', 'Priya Raman'), lead('l2', 'Karthik M', { status: 'contacted', priority: 'high', follow_up_at: iso(-1) }), lead('l3', 'Divya N', { status: 'qualified', phone: null })],
  'lead_sources': ['Website', 'Referral', 'Instagram'].map((n, i) => ({ id: `src${i + 1}`, org_id: ORG_ID, name: n, sort_order: i, is_active: true, created_at: iso(-3) })),
  'pipelines': [{ id: PIPE, org_id: ORG_ID, name: 'Sales pipeline', is_default: true, sort_order: 0, created_at: iso(-3) }],
  'pipeline_stages': stages,
  'deals': [deal('d1', 'Studio website', 's2', 60000), deal('d2', 'Instagram ads retainer', 's3', 25000), deal('d3', 'Clinic website', 's5', 55000)],
  'contacts': [contact, { ...contact, id: 'c2', name: 'Arun Selvam', email: 'arun@nila.test', designation: 'Manager' }],
  'companies': [company],
  'tasks': [{ id: 't1', org_id: ORG_ID, title: 'Call back about quote', description: null, assignee_id: USER_ID, due_at: iso(0.1), remind_at: null, priority: 'high', status: 'todo', completed_at: null, lead_id: 'l1', contact_id: null, deal_id: null, created_by: USER_ID, created_at: iso(-1), updated_at: iso(-1), deleted_at: null, lead: { id: 'l1', name: 'Priya Raman' }, contact: null, deal: null }],
  'activities': [
    { id: 'a1', org_id: ORG_ID, kind: 'call', body: 'Intro call — wants a quote by Friday', data: {}, lead_id: 'l1', contact_id: null, company_id: null, deal_id: null, actor_id: USER_ID, created_at: iso(-0.5) },
    { id: 'a2', org_id: ORG_ID, kind: 'status_change', body: null, data: { from: 'new', to: 'contacted' }, lead_id: 'l1', contact_id: null, company_id: null, deal_id: null, actor_id: USER_ID, created_at: iso(-1) },
    { id: 'a3', org_id: ORG_ID, kind: 'system', body: null, data: { event: 'created' }, lead_id: 'l1', contact_id: null, company_id: null, deal_id: null, actor_id: USER_ID, created_at: iso(-2) },
  ],
  'rpc/crm_overview': { total_leads: 48, new_leads_month: 12, converted_month: 3, customers: 21, active_deals: 9, pipeline_value: 840000, won_value_month: 310000, my_open_tasks: 4, overdue_tasks: 1, followups_due: 2,
    funnel: [{ status: 'new', count: 20 }, { status: 'contacted', count: 14 }, { status: 'qualified', count: 9 }, { status: 'converted', count: 5 }],
    by_source: [{ source: 'Instagram', count: 18 }, { source: 'Website', count: 12 }, { source: 'Referral', count: 9 }],
    by_stage: stages.map((st, i) => ({ stage: st.name, kind: st.kind, count: i, value: i * 60000 })) },
  'rpc/crm_report': { leads: 48, converted: 9, by_source: [{ name: 'Instagram', count: 18 }, { name: 'Website', count: 12 }], by_status: [{ name: 'new', count: 20 }, { name: 'qualified', count: 9 }],
    won: { count: 6, value: 620000 }, lost: { count: 2, value: 90000 }, won_by_month: [{ month: '2026-10', won: 310000, lost: 40000 }, { month: '2026-11', won: 310000, lost: 50000 }],
    followups: { due: 30, on_time: 24, late: 4, open_overdue: 2 },
    team: [{ user_id: USER_ID, name: 'Arun Kumar', leads: 30, deals_won: 4, value_won: 420000, tasks_done: 22 }, { user_id: 'u2', name: 'Sneha Raman', leads: 18, deals_won: 2, value_won: 200000, tasks_done: 15 }] },
  'rpc/crm_search': [{ kind: 'lead', id: 'l1', title: 'Priya Raman', subtitle: 'Nila Studios' }, { kind: 'company', id: 'co1', title: 'Nila Studios', subtitle: 'Photography' }],
});


const billTo = { name: 'Nila Studios', email: 'accounts@nila.test', phone: '+91 94430 11223', line1: '45 Kovai Road', city: 'Karur', pincode: '639002', state_code: '33' };
const docBase = (id, number, status, total, extra = {}) => ({
  id, org_id: ORG_ID, number, seq: 1, fy: '2026-27', status, contact_id: 'c1', company_id: 'co1', deal_id: null, bill_to: billTo, place_of_supply: '33',
  issue_date: iso(-10).slice(0, 10), notes: 'Thank you for your business!', terms: 'Payment due within 15 days.',
  subtotal: total / 1.18, discount_total: 0, taxable_total: total / 1.18, cgst: (total - total / 1.18) / 2, sgst: (total - total / 1.18) / 2, igst: 0, round_off: 0, total,
  share_token: 'a'.repeat(36), owner_id: USER_ID, created_by: USER_ID, issued_at: iso(-10), sent_at: iso(-9), created_at: iso(-10), updated_at: iso(-1), ...extra,
});
const items = (doc) => [
  { id: `${doc}-i1`, org_id: ORG_ID, document_id: doc, position: 1, description: 'Website design & build', hsn_sac: '998314', quantity: 1, unit: 'job', rate: 35000, discount_pct: 0, tax_rate: 18, product_id: null, gross: 35000, discount: 0, taxable: 35000, cgst: 3150, sgst: 3150, igst: 0, amount: 41300 },
  { id: `${doc}-i2`, org_id: ORG_ID, document_id: doc, position: 2, description: 'Instagram ads (December)', hsn_sac: '998361', quantity: 1, unit: 'months', rate: 10000, discount_pct: 0, tax_rate: 18, product_id: null, gross: 10000, discount: 0, taxable: 10000, cgst: 900, sgst: 900, igst: 0, amount: 11800 },
];
Object.assign(fixtures, {
  invoices: [
    docBase('inv1', 'INV/2026-27/0118', 'partially_paid', 53100, { due_date: iso(5).slice(0, 10), quotation_id: null, amount_paid: 20000, balance: 33100, last_reminded_at: null, voided_at: null, void_reason: null }),
    docBase('inv2', 'INV/2026-27/0117', 'overdue', 17700, { due_date: iso(-3).slice(0, 10), quotation_id: null, amount_paid: 0, balance: 17700, last_reminded_at: null, voided_at: null, void_reason: null, bill_to: { ...billTo, name: 'Karur Motors' } }),
    docBase('inv3', null, 'draft', 11800, { due_date: iso(15).slice(0, 10), quotation_id: null, amount_paid: 0, balance: 11800, last_reminded_at: null, voided_at: null, void_reason: null, issued_at: null, sent_at: null, seq: null, fy: null }),
  ],
  invoice_items: [...items('inv1'), ...items('inv2'), ...items('inv3')],
  quotations: [docBase('q1', 'QT/2026-27/0042', 'sent', 53100, { valid_until: iso(5).slice(0, 10), converted_invoice_id: null, decided_at: null })],
  quotation_items: items('q1'),
  payments: [{ id: 'p1', org_id: ORG_ID, invoice_id: 'inv1', amount: 20000, paid_on: iso(-2).slice(0, 10), method: 'upi', reference: '4312xxxx8890', notes: null, created_by: USER_ID, created_at: iso(-2), invoice: { id: 'inv1', number: 'INV/2026-27/0118', bill_to: billTo } }],
  expense_categories: ['Rent', 'Travel', 'Software & subscriptions'].map((n, i) => ({ id: `ec${i}`, org_id: ORG_ID, name: n, is_active: true, sort_order: i })),
  expenses: [
    { id: 'e1', org_id: ORG_ID, expense_date: iso(-4).slice(0, 10), category_id: 'ec0', vendor: 'Office landlord', amount: 15000, tax_amount: 0, total: 15000, payment_method: 'bank_transfer', reference: null, notes: null, receipt_path: null, status: 'approved', submitted_by: USER_ID, decided_by: USER_ID, decided_at: iso(-4), reject_reason: null, created_at: iso(-4), updated_at: iso(-4) },
    { id: 'e2', org_id: ORG_ID, expense_date: iso(-1).slice(0, 10), category_id: 'ec1', vendor: 'Ola', amount: 450, tax_amount: 22.5, total: 472.5, payment_method: 'upi', reference: null, notes: 'Client visit', receipt_path: 'x/receipts/u2/1.jpg', status: 'submitted', submitted_by: 'u2', decided_by: null, decided_at: null, reject_reason: null, created_at: iso(-1), updated_at: iso(-1) },
  ],
  'rpc/billing_overview': { revenue_month: 310000, collected_month: 250000, outstanding: 62000, unpaid_count: 4, overdue_amount: 17700, overdue_count: 1, quotes_open: 3,
    monthly: Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, invoiced: 150000 + i * 15000, collected: 120000 + i * 14000 })),
    overdue: [{ id: 'inv2', number: 'INV/2026-27/0117', customer: 'Karur Motors', due_date: iso(-3).slice(0, 10), balance: 17700 }] },
  'rpc/billing_report': { sales: { count: 24, taxable: 1813559, total: 2140000 }, tax: { cgst: 163220, sgst: 163220, igst: 0 }, collections: 1980000,
    collections_by_method: [{ method: 'upi', amount: 1200000 }], by_month: [{ month: '2026-10', sales: 980000, collected: 900000 }, { month: '2026-11', sales: 1160000, collected: 1080000 }],
    ageing: { current: 33100, d1_30: 17700, d31_60: 0, d61_90: 11200, d90_plus: 0 }, expenses: { amount: 116000, tax: 8200, by_category: [{ name: 'Rent', amount: 60000 }, { name: 'Software & subscriptions', amount: 36000 }, { name: 'Travel', amount: 20000 }] }, profit: 1697559 },
  'rpc/customer_statement': [
    { entry_date: iso(-10).slice(0, 10), kind: 'invoice', ref: 'INV/2026-27/0118', invoice_id: 'inv1', debit: 53100, credit: 0, balance: 53100 },
    { entry_date: iso(-2).slice(0, 10), kind: 'payment', ref: '4312xxxx8890', invoice_id: 'inv1', debit: 0, credit: 20000, balance: 33100 },
  ],
});


// ---------------------------------------------------------------- ERP
const WH = [
  { id: 'w1', org_id: ORG_ID, name: 'Main godown', code: 'MAIN', address: {}, state_code: '33', is_default: true, is_active: true, created_at: iso(-3) },
  { id: 'w2', org_id: ORG_ID, name: 'Madurai branch', code: 'MDU', address: {}, state_code: '33', is_default: false, is_active: true, created_at: iso(-2) },
];
const product = (id, name, sku, price, cost, extra = {}) => ({ id, org_id: ORG_ID, type: 'goods', name, sku, barcode: null, category_id: 'pc1', unit: 'pcs', hsn_sac: '8536', tax_rate: 18,
  sale_price: price, purchase_price: cost, track_stock: true, reorder_level: 10, description: null, is_active: true, created_by: USER_ID, created_at: iso(-3), updated_at: iso(-1), ...extra });
const levels = [
  { org_id: ORG_ID, product_id: 'pr1', warehouse_id: 'w1', quantity: 120, updated_at: iso(-1) },
  { org_id: ORG_ID, product_id: 'pr1', warehouse_id: 'w2', quantity: 30, updated_at: iso(-1) },
  { org_id: ORG_ID, product_id: 'pr2', warehouse_id: 'w1', quantity: 6, updated_at: iso(-1) },
];
const products = [
  product('pr1', 'LED bulb 9W', 'LED-9W', 120, 78, { barcode: '8901234567890' }),
  product('pr2', 'Extension board 4-way', 'EXT-4', 450, 300),
  product('pr3', 'Installation visit', null, 500, 0, { type: 'service', track_stock: false, reorder_level: 0, category_id: null, hsn_sac: '998719', unit: 'job' }),
];
const withProduct = (l) => ({ ...l, product: products.find((p) => p.id === l.product_id) });
Object.assign(fixtures, {
  warehouses: WH,
  product_categories: [{ id: 'pc1', org_id: ORG_ID, name: 'Electricals', created_at: iso(-3) }],
  products: products.map((p) => ({ ...p, stock_levels: levels.filter((l) => l.product_id === p.id).map((l) => ({ quantity: l.quantity })) })),
  stock_levels: levels.map(withProduct),
  stock_movements: [
    { id: 'm1', org_id: ORG_ID, product_id: 'pr1', warehouse_id: 'w1', type: 'opening', quantity: 100, unit_cost: 78, source_type: 'manual', source_id: null, transfer_id: null, note: 'Opening stock', created_by: USER_ID, created_at: iso(-3), product: products[0] },
    { id: 'm2', org_id: ORG_ID, product_id: 'pr1', warehouse_id: 'w1', type: 'purchase_in', quantity: 50, unit_cost: 78, source_type: 'purchase_order', source_id: 'po1', transfer_id: null, note: 'PO/2026-27/0001', created_by: USER_ID, created_at: iso(-2), product: products[0] },
    { id: 'm3', org_id: ORG_ID, product_id: 'pr1', warehouse_id: 'w1', type: 'sale_out', quantity: 30, unit_cost: null, source_type: 'invoice', source_id: 'inv1', transfer_id: null, note: 'INV/2026-27/0118', created_by: null, created_at: iso(-1), product: products[0] },
  ],
  suppliers: [{ id: 's1', org_id: ORG_ID, name: 'Sri Murugan Electricals', contact_person: 'Senthil', phone: '+91 98940 55660', email: null, gstin: '33AAACS1234K1Z2', state_code: '33', address: { city: 'Coimbatore' }, notes: null, is_active: true, created_by: USER_ID, created_at: iso(-3), updated_at: iso(-3) }],
  purchase_orders: [
    { id: 'po1', org_id: ORG_ID, number: 'PO/2026-27/0001', seq: 1, fy: '2026-27', status: 'ordered', supplier_id: 's1', warehouse_id: 'w1', order_date: iso(-2).slice(0, 10), expected_date: iso(3).slice(0, 10), notes: null,
      subtotal: 9000, tax_total: 1620, total: 10620, created_by: USER_ID, ordered_at: iso(-2), created_at: iso(-2), updated_at: iso(-2), supplier: { id: 's1', name: 'Sri Murugan Electricals', phone: '+91 98940 55660', gstin: '33AAACS1234K1Z2' } },
  ],
  purchase_order_items: [{ id: 'poi1', org_id: ORG_ID, po_id: 'po1', position: 1, product_id: 'pr2', description: 'Extension board 4-way', quantity: 30, received_qty: 0, rate: 300, tax_rate: 18, amount: 9000 }],
  'rpc/erp_overview': { products: 3, stock_value: 13560, low_stock_count: 1, out_of_stock_count: 0, open_pos: 1,
    low_stock: [{ id: 'pr2', name: 'Extension board 4-way', unit: 'pcs', qty: 6, reorder: 10 }],
    by_warehouse: [{ name: 'Main godown', value: 11160 }, { name: 'Madurai branch', value: 2340 }], movements_30d: [{ type: 'sale_out', qty: 30 }] },
});


// ---------------------------------------------------------------- HR
const today = new Date(now).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const month = today.slice(0, 7);
const emp = (id, name, extra = {}) => ({ id, org_id: ORG_ID, user_id: null, employee_code: null, full_name: name, email: null, phone: '+91 98940 1122' + id.slice(-1), department_id: 'd1',
  designation: null, shift_id: null, manager_id: null, employment_type: 'full_time', date_of_joining: '2026-01-05', date_of_birth: null, weekly_offs: [0], address: {},
  emergency_contact: null, notes: null, is_active: true, exit_date: null, created_by: USER_ID, created_at: iso(-30), updated_at: iso(-1), ...extra });
const EMPS = [
  emp('he1', 'Arun Kumar', { user_id: USER_ID, employee_code: 'EMP-001', designation: 'Founder' }),
  emp('he2', 'Sneha Raj', { employee_code: 'EMP-002', designation: 'Designer' }),
  emp('he3', 'Murugan', { employee_code: 'EMP-003', designation: 'Store helper', department_id: 'd2' }),
];
const att = (id, e, date, status, inT, outT, extra = {}) => ({ id, org_id: ORG_ID, employee_id: e, date, check_in: inT, check_out: outT, status, late_minutes: 0,
  worked_minutes: inT && outT ? 510 : null, check_in_location: null, source: 'self', note: null, updated_by: USER_ID, created_at: iso(-1), updated_at: iso(-1), ...extra });
const cells = (pattern) => Array.from({ length: new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate() }, (_, i) => (i + 1 > Number(today.slice(8)) ? '' : pattern[i % pattern.length]));
Object.assign(fixtures, {
  departments: [{ id: 'd1', org_id: ORG_ID, name: 'Design', created_at: iso(-30) }, { id: 'd2', org_id: ORG_ID, name: 'Store', created_at: iso(-30) }],
  shifts: [{ id: 'sh1', org_id: ORG_ID, name: 'General', start_time: '09:30:00', end_time: '18:30:00', grace_minutes: 10, is_default: true, created_at: iso(-30) }],
  employees: EMPS,
  employee_pay: [{ org_id: ORG_ID, employee_id: 'he1', monthly_salary: 26000, absent_deduction: 500, updated_at: iso(-5) }],
  payslips: [{ id: 'ps1', org_id: ORG_ID, employee_id: 'he1', month: `${month}-01`, working_days: 26, paid_days: 22.5, present_days: 21, half_days: 1, leave_days: 1, lost_days: 3.5, unmarked_days: 1,
    monthly_salary: 26000, absent_rate: 500, absent_amount: 1750, earned: 24250, allowances: 1000, bonus: 0, deductions: 200, net_pay: 25050, status: 'draft', paid_on: null, payment_method: null, note: null,
    created_at: iso(-1), updated_at: iso(-1), employee: { id: 'he1', full_name: 'Arun Kumar', employee_code: 'EMP-001', designation: 'Designer', department_id: null, date_of_joining: '2025-06-01' } }],
  hr_locations: [{ id: 'loc1', org_id: ORG_ID, name: 'Trichy office', lat: 10.805, lng: 78.6856, radius_m: 150, created_at: iso(-10) }],
  hr_policies: [{ org_id: ORG_ID, geofence: 'warn', updated_at: iso(-10) }],
  holidays: [{ id: 'ho1', org_id: ORG_ID, date: `${Number(today.slice(0, 4)) + 1}-01-15`, name: 'Pongal', created_at: iso(-30) }],
  leave_types: [
    { id: 'lt1', org_id: ORG_ID, name: 'Casual leave', code: 'CL', annual_quota: 12, is_paid: true, is_active: true, created_at: iso(-30) },
    { id: 'lt2', org_id: ORG_ID, name: 'Sick leave', code: 'SL', annual_quota: 12, is_paid: true, is_active: true, created_at: iso(-30) },
    { id: 'lt3', org_id: ORG_ID, name: 'Loss of pay', code: 'LOP', annual_quota: 0, is_paid: false, is_active: true, created_at: iso(-30) },
  ],
  attendance: [att('a1', 'he1', today, 'present', iso(-0.1), null), att('a2', 'he2', `${month}-01`, 'present', iso(-11), iso(-10.6))],
  leave_requests: [
    { id: 'lr1', org_id: ORG_ID, employee_id: 'he2', leave_type_id: 'lt1', from_date: iso(3).slice(0, 10), to_date: iso(4).slice(0, 10), half_day: false, days: 2, reason: 'Sister’s wedding', status: 'pending',
      decided_by: null, decided_at: null, decision_note: null, created_by: 'u2', created_at: iso(-1), updated_at: iso(-1), employee: { id: 'he2', full_name: 'Sneha Raj', user_id: 'u2' }, leave_type: { name: 'Casual leave', code: 'CL' } },
  ],
  'rpc/hr_overview': { today, team: { headcount: 3, present: 1, late: 0, on_leave: 0, not_in: 2, pending_leaves: 1,
    not_in_list: [{ id: 'he2', name: 'Sneha Raj', phone: '+91 98940 11222' }, { id: 'he3', name: 'Murugan', phone: null }], departments: [{ name: 'Design', value: 2 }, { name: 'Store', value: 1 }] },
    me: { employee_id: 'he1', attendance: null, open: null }, holidays: [{ date: `${Number(today.slice(0, 4)) + 1}-01-15`, name: 'Pongal' }] },
  'rpc/hr_month': { from: `${month}-01`, to: `${month}-28`, holidays: [],
    employees: [
      { id: 'he1', name: 'Arun Kumar', code: 'EMP-001', department: 'Design', cells: cells(['P', 'P', 'P', 'H', 'P', 'P', 'WO']), present: 10, half: 1, absent: 0, leave: 0, late: 2, worked_minutes: 5100 },
      { id: 'he2', name: 'Sneha Raj', code: 'EMP-002', department: 'Design', cells: cells(['P', 'L', 'P', 'P', 'A', 'P', 'WO']), present: 8, half: 0, absent: 1, leave: 1, late: 0, worked_minutes: 4080 },
      { id: 'he3', name: 'Murugan', code: 'EMP-003', department: 'Store', cells: cells(['P', 'P', 'P', 'P', 'P', 'P', 'WO']), present: 11, half: 0, absent: 0, leave: 0, late: 1, worked_minutes: 5600 },
    ] },
  'rpc/hr_leave_balances': [
    { leave_type_id: 'lt1', name: 'Casual leave', code: 'CL', paid: true, quota: 12, used: 3, pending: 0, balance: 9 },
    { leave_type_id: 'lt2', name: 'Sick leave', code: 'SL', paid: true, quota: 12, used: 1, pending: 0, balance: 11 },
    { leave_type_id: 'lt3', name: 'Loss of pay', code: 'LOP', paid: false, quota: 0, used: 0, pending: 0, balance: null },
  ],
});

function b64url(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
const jwt = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: USER_ID, email: user.email, role: 'authenticated', exp: Math.floor(now / 1000) + 3600 })}.sig`;
export const session = { access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(now / 1000) + 3600, user };


/** Each call gets its own copy of the data, so demo edits never leak between runs. */
export function createBackend() {
  const db = structuredClone(fixtures);
  let seq = 1;
  const newId = () => `demo-${Date.now().toString(36)}-${seq++}`;

  const matches = (row, params) => {
    for (const [k, v] of params) {
      if (['select', 'order', 'limit', 'offset', 'or', 'and', 'columns', 'on_conflict'].includes(k) || !(k in row)) continue;
      const val = row[k] == null ? 'null' : String(row[k]);
      if (v.startsWith('eq.') && val !== v.slice(3)) return false;
      if (v.startsWith('neq.') && val === v.slice(4)) return false;
      if (v.startsWith('in.(') && !v.slice(4, -1).split(',').map((s) => s.replace(/"/g, '')).includes(val)) return false;
      if (v === 'is.null' && row[k] != null) return false;
    }
    return true;
  };

  const reply = (r, body, wantsObject, status = 200) => {
    if (wantsObject && Array.isArray(body)) body = body[0] ?? null;
    const headers = { 'access-control-expose-headers': 'content-range', ...(Array.isArray(body) ? { 'content-range': `0-${Math.max(0, body.length - 1)}/${body.length}` } : {}) };
    return r.fulfill({ status, json: body, headers });
  };

  const rpc = (name, args) => {
    if (name === 'hr_payroll_generate') return db.payslips.length;
    if (name === 'hr_set_pay') { Object.assign(db.employee_pay[0], { monthly_salary: args.p_salary, absent_deduction: args.p_absent_deduction }); return null; }
    if (name === 'hr_payslip_update') { const p = db.payslips.find((x) => x.id === args.p_id); Object.assign(p, { allowances: args.p_allowances, bonus: args.p_bonus, deductions: args.p_deductions, note: args.p_note, net_pay: p.earned + args.p_allowances + args.p_bonus - args.p_deductions }); return null; }
    if (name === 'hr_payslip_status') { Object.assign(db.payslips.find((x) => x.id === args.p_id), { status: args.p_status, paid_on: args.p_status === 'paid' ? args.p_paid_on : null, payment_method: args.p_method ?? null }); return null; }
    if (name === 'support_reply') {
      db.support_messages.push({ id: newId(), ticket_id: args.p_ticket, author_kind: 'customer', author_id: USER_ID, body: args.p_body, created_at: new Date().toISOString() });
      const tk = db.support_tickets.find((x) => x.id === args.p_ticket);
      if (tk) Object.assign(tk, { status: 'open', last_from: 'customer', last_message_at: new Date().toISOString() });
      return newId();
    }
    if (name === 'crm_soft_delete') {
      const list = db[args.p_table] ?? [];
      db[args.p_table] = list.filter((x) => !args.p_ids.includes(x.id));
      return list.length - db[args.p_table].length;
    }
    if (name === 'import_leads') {
      for (const row of args.p_rows) db.leads.unshift({ ...db.leads[0], ...row, id: newId(), status: row.status ?? 'new', priority: row.priority ?? 'medium', created_at: new Date().toISOString() });
      return { inserted: args.p_rows.length, skipped: [] };
    }
    if (name === 'convert_lead') {
      const l = db.leads.find((x) => x.id === args.p_lead);
      if (l) l.status = 'converted';
      return { contact_id: 'c1', company_id: 'co1', deal_id: null };
    }
    if (name === 'save_billing_document') {
      const kind = args.p_kind === 'invoice' ? 'invoices' : 'quotations';
      const id = args.p_id ?? newId();
      const lines = args.p_items.map((it, i) => {
        const gross = Math.round(it.quantity * it.rate * 100) / 100, disc = Math.round(gross * (it.discount_pct || 0)) / 100, taxable = gross - disc;
        const half = Math.round(taxable * it.tax_rate / 2) / 100;
        return { ...it, id: `${id}-i${i}`, org_id: ORG_ID, document_id: id, position: i + 1, gross, discount: disc, taxable, cgst: half, sgst: half, igst: 0, amount: taxable + 2 * half };
      });
      const taxable = lines.reduce((a, l) => a + l.taxable, 0), tax = lines.reduce((a, l) => a + l.cgst * 2, 0), total = Math.round(taxable + tax);
      const h = args.p_header;
      const row = { id, org_id: ORG_ID, number: null, status: 'draft', share_token: 'b'.repeat(36), owner_id: USER_ID, created_by: USER_ID, created_at: new Date().toISOString(), amount_paid: 0, balance: total,
        contact_id: h.contact_id ?? null, company_id: h.company_id ?? null, bill_to: h.bill_to, place_of_supply: h.place_of_supply, issue_date: h.issue_date,
        [kind === 'invoices' ? 'due_date' : 'valid_until']: h.due_date, notes: h.notes ?? null, terms: h.terms ?? null,
        subtotal: taxable, discount_total: 0, taxable_total: taxable, cgst: tax / 2, sgst: tax / 2, igst: 0, round_off: 0, total };
      db[kind] = [row, ...db[kind].filter((x) => x.id !== id)];
      const itemsKey = kind === 'invoices' ? 'invoice_items' : 'quotation_items';
      db[itemsKey] = [...db[itemsKey].filter((x) => x.document_id !== id), ...lines];
      return id;
    }
    if (name === 'issue_document') {
      const list = args.p_kind === 'invoice' ? db.invoices : db.quotations;
      const d = list.find((x) => x.id === args.p_id);
      const n = `${args.p_kind === 'invoice' ? 'INV' : 'QT'}/2026-27/${String(200 + list.filter((x) => x.number).length).padStart(4, '0')}`;
      if (d) Object.assign(d, { number: n, status: 'sent', issued_at: new Date().toISOString() });
      return n;
    }
    if (name === 'record_stock') {
      const p = db.products.find((x) => x.id === args.p_product);
      const sign = ['out', 'transfer'].includes(args.p_kind) ? -1 : 1;
      const type = { in: 'adjustment_in', out: 'adjustment_out', opening: 'opening', transfer: 'transfer_out', count: 'adjustment_in' }[args.p_kind];
      db.stock_movements.unshift({ id: newId(), org_id: ORG_ID, product_id: args.p_product, warehouse_id: args.p_warehouse, type, quantity: args.p_quantity, unit_cost: args.p_unit_cost, source_type: 'manual', source_id: null, transfer_id: null, note: args.p_note, created_by: USER_ID, created_at: new Date().toISOString(), product: p });
      if (p) { const lv = p.stock_levels[0] ?? (p.stock_levels[0] = { quantity: 0 }); lv.quantity = args.p_kind === 'count' ? args.p_quantity : lv.quantity + sign * args.p_quantity; }
      return null;
    }
    if (name === 'save_purchase_order') {
      const id = args.p_id ?? newId();
      const h = args.p_header;
      const lines = args.p_items.map((it, i) => ({ ...it, id: `${id}-i${i}`, org_id: ORG_ID, po_id: id, position: i + 1, received_qty: 0, amount: it.quantity * it.rate }));
      const sub = lines.reduce((a, l) => a + l.amount, 0), tax = lines.reduce((a, l) => a + l.amount * l.tax_rate / 100, 0);
      const sup = db.suppliers.find((x) => x.id === h.supplier_id);
      db.purchase_orders = [{ id, org_id: ORG_ID, number: null, seq: null, fy: null, status: 'draft', supplier_id: h.supplier_id, warehouse_id: h.warehouse_id, order_date: h.order_date, expected_date: h.expected_date || null, notes: h.notes,
        subtotal: sub, tax_total: tax, total: sub + tax, created_by: USER_ID, ordered_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), supplier: sup }, ...db.purchase_orders.filter((x) => x.id !== id)];
      db.purchase_order_items = [...db.purchase_order_items.filter((x) => x.po_id !== id), ...lines];
      return id;
    }
    if (name === 'order_purchase_order') {
      const po = db.purchase_orders.find((x) => x.id === args.p_id);
      const n = `PO/2026-27/${String(db.purchase_orders.filter((x) => x.number).length + 1).padStart(4, '0')}`;
      if (po) Object.assign(po, { number: n, status: 'ordered', ordered_at: new Date().toISOString() });
      return n;
    }
    if (name === 'receive_purchase_order') {
      for (const l of args.p_lines) { const it = db.purchase_order_items.find((x) => x.id === l.item_id); if (it) it.received_qty += l.quantity; }
      const po = db.purchase_orders.find((x) => x.id === args.p_id);
      if (po) po.status = db.purchase_order_items.filter((x) => x.po_id === po.id).every((x) => x.received_qty >= x.quantity) ? 'received' : 'partially_received';
      return null;
    }
    if (name === 'cancel_purchase_order') { const po = db.purchase_orders.find((x) => x.id === args.p_id); if (po) po.status = 'cancelled'; return null; }
    if (name === 'hr_check_in' || name === 'hr_check_out') {
      const o = db['rpc/hr_overview'][0] ?? db['rpc/hr_overview'];
      const nowIso = new Date().toISOString();
      const a = name === 'hr_check_in'
        ? { id: newId(), org_id: ORG_ID, employee_id: 'he1', date: o.today, check_in: nowIso, check_out: null, status: 'present', late_minutes: 0, worked_minutes: null, check_in_location: args.p_location ?? null, source: 'self', note: null }
        : { ...o.me.open, check_out: nowIso, worked_minutes: 0 };
      o.me = { ...o.me, attendance: a, open: name === 'hr_check_in' ? a : null };
      return a;
    }
    if (name === 'hr_set_attendance') return null;
    if (name === 'hr_decide_leave' || name === 'hr_cancel_leave') {
      const r = db.leave_requests.find((x) => x.id === args.p_id);
      if (r) r.status = name === 'hr_cancel_leave' ? 'cancelled' : args.p_status;
      return null;
    }
    if (name === 'create_invitation') return { id: newId(), token: 'demo-token', email: args.p_email, role: args.p_role, org_name: 'ABC Digital' };
    return null;
  };

  return async function route(r) {
    const req = r.request();
    const method = req.method();
    const url = new URL(req.url());
    const path = url.pathname.replace('/rest/v1/', '').replace('/auth/v1/', 'auth/').replace('/functions/v1/', 'functions/');
    const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    if (method === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (path === 'auth/user') return r.fulfill({ json: user });
    if (path === 'auth/settings') return r.fulfill({ json: { external: { google: true, email: true } } });
    if (path === 'auth/authorize') return r.fulfill({ contentType: 'text/html', body: '<h1>Google sign-in (test)</h1>' });
    if (path.startsWith('auth/')) return r.fulfill({ json: {} });
    if (path === 'functions/billing-checkout') return r.fulfill({ json: { enabled: false } }); // Razorpay not switched on
    if (path === 'functions/support-notify') return r.fulfill({ json: { emailed: true } });
    if (path === 'functions/account-email') return r.fulfill({ json: { status: 'already' } }); // welcome email (once per user)
    if (path === 'functions/invite-member') return r.fulfill({ json: { invitation_id: newId(), emailed: false, link: 'http://127.0.0.1:4173/invite/demo-token' } });
    if (path === 'functions/billing-share') return r.fulfill({ contentType: 'text/html', body: '<p style="font:16px sans-serif;padding:24px">PDF preview (demo)</p>' });
    if (path.startsWith('storage/')) return r.fulfill({ status: 400, json: { message: 'Storage is not available in demo mode' } });

    const table = path.split('?')[0];
    if (path.startsWith('rpc/')) {
      const name = table.slice(4);
      const key = `rpc/${name}`;
      if (key in db) return reply(r, db[key], false);
      return reply(r, rpc(name, JSON.parse(req.postData() || '{}')), false);
    }

    // GET: the longest fixture key that matches path+query (e.g. 'memberships?select=role').
    const key = Object.keys(db).filter((k) => (path + url.search).startsWith(k) || table === k).sort((a, b) => b.length - a.length)[0];
    if (!key) return r.fulfill({ status: 404, json: { message: 'no fixture for ' + path } });
    if (!Array.isArray(db[key])) db[key] = [db[key]];
    const rows = db[key];

    if (method === 'GET' || method === 'HEAD') return reply(r, rows.filter((row) => matches(row, url.searchParams)), wantsObject);
    const body = JSON.parse(req.postData() || 'null');
    if (method === 'POST') {
      const now = new Date().toISOString();
      const inserted = (Array.isArray(body) ? body : [body]).map((b) => ({ id: newId(), created_at: now, updated_at: now, deleted_at: null, ...b }));
      if (key === 'leave_requests') for (const x of inserted) Object.assign(x, { status: 'pending', days: 1, employee: db.employees.find((e) => e.id === x.employee_id), leave_type: db.leave_types.find((l) => l.id === x.leave_type_id) });
      rows.unshift(...inserted);
      return reply(r, inserted, wantsObject, 201);
    }
    if (method === 'PATCH') {
      const changed = rows.filter((row) => matches(row, url.searchParams));
      for (const row of changed) Object.assign(row, body, { updated_at: new Date().toISOString() });
      return reply(r, changed, wantsObject);
    }
    if (method === 'DELETE') {
      const gone = rows.filter((row) => matches(row, url.searchParams));
      db[key] = rows.filter((row) => !gone.includes(row));
      return reply(r, gone, wantsObject);
    }
    return r.fulfill({ status: 405, json: {} });
  };
}
