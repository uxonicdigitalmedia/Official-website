/**
 * The plan a visitor picked on uxonicdigital.com/books (…/signup?plan=crm_app).
 * Kept in localStorage because Google sign-in and email confirmation leave the
 * page; used once when the next workspace is created. It expires after 2 hours,
 * so an old click never sends someone to "create a workspace" days later.
 */
const KEY = 'uxonic.plan';
const CODE = /^[a-z][a-z0-9_]{1,30}$/;
const TTL = 2 * 60 * 60 * 1000;

export function capturePlanIntent(search = window.location.search) {
  try {
    const plan = new URLSearchParams(search).get('plan');
    if (plan && CODE.test(plan)) localStorage.setItem(KEY, JSON.stringify({ plan, at: Date.now() }));
  } catch { /* storage blocked: the default trial plan is used */ }
}

export function readPlanIntent(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { plan?: string; at?: number };
    if (!v.plan || !CODE.test(v.plan) || !v.at || Date.now() - v.at > TTL) { localStorage.removeItem(KEY); return null; }
    return v.plan;
  } catch { return null; }
}

export function clearPlanIntent() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
