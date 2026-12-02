import { describe, expect, it } from 'vitest';
import { amountInWords, computeLine, computeTotals, documentNumber, fyLabel, isInterState, round2, upiUri } from './billing.ts';
import { BILLING_CASES } from './billing.cases.ts';

describe('GST calculation', () => {
  for (const c of BILLING_CASES) {
    it(c.name, () => {
      expect(computeTotals(c.lines.map((l) => ({ ...l })), c.inter)).toEqual(c.expect);
    });
  }
  it('rounds half away from zero like Postgres', () => {
    expect(round2(2.675)).toBe(2.68);
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
  });
  it('splits CGST/SGST equally per line', () => {
    expect(computeLine({ quantity: 1, rate: 101, discount_pct: 0, tax_rate: 5 }, false)).toMatchObject({ cgst: 2.53, sgst: 2.53, amount: 106.06 });
  });
  it('decides inter-state from seller state vs place of supply', () => {
    expect(isInterState('33', '33')).toBe(false);
    expect(isInterState('33', '29')).toBe(true);
    expect(isInterState(null, '29')).toBe(false);
  });
});

describe('numbering and words', () => {
  it('uses the Indian financial year', () => {
    expect(fyLabel('2026-11-11')).toBe('2026-27');
    expect(fyLabel('2027-03-31')).toBe('2026-27');
    expect(fyLabel('2027-04-01')).toBe('2027-28');
    expect(fyLabel('2099-05-01')).toBe('2099-00');
    expect(documentNumber('INV', '2026-27', 7)).toBe('INV/2026-27/0007');
  });
  it('writes amounts in Indian words', () => {
    expect(amountInWords(53100)).toBe('Rupees Fifty Three Thousand One Hundred Only');
    expect(amountInWords(1234567.5)).toBe('Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only');
    expect(amountInWords(25000000)).toBe('Rupees Two Crore Fifty Lakh Only');
    expect(amountInWords(0)).toBe('Rupees Zero Only');
  });
  it('builds a UPI link', () => {
    expect(upiUri({ upiId: 'abc@okicici', payeeName: 'ABC Digital', amount: 53100, note: 'INV/2026-27/0001' }))
      .toBe('upi://pay?pa=abc%40okicici&pn=ABC%20Digital&am=53100.00&cu=INR&tn=INV%2F2026-27%2F0001');
  });
});
