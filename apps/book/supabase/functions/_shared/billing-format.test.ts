import { assertEquals } from 'jsr:@std/assert@1';
import * as copy from './billing-format.ts';
import * as original from '../../../packages/shared/src/billing.ts';
import { INDIAN_STATES } from '../../../packages/shared/src/india.ts';

Deno.test('Deno copy matches packages/shared', () => {
  for (const n of [0, 1, 19.99, 53100, 100000, 1234567.5, 25000000, 999999999.99]) {
    assertEquals(copy.amountInWords(n), original.amountInWords(n));
  }
  const u = { upiId: 'abc@okicici', payeeName: 'ABC Digital', amount: 53100, note: 'INV/2026-27/0001' };
  assertEquals(copy.upiUri(u), original.upiUri(u));
  assertEquals(copy.STATES, Object.fromEntries(INDIAN_STATES));
});
