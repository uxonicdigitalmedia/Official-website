// Razorpay helpers. Keys come from Edge Function secrets:
//   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET  (Dashboard → Account & Settings → API keys)
//   RAZORPAY_WEBHOOK_SECRET               (Dashboard → Webhooks, event payment.captured)
export const rzpKeys = () => {
  const id = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const secret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
  return id && secret ? { id, secret } : null;
};

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function equal(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Checkout success: signature = HMAC_SHA256(order_id + "|" + payment_id, key_secret). */
export async function validCheckoutSignature(secret: string, orderId: string, paymentId: string, signature: string) {
  return equal(await hmacHex(secret, `${orderId}|${paymentId}`), signature);
}

/** Webhook: X-Razorpay-Signature = HMAC_SHA256(raw body, webhook secret). */
export async function validWebhookSignature(secret: string, rawBody: string, signature: string) {
  return equal(await hmacHex(secret, rawBody), signature);
}

export async function createOrder(keys: { id: string; secret: string }, amountPaise: number, receipt: string, notes: Record<string, string>) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${keys.id}:${keys.secret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt: receipt.slice(0, 40), notes, payment_capture: 1 }),
  });
  if (!res.ok) { console.error('Razorpay order failed', res.status, await res.text()); return null; }
  return (await res.json()) as { id: string; amount: number };
}
