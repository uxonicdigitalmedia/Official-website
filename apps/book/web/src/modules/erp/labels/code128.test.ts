import { describe, expect, it } from 'vitest';
import { code128B, code128Path } from './code128';

describe('code128B', () => {
  it('encodes start, data, checksum and stop', () => {
    // "PJJ123C" is the classic worked example: checksum value 55 (879 mod 103).
    const w = code128B('PJJ123C')!;
    // 1 start + 7 data + 1 check symbols × 6 modules, plus a 7-module stop = 61 widths
    expect(w.length).toBe(9 * 6 + 7);
    expect(w.slice(0, 6).join('')).toBe('211214'); // start B
    expect(w.slice(48, 54).join('')).toBe('311321'); // check value 55
    expect(w.slice(-7).join('')).toBe('2331112');
    // every symbol is 11 modules wide, stop is 13
    expect(w.reduce((a, b) => a + b, 0)).toBe(9 * 11 + 13);
  });
  it('rejects non-printable text', () => {
    expect(code128B('')).toBeNull();
    expect(code128B('தமிழ்')).toBeNull();
  });
  it('draws bars with quiet zones', () => {
    const p = code128Path('A1')!;
    expect(p.width).toBe(10 + 4 * 11 + 13 + 10);
    expect(p.d.startsWith('M10 0h2v40')).toBe(true);
  });
});
