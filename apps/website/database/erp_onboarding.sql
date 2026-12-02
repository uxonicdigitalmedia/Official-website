-- Apply once in the website Supabase SQL Editor before publishing Onboard Clients.
-- Customer onboarding is separate from billing clients. Apply this migration
-- before using the ERP Onboard Client page.
CREATE TABLE IF NOT EXISTS erp_onboarding (
 id BIGSERIAL PRIMARY KEY,
 project_ref TEXT NOT NULL UNIQUE,
 form_date DATE NOT NULL,
 business_name TEXT NOT NULL,
 contact_name TEXT NOT NULL,
 designation TEXT,
 phone TEXT NOT NULL,
 email TEXT NOT NULL,
 website TEXT,
 project_title TEXT NOT NULL,
 project_types JSONB NOT NULL DEFAULT '[]',
 project_type_other TEXT,
 requirements TEXT,
 scope JSONB NOT NULL DEFAULT '[]',
 scope_other TEXT,
 start_date DATE NOT NULL,
 delivery_date DATE NOT NULL,
 duration TEXT,
 budget TEXT,
 primary_contact TEXT,
 preferred_modes JSONB NOT NULL DEFAULT '[]',
 additional_info TEXT,
 customer_signatory TEXT,
 customer_signed_date DATE,
 uxonic_signatory TEXT,
 uxonic_signed_date DATE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CONSTRAINT erp_onboarding_dates CHECK (delivery_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_erp_onboarding_deadline ON erp_onboarding(delivery_date);
ALTER TABLE erp_onboarding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON erp_onboarding FROM anon, authenticated;
GRANT ALL ON erp_onboarding TO service_role;
GRANT USAGE, SELECT ON SEQUENCE erp_onboarding_id_seq TO service_role;
