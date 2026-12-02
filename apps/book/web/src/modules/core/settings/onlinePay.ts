import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

/** True once the Razorpay keys are set on the server (billing-checkout). Until then: manual UPI / bank. */
export function useOnlinePayments(enabled: boolean) {
  return useQuery({
    queryKey: ['online-payments'],
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ enabled: boolean }>('billing-checkout', { body: { action: 'status' } });
      return !error && !!data?.enabled;
    },
  });
}

type Order = { key_id: string; order_id: string; amount: number; currency: string; description: string; org_name: string; prefill: { email: string; contact: string } };
type Success = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayCtor = new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
declare global { interface Window { Razorpay?: RazorpayCtor } }

const SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
function loadCheckout(): Promise<RazorpayCtor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('checkout_unavailable')));
    s.onerror = () => reject(new Error('checkout_unavailable'));
    document.head.appendChild(s);
  });
}

export class PaymentCancelled extends Error {}

/**
 * Opens Razorpay Checkout for a plan and resolves once the payment is verified on the server
 * (the plan is active and the paid period extended). Rejects with PaymentCancelled if closed.
 */
export async function payForPlan(orgId: string, plan: string, cycle: 'monthly' | 'yearly'): Promise<{ current_period_end: string | null }> {
  const { data: order, error } = await supabase.functions.invoke<Order>('billing-checkout', { body: { action: 'create', org_id: orgId, plan, cycle } });
  if (error || !order) throw new Error('payment_provider_error');
  const Razorpay = await loadCheckout();
  const paid = await new Promise<Success>((resolve, reject) => {
    const rz = new Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: 'UXONIC Books',
      description: order.description,
      prefill: order.prefill,
      notes: { workspace: order.org_name },
      theme: { color: '#6B4EFF' },
      handler: (r: Success) => resolve(r),
      modal: { ondismiss: () => reject(new PaymentCancelled()) },
    });
    rz.on('payment.failed', () => { /* Checkout shows the error and lets them retry */ });
    rz.open();
  });
  const { data, error: verifyError } = await supabase.functions.invoke<{ current_period_end: string | null }>('billing-checkout', {
    body: { action: 'verify', order_id: paid.razorpay_order_id, payment_id: paid.razorpay_payment_id, signature: paid.razorpay_signature },
  });
  if (verifyError || !data) throw new Error('payment_verify_failed');
  return data;
}
