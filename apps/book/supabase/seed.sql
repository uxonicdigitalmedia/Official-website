-- =====================================================================
-- DEVELOPMENT SEED ONLY — run by `supabase db reset` locally / on staging.
-- NEVER run against production.
-- Two workspaces, three users each (admin, manager, employee).
-- Every seeded user's password: Password123
-- CRM and Billing sample data (leads, deals, invoices) is added by those phases.
-- =====================================================================
do $$
declare
  pw text := extensions.crypt('Password123', extensions.gen_salt('bf'));
  u record;
begin
  for u in
    select * from (values
      ('a0000000-0000-4000-8000-000000000001'::uuid, 'admin@abcdigital.test',    'Arun Kumar'),
      ('a0000000-0000-4000-8000-000000000002'::uuid, 'manager@abcdigital.test',  'Sneha Raman'),
      ('a0000000-0000-4000-8000-000000000003'::uuid, 'employee@abcdigital.test', 'Rahul S'),
      ('b0000000-0000-4000-8000-000000000001'::uuid, 'admin@xyzinteriors.test',    'Priya Venkat'),
      ('b0000000-0000-4000-8000-000000000002'::uuid, 'manager@xyzinteriors.test',  'Karthik M'),
      ('b0000000-0000-4000-8000-000000000003'::uuid, 'employee@xyzinteriors.test', 'Divya N')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, pw, now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name), now(), now(),
            '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (u.id::text, u.id, jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), 'email', now(), now(), now())
    on conflict (provider_id, provider) do nothing;
  end loop;
end $$;

insert into public.organizations (id, name, slug, phone, state_code, gstin, address, created_by) values
  ('c0000000-0000-4000-8000-00000000000a', 'ABC Digital', 'abc-digital', '+91 98430 21717', '33', '33ABCDE1234F1Z5',
   '{"line1":"12 Main Road, Thillai Nagar","city":"Trichy","pincode":"620018"}', 'a0000000-0000-4000-8000-000000000001'),
  ('c0000000-0000-4000-8000-00000000000b', 'XYZ Interiors', 'xyz-interiors', '+91 94430 11223', '33', null,
   '{"line1":"45 Kovai Road","city":"Karur","pincode":"639002"}', 'b0000000-0000-4000-8000-000000000001')
on conflict (id) do nothing;

insert into public.memberships (org_id, user_id, role) values
  ('c0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000001', 'admin'),
  ('c0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000002', 'manager'),
  ('c0000000-0000-4000-8000-00000000000a', 'a0000000-0000-4000-8000-000000000003', 'employee'),
  ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000001', 'admin'),
  ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000002', 'manager'),
  ('c0000000-0000-4000-8000-00000000000b', 'b0000000-0000-4000-8000-000000000003', 'employee')
on conflict do nothing;

insert into public.org_settings (org_id, upi_id) values
  ('c0000000-0000-4000-8000-00000000000a', 'abcdigital@okicici'),
  ('c0000000-0000-4000-8000-00000000000b', null)
on conflict (org_id) do nothing;

insert into public.subscriptions (org_id, plan_code, status, trial_ends_at) values
  ('c0000000-0000-4000-8000-00000000000a', 'growth',   'trialing', now() + interval '14 days'),
  ('c0000000-0000-4000-8000-00000000000b', 'business', 'trialing', now() + interval '14 days')
on conflict (org_id) do nothing;

-- ---------------------------------------------------------------------
-- CRM sample data (pipelines/stages/sources are created automatically per workspace)
-- ---------------------------------------------------------------------
do $$
declare
  abc uuid := 'c0000000-0000-4000-8000-00000000000a';
  xyz uuid := 'c0000000-0000-4000-8000-00000000000b';
  abc_admin uuid := 'a0000000-0000-4000-8000-000000000001';
  abc_mgr   uuid := 'a0000000-0000-4000-8000-000000000002';
  abc_emp   uuid := 'a0000000-0000-4000-8000-000000000003';
  xyz_admin uuid := 'b0000000-0000-4000-8000-000000000001';
  xyz_emp   uuid := 'b0000000-0000-4000-8000-000000000003';
  st record;
  co_nila uuid; co_kaveri uuid; c_priya uuid; c_ravi uuid; c_meena uuid;
