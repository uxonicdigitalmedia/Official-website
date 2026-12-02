// Account emails from the app: welcome (once per user) and subscription invoice downloads.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { safeStorage } from './safeStorage';

/**
 * Ask for the welcome email once this user is in a workspace. The server sends it only once per
 * user; this flag just saves a request on every page load.
 */
export function requestWelcomeEmail(userId: string | undefined) {
  if (!userId) return;
  const key = `uxonic.welcome.${userId}`;
  if (safeStorage.get(key)) return;
  supabase.functions.invoke<{ status: string }>('account-email', { body: { action: 'welcome' } })
    .then(({ data }) => { if (data?.status === 'sent' || data?.status === 'already') safeStorage.set(key, '1'); })
    .catch(() => { /* try again next time */ });
}

/** Downloads the invoice PDF for a subscription payment. */
export async function downloadSubscriptionInvoice(paymentId: string, invoiceNo: string) {
  const { data, error } = await supabase.functions.invoke('account-email', { body: { action: 'invoice_pdf', payment_id: paymentId } });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const b = (await error.context.json().catch(() => null)) as { error?: string } | null;
      throw Object.assign(new Error(b?.error ?? 'generic'), { code: b?.error });
    }
    throw error;
  }
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `UXONIC-Invoice-${invoiceNo.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
