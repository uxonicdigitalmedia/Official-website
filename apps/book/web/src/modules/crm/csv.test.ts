import { describe, expect, it } from 'vitest';
import { applyMapping, guessMapping, parseCsv, toCsv } from './csv';

describe('csv import', () => {
  const text = '\uFEFFFull Name,Mobile Number,E-mail,Company,Remarks,Extra\nPriya,98430 21717,priya@x.test,Nila,"Wants site, ads",zz\n,,,,\nArun,,arun@x.test,,,\n';
  it('parses with headers and skips empty lines', () => {
    const p = parseCsv(text);
    expect(p.headers).toEqual(['Full Name', 'Mobile Number', 'E-mail', 'Company', 'Remarks', 'Extra']);
    expect(p.rows).toHaveLength(2);
  });
  it('guesses columns from common header names', () => {
    const m = guessMapping(['Full Name', 'Mobile Number', 'E-mail', 'Company', 'Remarks', 'Extra']);
    expect(m).toEqual({ 'Full Name': 'name', 'Mobile Number': 'phone', 'E-mail': 'email', Company: 'company_name', Remarks: 'notes', Extra: '' });
  });
  it('applies the mapping and drops unmapped/empty values', () => {
    const p = parseCsv(text);
    const rows = applyMapping(p.rows, guessMapping(p.headers));
    expect(rows[0]).toEqual({ name: 'Priya', phone: '98430 21717', email: 'priya@x.test', company_name: 'Nila', notes: 'Wants site, ads' });
    expect(rows[1]).toEqual({ name: 'Arun', email: 'arun@x.test' });
  });
});

describe('csv export', () => {
  it('quotes values and neutralises spreadsheet formulas', () => {
    const out = toCsv([{ name: '=HYPERLINK("x")', notes: 'a, b' }], ['name', 'notes']);
    expect(out.startsWith('\uFEFF')).toBe(true);
    expect(out).toContain(`"'=HYPERLINK(""x"")"`);
    expect(out).toContain('"a, b"');
  });
});