begin
  if exists (select 1 from public.leads where org_id = abc) then return; end if;

  -- ABC Digital (agency)
  insert into public.leads (org_id, name, phone, email, company_name, source_id, status, priority, owner_id, follow_up_at, notes, created_by, created_at)
  select abc, l.name, l.phone, l.email, l.company, (select id from public.lead_sources where org_id = abc and name = l.source),
         l.status::public.lead_status, l.priority::public.crm_priority, l.owner, now() + l.follow * interval '1 day', l.notes, l.owner, now() - l.age * interval '1 day'
  from (values
    ('Karthik Subramanian', '+91 94431 22001', 'karthik@trichytextiles.test', 'Trichy Textiles', 'Website', 'new', 'high', abc_emp, 1, 'Needs an e-commerce site for sarees', 2),
    ('Lakshmi Narayanan', '+91 98940 33102', null, 'Srirangam Sweets', 'Instagram', 'contacted', 'medium', abc_emp, 0.2, 'Asked for Instagram ads pricing', 4),
    ('Dr. Anand Kumar', '+91 90030 44203', 'anand@smileclinic.test', 'Smile Dental Clinic', 'Referral', 'qualified', 'high', abc_mgr, 2, 'Clinic website + Google reviews', 6),
    ('Fathima Begum', '+91 99520 55304', 'fathima@bloom.test', 'Bloom Boutique', 'WhatsApp', 'new', 'low', abc_emp, -1, null, 1),
    ('Senthil Murugan', '+91 97890 66405', 'senthil@karurexports.test', 'Karur Home Exports', 'Google', 'contacted', 'medium', abc_mgr, 3, 'Catalogue website, English + Tamil', 9),
    ('Deepa Ramesh', null, 'deepa@fitzone.test', 'FitZone Gym', 'Facebook', 'unqualified', 'low', abc_emp, null, 'Budget too small for now', 20),
    ('Vignesh Prabhu', '+91 93600 77506', null, null, 'Walk-in', 'lost', 'low', abc_emp, null, 'Went with a freelancer', 25)
  ) as l(name, phone, email, company, source, status, priority, owner, follow, notes, age);

  insert into public.companies (org_id, name, industry, phone, email, website, owner_id, created_by) values
    (abc, 'Nila Studios', 'Photography', '+91 94430 11223', 'hello@nilastudios.test', 'nilastudios.test', abc_mgr, abc_mgr) returning id into co_nila;
  insert into public.companies (org_id, name, industry, phone, owner_id, created_by) values
    (abc, 'Kaveri Interiors', 'Interior design', '+91 98430 99887', abc_admin, abc_admin) returning id into co_kaveri;
  insert into public.contacts (org_id, company_id, name, email, phone, designation, owner_id, created_by) values
    (abc, co_nila, 'Priya Raman', 'priya@nilastudios.test', '+91 98430 21717', 'Founder', abc_mgr, abc_mgr) returning id into c_priya;
  insert into public.contacts (org_id, company_id, name, email, phone, designation, owner_id, created_by) values
    (abc, co_kaveri, 'Ravi Shankar', 'ravi@kaveri.test', '+91 98431 44556', 'Director', abc_admin, abc_admin) returning id into c_ravi;

  for st in select s.id, s.name, s.pipeline_id from public.pipeline_stages s join public.pipelines p on p.id = s.pipeline_id and p.is_default where s.org_id = abc loop
    if st.name = 'Proposal Sent' then
      insert into public.deals (org_id, pipeline_id, stage_id, title, value, contact_id, company_id, owner_id, expected_close, created_by)
      values (abc, st.pipeline_id, st.id, 'Studio website redesign', 65000, c_priya, co_nila, abc_mgr, current_date + 10, abc_mgr);
    elsif st.name = 'Negotiation' then
      insert into public.deals (org_id, pipeline_id, stage_id, title, value, contact_id, company_id, owner_id, expected_close, created_by)
      values (abc, st.pipeline_id, st.id, 'Showroom 3D walkthrough + website', 180000, c_ravi, co_kaveri, abc_admin, current_date + 20, abc_admin);
    elsif st.name = 'Qualified' then
      insert into public.deals (org_id, pipeline_id, stage_id, title, value, owner_id, created_by)
      values (abc, st.pipeline_id, st.id, 'Smile Dental — website + SEO', 55000, abc_mgr, abc_mgr);
    elsif st.name = 'Won' then
      insert into public.deals (org_id, pipeline_id, stage_id, title, value, contact_id, company_id, owner_id, created_by)
      values (abc, st.pipeline_id, st.id, 'Nila Studios — Instagram ads (Oct)', 25000, c_priya, co_nila, abc_mgr, abc_mgr);
    end if;
  end loop;

  insert into public.tasks (org_id, title, assignee_id, due_at, priority, lead_id, created_by)
  select abc, 'Call back with pricing', abc_emp, now() + interval '3 hours', 'high', id, abc_mgr from public.leads where org_id = abc and name = 'Lakshmi Narayanan';
  insert into public.tasks (org_id, title, assignee_id, due_at, priority, contact_id, created_by) values
    (abc, 'Send revised proposal to Priya', abc_mgr, now() + interval '1 day', 'medium', c_priya, abc_mgr),
    (abc, 'Site visit at Kaveri showroom', abc_admin, now() - interval '1 day', 'high', c_ravi, abc_admin);
  insert into public.activities (org_id, kind, body, contact_id, company_id, actor_id) values
    (abc, 'meeting', 'Walkthrough of the showroom. Wants a 3D tour on the homepage.', c_ravi, co_kaveri, abc_admin),
    (abc, 'call', 'Priya approved the moodboard. Needs proposal v2 with blog.', c_priya, co_nila, abc_mgr);

  -- XYZ Interiors
  insert into public.leads (org_id, name, phone, email, company_name, source_id, status, priority, owner_id, follow_up_at, created_by)
  select xyz, l.name, l.phone, l.email, l.company, (select id from public.lead_sources where org_id = xyz and name = l.source),
         l.status::public.lead_status, 'medium', l.owner, now() + interval '2 days', l.owner
  from (values
    ('Meena Krishnan', '+91 98422 10001', 'meena@home.test', null, 'Referral', 'qualified', xyz_admin),
    ('Arjun Patel', '+91 98422 10002', null, 'Patel Offices', 'Website', 'new', xyz_emp),
    ('Sowmya Rao', '+91 98422 10003', 'sowmya@cafe.test', 'Brew & Co Cafe', 'Instagram', 'contacted', xyz_emp)
  ) as l(name, phone, email, company, source, status, owner);
  insert into public.contacts (org_id, name, email, phone, designation, owner_id, created_by) values
    (xyz, 'Meena Krishnan', 'meena@home.test', '+91 98422 10001', 'Home owner', xyz_admin, xyz_admin) returning id into c_meena;
  insert into public.deals (org_id, pipeline_id, stage_id, title, value, contact_id, owner_id, created_by)
  select xyz, p.id, s.id, '3BHK modular kitchen + wardrobes', 420000, c_meena, xyz_admin, xyz_admin
  from public.pipelines p join public.pipeline_stages s on s.pipeline_id = p.id and s.name = 'Proposal Sent' where p.org_id = xyz and p.is_default;
