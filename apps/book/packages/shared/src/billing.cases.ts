/** Shared GST test cases: checked against computeTotals() (unit tests) AND the database (supabase/tests/billing.test.mjs). */
export const BILLING_CASES = [
  {
    name: 'same state, two lines, 18%',
    inter: false,
    lines: [
      { quantity: 1, rate: 35000, discount_pct: 0, tax_rate: 18 },
      { quantity: 1, rate: 10000, discount_pct: 0, tax_rate: 18 },
    ],
    expect: { subtotal: 45000, discount_total: 0, taxable_total: 45000, cgst: 4050, sgst: 4050, igst: 0, round_off: 0, total: 53100 },
  },
  {
    name: 'other state → IGST',
    inter: true,
    lines: [{ quantity: 1, rate: 45000, discount_pct: 0, tax_rate: 18 }],
    expect: { subtotal: 45000, discount_total: 0, taxable_total: 45000, cgst: 0, sgst: 0, igst: 8100, round_off: 0, total: 53100 },
  },
  {
    name: 'discount, fractional qty, mixed rates, round-off',
    inter: false,
    lines: [
      { quantity: 2.5, rate: 999.99, discount_pct: 10, tax_rate: 18 },
      { quantity: 3, rate: 149.5, discount_pct: 0, tax_rate: 5 },
      { quantity: 1, rate: 1234.56, discount_pct: 12.5, tax_rate: 28 },
    ],
    // line1: gross 2499.98, disc 250.00, taxable 2249.98, cgst=sgst 202.50
    // line2: gross 448.50, taxable 448.50, cgst=sgst 11.21
    // line3: gross 1234.56, disc 154.32, taxable 1080.24, cgst=sgst 151.23
    expect: { subtotal: 4183.04, discount_total: 404.32, taxable_total: 3778.72, cgst: 364.94, sgst: 364.94, igst: 0, round_off: 0.4, total: 4509 },
  },
  {
    name: 'exempt (0%) line',
    inter: true,
    lines: [{ quantity: 4, rate: 2500, discount_pct: 0, tax_rate: 0 }],
    expect: { subtotal: 10000, discount_total: 0, taxable_total: 10000, cgst: 0, sgst: 0, igst: 0, round_off: 0, total: 10000 },
  },
] as const;
