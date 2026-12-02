# Super admin app — Phase 5

Separate React app deployed to admin.uxonicdigital.com. Supabase Auth + mandatory TOTP (AAL2),
access only for `platform_admins`. All data through Edge Functions that verify `is_platform_admin()`
and the MFA level before using the service role. Every action audited.