end $$;

-- ---------------------------------------------------------------------
-- Billing sample data for ABC Digital (issued through the real functions, acting as its admin)
-- ---------------------------------------------------------------------
do $$
declare
  abc uuid := 'c0000000-0000-4000-8000-00000000000a';
  admin_id uuid := 'a0000000-0000-4000-8000-000000000001';
  c_priya uuid; co_nila uuid; c_ravi uuid; co_kaveri uuid; v_id uuid; v_q uuid;
  bill_nila jsonb; bill_kaveri jsonb;
begin
  if exists (select 1 from public.invoices where org_id = abc) then return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', admin_id, 'email', 'admin@abcdigital.test', 'role', 'authenticated')::text, true);
  update public.org_settings set upi_id = 'abcdigital@okicici', invoice_notes = 'Thank you for your business!',
    invoice_terms = 'Payment due within 15 days. Please quote the invoice number with your payment.' where org_id = abc;
  select id, company_id into c_priya, co_nila from public.contacts where org_id = abc and name = 'Priya Raman';
  select id, company_id into c_ravi, co_kaveri from public.contacts where org_id = abc and name = 'Ravi Shankar';
  update public.companies set state_code = '33' where id in (co_nila, co_kaveri);
  bill_nila := '{"name":"Nila Studios","email":"priya@nilastudios.test","phone":"+91 98430 21717","city":"Trichy","state_code":"33"}';
  bill_kaveri := '{"name":"Kaveri Interiors","phone":"+91 98431 44556","city":"Karur","state_code":"33"}';

  -- Paid invoice
  v_id := public.save_billing_document('invoice', null,
    jsonb_build_object('org_id', abc, 'contact_id', c_priya, 'company_id', co_nila, 'bill_to', bill_nila, 'place_of_supply', '33',
                       'issue_date', current_date - 40, 'due_date', current_date - 25),
    '[{"description":"Instagram ads management (October)","hsn_sac":"998361","quantity":1,"unit":"months","rate":25000,"discount_pct":0,"tax_rate":18}]');
  perform public.issue_document('invoice', v_id);
  insert into public.payments (org_id, invoice_id, amount, paid_on, method, reference, created_by)
  select abc, v_id, total, current_date - 30, 'upi', 'UPI 4312xxxx8890', admin_id from public.invoices where id = v_id;

  -- Partly paid invoice
  v_id := public.save_billing_document('invoice', null,
    jsonb_build_object('org_id', abc, 'contact_id', c_ravi, 'company_id', co_kaveri, 'bill_to', bill_kaveri, 'place_of_supply', '33',
                       'issue_date', current_date - 5, 'due_date', current_date + 10),
    '[{"description":"Showroom website — design & build","hsn_sac":"998314","quantity":1,"unit":"job","rate":85000,"discount_pct":0,"tax_rate":18},
      {"description":"3D walkthrough integration","hsn_sac":"998314","quantity":1,"unit":"job","rate":30000,"discount_pct":10,"tax_rate":18}]');
  perform public.issue_document('invoice', v_id);
  insert into public.payments (org_id, invoice_id, amount, paid_on, method, reference, created_by)
  values (abc, v_id, 50000, current_date - 2, 'bank_transfer', 'NEFT N3091', admin_id);

  -- Overdue invoice (inter-state customer → IGST)
  v_id := public.save_billing_document('invoice', null,
    jsonb_build_object('org_id', abc, 'bill_to', '{"name":"Bengaluru Bakes","gstin":"29AABCB1234C1Z5","email":"accounts@bbakes.test","state_code":"29"}'::jsonb,
                       'place_of_supply', '29', 'issue_date', current_date - 30, 'due_date', current_date - 15),
    '[{"description":"Logo & brand kit","hsn_sac":"998391","quantity":1,"unit":"job","rate":15000,"discount_pct":0,"tax_rate":18}]');
  perform public.issue_document('invoice', v_id);

  -- Draft invoice
  perform public.save_billing_document('invoice', null,
    jsonb_build_object('org_id', abc, 'contact_id', c_priya, 'company_id', co_nila, 'bill_to', bill_nila, 'place_of_supply', '33',
                       'issue_date', current_date, 'due_date', current_date + 15),
    '[{"description":"Instagram ads management (December)","hsn_sac":"998361","quantity":1,"unit":"months","rate":25000,"discount_pct":0,"tax_rate":18}]');

  -- Quotation waiting for an answer
  v_q := public.save_billing_document('quotation', null,
    jsonb_build_object('org_id', abc, 'contact_id', c_priya, 'company_id', co_nila, 'bill_to', bill_nila, 'place_of_supply', '33',
                       'issue_date', current_date - 3, 'due_date', current_date + 12),
    '[{"description":"Studio website redesign","hsn_sac":"998314","quantity":1,"unit":"job","rate":55000,"discount_pct":0,"tax_rate":18},
      {"description":"SEO (3 months)","hsn_sac":"998361","quantity":3,"unit":"months","rate":8000,"discount_pct":0,"tax_rate":18}]');
  perform public.issue_document('quotation', v_q);

  -- Expenses
  insert into public.expenses (org_id, expense_date, category_id, vendor, amount, tax_amount, payment_method, submitted_by)
  select abc, current_date - 8, id, 'Office landlord', 18000, 0, 'bank_transfer', admin_id from public.expense_categories where org_id = abc and name = 'Rent';
  insert into public.expenses (org_id, expense_date, category_id, vendor, amount, tax_amount, payment_method, submitted_by)
  select abc, current_date - 6, id, 'Figma', 3500, 630, 'card', admin_id from public.expense_categories where org_id = abc and name = 'Software & subscriptions';
  insert into public.expenses (org_id, expense_date, category_id, vendor, amount, tax_amount, payment_method, notes, submitted_by)
  select abc, current_date - 1, id, 'Ola', 420, 21, 'upi', 'Kaveri showroom visit', 'a0000000-0000-4000-8000-000000000003' from public.expense_categories where org_id = abc and name = 'Travel';

  perform set_config('request.jwt.claims', '', true);
end $$;
