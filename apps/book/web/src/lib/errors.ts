import { isDbErrorCode } from '@uxonic/shared';
import type { TFunction } from 'i18next';

type MaybeError = { message?: string; code?: string; status?: number; name?: string } | null | undefined;

const AUTH_CODES: Record<string, string> = {
  invalid_credentials: 'errors.auth.invalid_credentials',
  email_not_confirmed: 'errors.auth.email_not_confirmed',
  user_already_exists: 'errors.auth.user_already_exists',
  email_exists: 'errors.auth.user_already_exists',
  weak_password: 'errors.auth.weak_password',
  same_password: 'errors.auth.same_password',
  over_email_send_rate_limit: 'errors.auth.rate_limited',
  over_request_rate_limit: 'errors.auth.rate_limited',
  reauthentication_needed: 'errors.auth.reauthentication_needed',
  session_not_found: 'errors.auth.session_expired',
  otp_expired: 'errors.auth.link_expired',
  flow_state_expired: 'errors.auth.link_expired',
};

/** Turn any Supabase / network / database error into a translated, user-friendly message. */
export function errorKey(err: unknown): string {
  const e = err as MaybeError;
  const message = e?.message ?? '';
  const code = e?.code ?? '';
  if (isDbErrorCode(message)) return `errors.db.${message}`;
  if (isDbErrorCode(code)) return `errors.db.${code}`;
  if (['logo_type', 'logo_size', 'email_failed', 'receipt_type', 'receipt_size', 'not_found'].includes(code)) return `errors.${code}`;
  if (code === 'invalid_email') return 'errors.db.invalid_email';
  if (code && AUTH_CODES[code]) return AUTH_CODES[code];
  if (code === '42501' || /row-level security|permission denied/i.test(message)) return 'errors.db.forbidden';
  if (code === '23505') return 'errors.duplicate';
  if (code === '23514' || code === '22023') return 'errors.invalid_input';
  if (e?.name === 'TypeError' && /fetch/i.test(message)) return 'errors.network';
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return 'errors.network';
  return 'errors.generic';
}

export function errorMessage(err: unknown, t: TFunction): string {
  const key = errorKey(err);
  if (key === 'errors.generic' && import.meta.env.DEV) console.error(err);
  return t(key);
}

/** Supabase returns { data, error }; throw so TanStack Query sees a failure. */
export function unwrap<T>(res: { data: T; error: unknown }): NonNullable<T> {
  if (res.error) throw res.error;
  return res.data as NonNullable<T>; // lists, single(), rpc results; void RPCs simply return undefined
}

/** For maybeSingle() / nullable RPCs where "no row" is a valid answer. */
export function unwrapMaybe<T>(res: { data: T; error: unknown }): T | null {
  if (res.error) throw res.error;
  return res.data ?? null;
}

/** Prevents open redirects: only same-origin absolute paths are allowed. */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next) return fallback;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  for (let i = 0; i < next.length; i++) if (next.charCodeAt(i) < 32) return fallback; // control characters
  return next;
}
