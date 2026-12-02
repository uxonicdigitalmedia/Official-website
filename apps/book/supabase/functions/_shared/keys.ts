// Supabase injects project keys into every Edge Function. Newer projects use publishable/secret keys,
// older ones anon/service_role — accept either so the code works on both.
function first(...names: string[]): string {
  for (const n of names) {
    const v = Deno.env.get(n);
    if (v) return v;
  }
  throw new Error(`Missing environment variable: one of ${names.join(', ')}`);
}

export const SUPABASE_URL = () => first('SUPABASE_URL');
/** Public key — use with the caller's JWT so RLS applies. */
export const PUBLIC_KEY = () => first('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY');
/** Bypasses RLS — only for scheduled jobs and the public share link, never with user input as the filter source. */
export const SECRET_KEY = () => first('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY');
