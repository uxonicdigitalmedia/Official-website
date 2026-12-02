import { describe, expect, it } from 'vitest';
import { monthDays, shiftMonth, zonedIso, zonedTime } from './time';

describe('hr time helpers', () => {
  it('converts workspace-local times to UTC and back', () => {
    expect(zonedIso('2026-11-12', '09:30', 'Asia/Kolkata')).toBe('2026-11-12T04:00:00.000Z');
    expect(zonedTime('2026-11-12T04:00:00.000Z', 'Asia/Kolkata')).toBe('09:30');
    expect(zonedIso('2026-07-01', '09:00', 'Europe/London')).toBe('2026-07-01T08:00:00.000Z'); // BST
    expect(zonedTime(null, 'Asia/Kolkata')).toBe('');
  });
  it('walks months', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(monthDays('2028-02')).toHaveLength(29);
    expect(monthDays('2026-11')[0]).toBe('2026-11-01');
  });
});
