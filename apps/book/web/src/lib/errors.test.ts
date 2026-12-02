import { describe, expect, it } from 'vitest';
import { errorKey, safeNext } from './errors';

describe('errorKey', () => {
  it('maps database error codes', () => {
    expect(errorKey({ message: 'seat_limit_reached', code: 'P0001' })).toBe('errors.db.seat_limit_reached');
    expect(errorKey({ message: 'new row violates row-level security policy', code: '42501' })).toBe('errors.db.forbidden');
  });
  it('maps auth errors and network failures', () => {
    expect(errorKey({ code: 'invalid_credentials', message: 'x' })).toBe('errors.auth.invalid_credentials');
    expect(errorKey(new TypeError('Failed to fetch'))).toBe('errors.network');
    expect(errorKey(new Error('weird'))).toBe('errors.generic');
  });
});

describe('safeNext', () => {
  it('blocks open redirects', () => {
    expect(safeNext('/abc/team')).toBe('/abc/team');
    expect(safeNext('https://evil.com')).toBe('/');
    expect(safeNext('//evil.com')).toBe('/');
    expect(safeNext('/\\evil.com')).toBe('/');
    expect(safeNext(null, '/x')).toBe('/x');
  });
});
