// UI smoke test of the production build.
// Supabase HTTP calls are answered with fixtures *inside this test only* (Playwright routing),
// so every screen can be rendered without a live project. Real data flows are covered by
// supabase/tests (RLS) and, once a staging project exists, by end-to-end tests against it.
//
// Usage: npm run build (with VITE_SUPABASE_URL=https://smoke-test.supabase.co) && npm run smoke
//        SHOTS=dir to save screenshots. CHROME_PATH to override the browser.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:4173';
const SB = SB_URL;
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

import { SB as SB_URL, session, createBackend, billingOnlyAccess, crmOnlyAccess } from './fixtures.mjs';

const route = createBackend();
const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1'], { stdio: 'ignore' });
let failures = 0;
try {
  for (let i = 0; i < 40; i++) {
    try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  const browser = await chromium.launch({ executablePath: CHROME });

  const pages = [
    // [path, signedIn, expected heading text, viewport, theme]
    ['/login', false, 'Welcome back'],
    ['/signup', false, 'Create your account'],
    ['/forgot', false, 'Reset your password'],
    ['/check-email?email=a%40b.test', false, 'Check your email'],
    ['/invite/abc123', false, 'Join ABC Digital'],
    ['/', false, 'Welcome back'], // redirected to /login
    ['/', true, 'Welcome, Arun'], // → /abc-digital
    ['/abc-digital', true, 'Welcome, Arun'],
    ['/abc-digital/team', true, 'Team members'],
    ['/abc-digital/settings', true, 'Organisation profile'],
    ['/abc-digital/settings/billing-defaults', true, 'Billing defaults'],
    ['/abc-digital/settings/subscription', true, 'Books Growth plan'],
    ['/abc-digital/settings/profile', true, 'My profile'],
    ['/abc-digital/settings/security', true, 'Change password'],
    ['/abc-digital/help', true, 'Help & support'],
    ['/abc-digital/crm', true, 'Leads'], // → /crm/leads
    ['/abc-digital/crm/leads', true, 'Leads'],
    ['/abc-digital/crm/leads/l1', true, 'Priya Raman'],
    ['/abc-digital/crm/pipeline', true, 'Pipeline'],
    ['/abc-digital/crm/contacts', true, 'Contacts'],
    ['/abc-digital/crm/contacts/c1', true, 'Priya Raman'],
    ['/abc-digital/crm/companies', true, 'Companies'],
    ['/abc-digital/crm/companies/co1', true, 'Nila Studios'],
    ['/abc-digital/crm/tasks', true, 'Tasks'],
    ['/abc-digital/crm/reports', true, 'Reports'],
    ['/abc-digital/crm/settings', true, 'CRM settings'],
    ['/abc-digital/billing', true, 'Invoices'], // → /billing/invoices
    ['/abc-digital/billing/invoices/inv1', true, 'INV/2026-27/0118'],
    ['/abc-digital/billing/invoices/new', true, 'New invoice'],
    ['/abc-digital/billing/invoices/inv3/edit', true, 'Edit invoice'],
    ['/abc-digital/billing/quotations', true, 'Quotations'],
    ['/abc-digital/billing/quotations/q1', true, 'QT/2026-27/0042'],
    ['/abc-digital/billing/payments', true, 'Payments'],
    ['/abc-digital/billing/expenses', true, 'Expenses'],
    ['/abc-digital/billing/reports', true, 'Billing reports'],
    ['/abc-digital/billing/statement?contact=c1', true, 'Statement'],
    ['/abc-digital/erp', true, 'Products'], // → /erp/products
    ['/abc-digital/erp/products/pr1', true, 'LED bulb 9W'],
    ['/abc-digital/erp/stock', true, 'Stock'],
    ['/abc-digital/erp/movements', true, 'Stock history'],
    ['/abc-digital/erp/purchases', true, 'Purchase orders'],
    ['/abc-digital/erp/purchases/po1', true, 'PO/2026-27/0001'],
    ['/abc-digital/erp/purchases/new', true, 'New purchase order'],
    ['/abc-digital/erp/suppliers', true, 'Suppliers'],
    ['/abc-digital/erp/settings', true, 'Inventory settings'],
    ['/abc-digital/erp/labels?ids=pr1,pr2', true, ''],
    ['/abc-digital/erp/products', true, 'Products', { width: 390, height: 844 }],
    ['/abc-digital/hr', true, 'Today'], // → /hr/today
    ['/abc-digital/hr/employees', true, 'Employees'],
    ['/abc-digital/hr/employees/he1', true, 'Arun Kumar'],
    ['/abc-digital/hr/attendance', true, 'Attendance'],
    ['/abc-digital/hr/leave', true, 'Leave'],
    ['/abc-digital/hr/settings', true, 'HR settings'],
    ['/abc-digital/hr/today', true, 'Today', { width: 390, height: 844 }],
    ['/abc-digital/hr/attendance', true, 'Attendance', { width: 390, height: 844 }],
    ['/abc-digital/hr/leave', true, 'Leave', { width: 390, height: 844 }],
    ['/abc-digital/erp/purchases/po1', true, 'PO/2026-27/0001', { width: 390, height: 844 }],
    ['/d/' + 'a'.repeat(36), false, ''],
    ['/abc-digital/billing/invoices/new', true, 'New invoice', { width: 390, height: 844 }],
    ['/abc-digital/billing/invoices/inv1', true, 'INV/2026-27/0118', { width: 390, height: 844 }],
    ['/abc-digital/crm/leads', true, 'Leads', { width: 390, height: 844 }],
    ['/abc-digital/crm/leads/l1', true, 'Priya Raman', { width: 390, height: 844 }],
    ['/abc-digital/crm/pipeline', true, 'Pipeline', undefined, 'dark'],
    ['/onboarding', true, 'Create your workspace'],
    ['/abc-digital', true, 'Welcome, Arun', { width: 390, height: 844 }],
    ['/abc-digital/team', true, 'Team members', { width: 390, height: 844 }],
    ['/login', false, 'Welcome back', { width: 390, height: 844 }],
    ['/abc-digital', true, 'Welcome, Arun', undefined, 'dark'],
  ];

  for (const [path, signedIn, heading, viewport = { width: 1440, height: 900 }, theme = 'light'] of pages) {
    const ctx = await browser.newContext({ viewport });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript(([s, signed, th]) => {
      localStorage.setItem('uxs.theme', th);
      if (signed) localStorage.setItem('sb-smoke-test-auth-token', s);
    }, [JSON.stringify(session), signedIn, theme]);
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_QUIC|ERR_NETWORK_CHANGED|fonts\.g/.test(m.text())) errors.push(m.text()); }); // ignore Google Fonts network blips
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(BASE + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(300);
    const text = await page.locator('h1, h2').allInnerTexts();
    const overflow = await page.evaluate(() => {
      if (document.documentElement.scrollWidth <= window.innerWidth + 1) return false;
      // Report the outermost elements that stick out (ignoring content inside horizontal scrollers).
      return [...document.querySelectorAll('body *')]
        .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1 && !e.parentElement?.closest('.overflow-x-auto'))
        .slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)}@${Math.round(e.getBoundingClientRect().right)}`);
    });
    const ok = (heading === '' || text.some((t) => t.includes(heading))) && errors.length === 0 && !overflow;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${path} ${viewport.width}px ${theme}${signedIn ? ' (signed in)' : ''}` +
      (ok ? '' : ` — h1=${JSON.stringify(text)} overflow=${overflow} errors=${JSON.stringify(errors)}`));
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${path.replace(/[/?=%]+/g, '_') || 'root'}-${viewport.width}-${theme}.png`, fullPage: true });
    await ctx.close();
  }

  // Interaction: open the invite dialog and check validation.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    await page.goto(BASE + '/abc-digital/team', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Invite member' }).click();
    await page.getByRole('button', { name: 'Send invitation' }).click();
    const msg = await page.getByText('Enter a valid email address.').count();
    console.log(`${msg ? 'ok  ' : 'FAIL'} invite dialog validates email`);
    if (!msg) failures++;
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/invite-dialog.png` });
    await ctx.close();
  }

  // Google sign-in sends people to Supabase → Google with PKCE and the callback URL.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    const page = await ctx.newPage();
    await page.goto(BASE + '/login?next=%2Finvite%2Fabc', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.waitForURL(/auth\/v1\/authorize/, { timeout: 5000 }).catch(() => {});
    const u = new URL(page.url());
    const ok = u.searchParams.get('provider') === 'google' && !!u.searchParams.get('code_challenge')
      && decodeURIComponent(u.searchParams.get('redirect_to') ?? '').endsWith('/auth/callback?next=/invite/abc');
    console.log(`${ok ? 'ok  ' : 'FAIL'} Google button starts OAuth with PKCE and keeps the next link`);
    if (!ok) { failures++; console.log('   ', page.url()); }
    await ctx.close();
  }

  // UXONIC CRM on its own: CRM and nothing that belongs to Billing, ERP or HR.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, (r) => (r.request().url().includes('/rpc/org_access') ? r.fulfill({ json: crmOnlyAccess }) : route(r)));
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital', { waitUntil: 'networkidle' });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    check(await nav.getByRole('link', { name: 'Leads' }).count() === 1 && await nav.getByRole('link', { name: 'Invoices' }).count() === 0
      && await nav.getByRole('link', { name: 'Products' }).count() === 0 && await nav.getByRole('link', { name: 'Attendance' }).count() === 0, 'CRM-only: sidebar has CRM only');
    check(await nav.getByText('CRM', { exact: true }).count() === 1, 'CRM-only: logo reads UXONIC CRM');
    check(await page.getByText('UXONIC Billing', { exact: true }).count() === 0 && await page.getByText('UXONIC HR', { exact: true }).count() === 0, 'CRM-only: overview shows no other apps');
    await page.goto(BASE + '/abc-digital/crm/contacts/c1', { waitUntil: 'networkidle' });
    check(await page.getByRole('heading', { name: 'Priya Raman' }).count() >= 1 && await page.locator('main').getByText(/Billing|Invoice/).count() === 0, 'CRM-only: customer page has no billing card');
    await page.goto(BASE + '/abc-digital/settings', { waitUntil: 'networkidle' });
    check(await page.getByRole('link', { name: 'Billing defaults' }).count() === 0, 'CRM-only: no Billing defaults tab');
    await page.goto(BASE + '/abc-digital/settings/billing-defaults', { waitUntil: 'networkidle' });
    check(/\/settings$/.test(page.url()), 'CRM-only: Billing defaults page redirects');
    await page.goto(BASE + '/abc-digital/settings/subscription', { waitUntil: 'networkidle' });
    check(await page.getByText('per month', { exact: true }).count() === 0 && await page.getByText('Leads and customers together.').count() === 1, 'CRM-only: subscription shows CRM limits only');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/crm-only-subscription.png`, fullPage: true });
    check(errors.length === 0, `CRM-only: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // A single-app plan (UXONIC Billing alone) sees only Billing, plus its customers.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, (r) => (r.request().url().includes('/rpc/org_access') ? r.fulfill({ json: billingOnlyAccess }) : route(r)));
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital', { waitUntil: 'networkidle' });
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    check(await nav.getByRole('link', { name: 'Invoices' }).count() === 1 && await nav.getByRole('link', { name: 'Leads' }).count() === 0
      && await nav.getByText('UXONIC HR').count() === 0 && await nav.getByText('Soon').count() === 0, 'Billing-only: sidebar shows Billing and nothing else');
    check(await nav.getByText('Billing', { exact: true }).count() === 1, 'Billing-only: logo reads UXONIC Billing');
    check(await page.getByText(/ends in 5 days/).count() === 1, 'Billing-only: renewal reminder 5 days before the paid month ends');
    await nav.getByRole('link', { name: 'Customers' }).click();
    await page.waitForURL(/\/crm\/contacts$/);
    check(await page.getByRole('heading', { name: 'Contacts' }).count() === 1, 'Billing-only: Customers opens the contact list');
    await page.goto(BASE + '/abc-digital/crm/contacts/c1', { waitUntil: 'networkidle' });
    check(await page.getByRole('heading', { name: 'Priya Raman' }).count() >= 1 && await page.getByText('Activity').count() === 0, 'Billing-only: customer page without CRM timeline');
    await page.goto(BASE + '/abc-digital/crm/leads', { waitUntil: 'networkidle' });
    check(await page.getByText('Not on your plan').count() === 1, 'Billing-only: CRM leads say "not on your plan"');
    await page.goto(BASE + '/abc-digital/hr', { waitUntil: 'networkidle' });
    check(await page.getByRole('link', { name: 'See UXONIC Books plans' }).count() === 1, 'Billing-only: HR offers UXONIC Books');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/billing-only-hr.png` });
    await page.goto(BASE + '/abc-digital/settings/subscription', { waitUntil: 'networkidle' });
    check(await page.getByRole('heading', { name: 'Just one app' }).count() === 1 && await page.getByText('Pay or change your plan').count() === 1, 'subscription page lists Books plans, single apps and how to pay');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/billing-only-subscription.png`, fullPage: true });
    check(errors.length === 0, `Billing-only: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Support: open a conversation from Help, read UXONIC's reply, answer back.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital/help', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /How do I change the GST rate/ }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByText('Open Settings → Billing defaults').waitFor({ timeout: 5000 }).catch(() => {});
    check(await dlg.getByText('Open Settings → Billing defaults').count() === 1 && await dlg.getByText('UXONIC Support', { exact: false }).count() >= 1, 'support: conversation shows the UXONIC reply');
    await dlg.getByLabel('Your reply').fill('Thanks, done!');
    await dlg.getByRole('button', { name: 'Send', exact: true }).click();
    check(await dlg.getByText('Thanks, done!').waitFor({ timeout: 5000 }).then(() => true, () => false), 'support: customer answers back');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/support-conversation.png` });
    check(errors.length === 0, `support: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // Online payment (Razorpay keys set): pay for a plan, server verifies, plan renews.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const verified = [];
    await ctx.route(`${SB}/**`, (r) => {
      const u = r.request().url();
      if (!u.includes('/functions/v1/billing-checkout')) return route(r);
      const b = JSON.parse(r.request().postData() || '{}');
      if (b.action === 'status') return r.fulfill({ json: { enabled: true } });
      if (b.action === 'create') return r.fulfill({ json: { key_id: 'rzp_test_x', order_id: 'order_1', amount: b.cycle === 'yearly' ? 999000 : 99900, currency: 'INR', description: 'Books Growth', org_name: 'ABC Digital', prefill: { email: 'a@b.c', contact: '' } } });
      verified.push(b);
      return r.fulfill({ json: { already: false, current_period_end: new Date(Date.now() + 365 * 864e5).toISOString() } });
    });
    // Stand-in for Razorpay Checkout: "pays" immediately.
    await ctx.route('https://checkout.razorpay.com/**', (r) => r.fulfill({ contentType: 'application/javascript',
      body: 'window.Razorpay=function(o){this.on=function(){};this.open=function(){setTimeout(function(){o.handler({razorpay_order_id:o.order_id,razorpay_payment_id:"pay_1",razorpay_signature:"sig"})},50)}};' }));
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital/settings/subscription', { waitUntil: 'networkidle' });
    check(await page.getByText('Pay or change your plan').count() === 0, 'online pay: manual box hidden when Razorpay is on');
    await page.getByRole('button', { name: 'Yearly (2 months free)' }).click();
    await page.getByRole('button', { name: 'Pay ₹9,990 for 1 year' }).click();
    check(await page.getByText(/Payment received\. Books Growth is active until/).waitFor({ timeout: 5000 }).then(() => true, () => false), 'online pay: success message after verification');
    check(verified.length === 1 && verified[0].payment_id === 'pay_1' && verified[0].signature === 'sig', 'online pay: payment verified on the server');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/online-pay.png`, fullPage: true });
    check(errors.length === 0, `online pay: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // HR: add the Tamil Nadu Government holiday list for 2027 in one go.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const posted = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/rest/v1/holidays')) posted.push(JSON.parse(r.postData() || '[]')); });
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital/hr/settings', { waitUntil: 'networkidle' });
    while (!(await page.getByText('2027', { exact: true }).count())) await page.getByRole('button', { name: 'Next year' }).click();
    await page.getByRole('button', { name: 'Add Tamil Nadu holidays' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('checkbox', { name: 'Good Friday' }).uncheck();
    check(await dlg.getByText('already added').count() === 1, 'HR: Pongal already in the list is skipped');
    await dlg.getByRole('button', { name: 'Add 20 holidays' }).click();
    await page.waitForTimeout(500);
    check(posted.length === 1 && posted[0].length === 20 && !posted[0].some((h) => h.name === 'Pongal') && posted[0].some((h) => h.name === 'Deepavali' && h.date === '2027-10-28') && !posted[0].some((h) => h.name === 'Good Friday'), 'HR: Tamil Nadu holidays added (unticked one skipped)');
    await ctx.close();
  }

  // HR: offices for check-in (geofencing).
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, geolocation: { latitude: 10.7905, longitude: 78.7047 }, permissions: ['geolocation'] });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital/hr/settings', { waitUntil: 'networkidle' });
    check(await page.getByText('Trichy office').count() === 1 && await page.getByLabel('When someone checks in away from the office').inputValue() === 'warn', 'HR geofence: offices and rule load');
    await page.getByLabel('Office name').fill('Srirangam branch');
    await page.getByRole('button', { name: 'Use my current location' }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value === '10.790500'), null, { timeout: 5000 }).catch(() => {});
    check(await page.getByLabel('Latitude').inputValue() === '10.790500', 'HR geofence: "use my location" fills the map point');
    await page.getByRole('button', { name: 'Add', exact: true }).last().click();
    check(await page.getByText('Srirangam branch').waitFor({ timeout: 5000 }).then(() => true, () => false), 'HR geofence: office added');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-geofence.png`, fullPage: true });
    check(errors.length === 0, `HR geofence: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // HR payroll: salary on the employee, month payroll, adjust, mark paid, payslip.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/abc-digital/hr/employees/he1', { waitUntil: 'networkidle' });
    check(await page.getByText('₹26,000').count() >= 1 && await page.getByText('₹500').count() >= 1, 'payroll: salary and per-absent-day deduction on the employee');
    await page.goto(BASE + '/abc-digital/hr/payroll', { waitUntil: 'networkidle' });
    check(await page.getByRole('heading', { name: 'Payroll' }).count() === 1 && await page.getByText('₹25,050').count() >= 1 && await page.getByText('−₹1,750').count() >= 1, 'payroll: month list shows net pay and absent cut');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-payroll.png`, fullPage: true });
    await page.getByRole('button', { name: 'Allowances, bonus, deductions' }).click();
    await page.getByLabel('Bonus / incentive (₹)').fill('500');
    await page.getByRole('button', { name: 'Save changes' }).click();
    check(await page.getByText('₹25,550').waitFor({ timeout: 5000 }).then(() => true, () => false), 'payroll: bonus updates net pay');
    await page.getByRole('button', { name: 'Mark paid' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Mark paid' }).click();
    check(await page.getByText('Paid', { exact: true }).waitFor({ timeout: 5000 }).then(() => true, () => false), 'payroll: marked paid');
    await page.goto(BASE + '/abc-digital/hr/payroll/ps1', { waitUntil: 'networkidle' });
    check(await page.getByText(/Absent \/ unpaid: 3\.5 day\(s\) × ₹500/).count() === 1 && await page.getByRole('button', { name: 'Print / save PDF' }).count() === 1, 'payroll: payslip shows the absent line and prints');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-payslip.png`, fullPage: true });
    check(errors.length === 0, `payroll: no page errors ${errors.join(' | ')}`);
    await ctx.close();
  }

  // The plan picked on the website follows the visitor through sign-up.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    const page = await ctx.newPage();
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };
    await page.goto(BASE + '/signup?plan=crm_app', { waitUntil: 'networkidle' });
    // Signs in (e.g. with Google) and lands on "/": they already have a workspace, so the CRM gets its own.
    await page.evaluate((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    check(/\/onboarding$/.test(page.url()) && await page.getByText(/Starting a free trial of UXONIC CRM/).count() === 1, 'website "Start UXONIC CRM" → create a CRM workspace (even with an existing one)');
    await page.getByRole('button', { name: 'No thanks, go to my workspace' }).click();
    await page.waitForURL(/\/abc-digital$/, { timeout: 5000 }).catch(() => {});
    check(/\/abc-digital$/.test(page.url()), '"No thanks" goes back to the existing workspace');
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    check(/\/abc-digital$/.test(page.url()), 'the choice is not asked again');
    await ctx.close();
  }

  // Interactions on CRM screens.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(`${SB}/**`, route);
    await ctx.addInitScript((s) => localStorage.setItem('sb-smoke-test-auth-token', s), JSON.stringify(session));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const check = (ok, label) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`); if (!ok) failures++; };

    await page.goto(BASE + '/abc-digital/crm/leads', { waitUntil: 'networkidle' });
    check(await page.getByRole('link', { name: 'Karthik M', exact: true }).count() === 1 && await page.getByText('Showing 1–3 of 3').count() === 1, 'leads list shows rows and count');
    await page.getByRole('button', { name: 'New lead' }).first().click();
    await page.getByRole('button', { name: 'Create lead' }).click();
    check(await page.getByText('Add a phone number or an email.').count() > 0, 'new lead form requires phone or email');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/crm-new-lead.png` });
    await page.keyboard.press('Escape');

    await page.getByRole('combobox', { name: 'Search leads, contacts and companies' }).fill('pri');
    await page.waitForTimeout(500);
    check(await page.getByRole('option', { name: /Priya Raman/ }).count() === 1, 'global search shows results');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/crm\/leads\/l1$/);
    check(true, 'global search opens the lead');

    await page.goto(BASE + '/abc-digital/crm/pipeline', { waitUntil: 'networkidle' });
    check(await page.getByRole('listitem', { name: 'Proposal Sent' }).count() === 1 && await page.getByText('Studio website').count() === 1, 'pipeline shows stages and deals');
    await page.getByText('Studio website').click();
    check(await page.getByRole('heading', { name: 'Studio website', exact: true }).count() >= 1 && /deal=d1/.test(page.url()), 'clicking a deal opens it');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/crm-deal.png` });
    await page.keyboard.press('Escape');

    await page.goto(BASE + '/abc-digital/crm/leads', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Import CSV' }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from('Full Name,Mobile,Email\nPriya,9843021717,p@x.test\nArun,9000000001,\n') });
    check(await page.getByRole('button', { name: 'Import 2 rows' }).waitFor({ timeout: 5000 }).then(() => true, () => false), 'CSV import maps columns and counts rows');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/crm-import.png` });
    // Billing: live GST totals in the editor, then save & issue.
    await page.goto(BASE + '/abc-digital/billing/invoices/new', { waitUntil: 'networkidle' });
    await page.getByRole('textbox', { name: 'Customer name' }).fill('Walk-in customer');
    await page.getByRole('textbox', { name: 'Item 1' }).fill('Logo design');
    await page.getByRole('spinbutton', { name: 'Rate (₹)' }).fill('10000');
    await page.waitForTimeout(200);
    check(await page.getByText('₹11,800').count() >= 1 && await page.getByText('Rupees Eleven Thousand Eight Hundred Only').count() === 1, 'invoice editor shows live GST total and amount in words');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/billing-editor.png`, fullPage: true });
    await page.getByRole('button', { name: 'Save & issue invoice' }).click();
    await page.waitForURL(/\/billing\/invoices\/demo-/, { timeout: 5000 }).catch(() => {});
    check(await page.getByRole('heading', { name: /INV\/2026-27\/02/ }).waitFor({ timeout: 8000 }).then(() => true, () => false), 'save & issue assigns a number');

    await page.goto(BASE + '/abc-digital/billing/invoices/inv1', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Record payment' }).first().click();
    check(await page.getByRole('spinbutton', { name: 'Amount received (₹)' }).inputValue() === '33100', 'payment dialog pre-fills the balance');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/billing-payment.png` });
    await page.keyboard.press('Escape');
    // ERP: product picker fills an invoice line; stock update; receiving a PO.
    await page.goto(BASE + '/abc-digital/billing/invoices/new', { waitUntil: 'networkidle' });
    const picker = page.getByPlaceholder('Search name, SKU or scan barcode').first();
    await picker.click();
    await page.getByRole('option', { name: /LED bulb 9W/ }).click();
    check(await page.getByRole('spinbutton', { name: 'Rate (₹)' }).inputValue() === '120' && await page.getByRole('textbox', { name: 'Item 1' }).inputValue() === 'LED bulb 9W', 'product picker fills the invoice line');
    check(await page.getByText('Stock from').count() === 1, 'invoice editor offers the godown when there are several');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erp-invoice-picker.png`, fullPage: true });

    await page.goto(BASE + '/abc-digital/erp/products/pr1', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Update stock' }).click();
    await page.getByRole('spinbutton', { name: 'Quantity' }).fill('5');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    check(await page.getByText('Stock updated').waitFor({ timeout: 5000 }).then(() => true, () => false), 'stock in is recorded');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erp-product.png`, fullPage: true });

    // Clothing: a product in sizes & colours
    await page.goto(BASE + '/abc-digital/erp/products', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /New product|Add product/ }).first().click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Name', { exact: true }).fill('Cotton shirt');
    await dlg.getByRole('switch', { name: 'This product comes in sizes / colours' }).check({ force: true });
    await dlg.getByRole('button', { name: '+ S M L XL XXL' }).click();
    await dlg.getByRole('button', { name: '+ Black White Blue Navy' }).click();
    check(await dlg.getByRole('checkbox', { name: /^Include / }).count() === 20, 'sizes × colours makes one row per variant');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erp-variants.png`, fullPage: true });
    await page.keyboard.press('Escape');

    await page.goto(BASE + '/abc-digital/erp/expiry', { waitUntil: 'networkidle' });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/expiry.png`, fullPage: true });
    check(await page.getByText('B12').count() === 1 && await page.locator('table').getByText(/days? left/).count() === 1, 'expiry page lists batches with days left');
    await page.goto(BASE + '/abc-digital/erp/serials', { waitUntil: 'networkidle' });
    check(await page.getByRole('heading', { name: 'Serial / IMEI lookup' }).count() === 1, 'serial lookup page opens');

    // Instant bill → receipt
    await page.goto(BASE + '/abc-digital/billing/instant', { waitUntil: 'networkidle' });
    const pos = page.getByRole('combobox', { name: 'Scan or type barcode / name' });
    await pos.fill('8901234567890'); await pos.press('Enter'); await page.waitForTimeout(300);
    await pos.fill('8901234567890'); await pos.press('Enter'); await page.waitForTimeout(300);
    check(await page.getByRole('spinbutton', { name: 'Quantity of LED bulb 9W' }).inputValue() === '2', 'instant bill adds scanned items');
    await page.getByRole('radio', { name: 'UPI' }).click();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/instant-bill.png`, fullPage: true });
    await page.getByRole('button', { name: /Bill & print/ }).click();
    await page.waitForURL(/\/receipt\?print=1/, { timeout: 5000 }).catch(() => {});
    check(/\/billing\/invoices\/inv1\/receipt/.test(page.url()), 'instant bill opens the receipt');
    await page.evaluate(() => { window.print = () => {}; });
    await page.getByText('TOTAL').first().waitFor({ timeout: 5000 }).catch(() => {});
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/receipt.png`, fullPage: true });

    // Scan a barcode on an invoice
    await page.goto(BASE + '/abc-digital/billing/invoices/new', { waitUntil: 'networkidle' });
    const scan = page.getByRole('combobox', { name: 'Scan or type barcode / name' });
    await scan.fill('8901234567890'); await scan.press('Enter');
    await page.waitForTimeout(400);
    await scan.fill('8901234567890'); await scan.press('Enter');
    await page.waitForTimeout(400);
    check(await page.getByRole('textbox', { name: 'Item 1' }).inputValue() === 'LED bulb 9W' && await page.getByRole('spinbutton', { name: 'Qty' }).first().inputValue() === '2', 'scanning twice adds the product, then 2 pcs');
    await scan.fill('890');
    check(await page.getByRole('option', { name: /LED bulb 9W/ }).waitFor({ timeout: 4000 }).then(() => true, () => false), 'typing part of a barcode lists matching products');
    check(await page.getByLabel('GSTIN').count() === 0 && await page.getByRole('textbox', { name: 'Customer name' }).count() === 1, 'bill asks only name & phone first');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/invoice-scan.png`, fullPage: true });

    await page.goto(BASE + '/abc-digital/erp/purchases/po1', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Receive goods' }).click();
    check(await page.getByRole('spinbutton', { name: 'Receiving now for Extension board 4-way' }).inputValue() === '30', 'receive dialog pre-fills the pending quantity');
    await page.getByRole('button', { name: 'Add to stock' }).click();
    check(await page.getByText('Goods added to stock').waitFor({ timeout: 5000 }).then(() => true, () => false), 'receiving a PO adds stock');

    await page.goto(BASE + '/abc-digital/erp/labels?ids=pr1', { waitUntil: 'networkidle' });
    check(await page.locator('svg[aria-label="8901234567890"] path').count() === 1, 'barcode label renders Code 128 bars');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/erp-labels.png` });
    // HR: check in, apply for leave, approve, correct a register day.
    await page.goto(BASE + '/abc-digital/hr/today', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Check in' }).click();
    check(await page.getByText(/Checked in at/).waitFor({ timeout: 10000 }).then(() => true, () => false), 'employee checks in from the Today page');
    check(await page.getByRole('button', { name: 'Check out' }).waitFor({ timeout: 5000 }).then(() => true, () => false), 'check-out appears after checking in');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-today.png`, fullPage: true });

    await page.goto(BASE + '/abc-digital/hr/leave', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Approve leave for Sneha Raj' }).click();
    check(await page.getByText('Leave approved').waitFor({ timeout: 5000 }).then(() => true, () => false), 'manager approves a leave request');
    await page.getByRole('button', { name: 'Apply for leave' }).first().click();
    await page.getByLabel('Leave type').selectOption({ label: 'Casual leave' });
    await page.getByRole('button', { name: 'Send request' }).click();
    check(await page.getByText(/Leave requested/).waitFor({ timeout: 5000 }).then(() => true, () => false), 'apply for leave');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-leave.png`, fullPage: true });

    await page.goto(BASE + '/abc-digital/hr/attendance', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Murugan, .*: Present$/ }).first().click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    check(await page.getByText('Attendance saved').waitFor({ timeout: 5000 }).then(() => true, () => false), 'manager corrects a register day');

    // Business type & features
    await page.goto(BASE + '/abc-digital/settings/business', { waitUntil: 'networkidle' });
    check(await page.getByRole('radio', { name: /Clothing & Footwear/ }).getAttribute('aria-checked') === 'true', 'business settings shows the chosen type');
    check(await page.getByRole('switch', { name: 'Sizes & colours (variants)' }).isChecked(), 'clothing has variants switched on');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/business-settings.png`, fullPage: true });

    // Delete my account: the only admin of a team is asked to hand over first
    await page.goto(BASE + '/abc-digital/settings/security', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Delete account' }).click();
    check(await page.getByText(/You're the only admin of ABC Digital/).waitFor({ timeout: 5000 }).then(() => true, () => false), 'delete account asks the only admin to hand over');
    check(await page.getByRole('button', { name: 'Delete my account forever' }).isDisabled(), 'delete stays disabled until allowed');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/delete-account.png` });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/hr-register.png`, fullPage: true });
    check(errors.length === 0, `no page errors during interactions ${JSON.stringify(errors)}`);
    await ctx.close();
  }

  await browser.close();
} finally {
  preview.kill();
}
console.log(failures ? `\n${failures} failure(s)` : '\nall smoke checks passed');
process.exit(failures ? 1 : 0);
