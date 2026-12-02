import { describe, expect, it } from 'vitest';
import { normalizeIndianPhone, workspaceSchema, resetSchema, DEFAULT_ROLE_PERMISSIONS, PERMISSIONS } from './index.ts';

describe('normalizeIndianPhone', () => {
  it('formats Indian mobiles', () => {
    expect(normalizeIndianPhone('9843021717')).toBe('+91 98430 21717');
    expect(normalizeIndianPhone('+91 98430-21717')).toBe('+91 98430 21717');
    expect(normalizeIndianPhone('09843021717')).toBe('+91 98430 21717');
  });
  it('leaves other numbers alone', () => {
    expect(normalizeIndianPhone(' 0431 2345678 ')).toBe('0431 2345678');
  });
});

describe('workspaceSchema', () => {
  it('accepts a minimal workspace', () => {
    const r = workspaceSchema.parse({ name: 'ABC Digital', stateCode: '33' });
    expect(r).toMatchObject({ name: 'ABC Digital', stateCode: '33', timezone: 'Asia/Kolkata' });
    expect(r.gstin).toBeUndefined();
  });
  it('rejects a GSTIN from another state', () => {
    const r = workspaceSchema.safeParse({ name: 'ABC', stateCode: '33', gstin: '29ABCDE1234F1Z5' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('validation.gstin_state');
  });
  it('uppercases and accepts a valid GSTIN', () => {
    expect(workspaceSchema.parse({ name: 'ABC', stateCode: '33', gstin: '33abcde1234f1z5' }).gstin).toBe('33ABCDE1234F1Z5');
  });
});

describe('resetSchema', () => {
  it('requires matching passwords', () => {
    expect(resetSchema.safeParse({ password: 'secret123', confirm: 'secret124' }).success).toBe(false);
    expect(resetSchema.safeParse({ password: 'secret123', confirm: 'secret123' }).success).toBe(true);
  });
});

describe('role mapping', () => {
  it('admin has every permission; employee is a subset of manager', () => {
    expect([...DEFAULT_ROLE_PERMISSIONS.admin].sort()).toEqual([...PERMISSIONS].sort());
    for (const p of DEFAULT_ROLE_PERMISSIONS.employee) expect(DEFAULT_ROLE_PERMISSIONS.manager).toContain(p);
  });
});

describe('hr schemas', () => {
  it('leave: to date after from, half day only on one date', async () => {
    const { leaveRequestSchema } = await import('./hr.ts');
    const base = { employeeId: 'e', leaveTypeId: 'l', fromDate: '2030-01-17', toDate: '2030-01-17', halfDay: true };
    expect(leaveRequestSchema.safeParse(base).success).toBe(true);
    expect(leaveRequestSchema.safeParse({ ...base, toDate: '2030-01-18' }).success).toBe(false);
    expect(leaveRequestSchema.safeParse({ ...base, halfDay: false, toDate: '2030-01-16' }).success).toBe(false);
  });
  it('formats durations', async () => {
    const { formatDuration } = await import('./hr.ts');
    expect(formatDuration(465)).toBe('7h 45m');
    expect(formatDuration(40)).toBe('40m');
    expect(formatDuration(null)).toBe('—');
  });
});
