import { describe, expect, it } from 'vitest';
import { daysUntil, formatDate, formatINR, formatPaise, initials } from './format';

describe('format', () => {
  it('uses Indian digit grouping', () => {
    expect(formatINR(100000)).toBe('₹1,00,000.00');
    expect(formatINR(1234567.5)).toBe('₹12,34,567.50');
    expect(formatPaise(79900)).toBe('₹799');
    expect(formatPaise(1499000)).toBe('₹14,990');
  });
  it('formats dates as DD MMM YYYY in IST', () => {
    expect(formatDate('2026-11-10T20:00:00Z')).toBe('11 Nov 2026'); // 01:30 IST next day
    expect(formatDate(null)).toBe('—');
  });
  it('counts days left, never negative', () => {
    const now = new Date('2026-11-10T00:00:00Z');
    expect(daysUntil('2026-11-24T00:00:00Z', now)).toBe(14);
    expect(daysUntil('2026-11-01T00:00:00Z', now)).toBe(0);
  });
  it('makes initials', () => {
    expect(initials('Arun Kumar')).toBe('AK');
    expect(initials('  ')).toBe('?');
  });
});
