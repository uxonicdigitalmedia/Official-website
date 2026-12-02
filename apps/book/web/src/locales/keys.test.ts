import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DB_ERROR_CODES, FEATURE_KEYS, PERMISSIONS } from '@uxonic/shared';
import en from './en.json';

const HERE = import.meta.dirname;
const SRC = join(HERE, '..');
const SHARED = join(HERE, '..', '..', '..', 'packages', 'shared', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : [];
  });
}

function has(key: string): boolean {
  const get = (k: string) => k.split('.').reduce<unknown>((o, part) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[part] : undefined), en);
  return typeof get(key) === 'string' || typeof get(`${key}_other`) === 'string';
}

describe('en.json', () => {
  it('has every static key used in code', () => {
    const used = new Set<string>();
    for (const f of [...files(SRC), ...files(SHARED)]) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/['"`]((?:common|roles|fields|validation|errors|auth|shell|banners|modules|features|home|onboarding|invite|overview|team|settings|subscription|notifications|help)\.[a-z0-9_.]+)['"`]/g)) {
        used.add(m[1]!);
      }
    }
    const perms = new Set<string>(PERMISSIONS);
    const missing = [...used].filter((k) => !k.endsWith('.') && !perms.has(k) && !has(k));
    expect(missing).toEqual([]);
  });

  it('covers every database error code and every shown feature', () => {
    for (const c of DB_ERROR_CODES) expect(has(`errors.db.${c}`), c).toBe(true);
    const shown = ['quotations', 'invoices', 'expenses', 'team_assignment', 'advanced_reports', 'multi_pipeline', 'advanced_permissions', 'export'];
    for (const f of shown) {
      expect(FEATURE_KEYS).toContain(f);
      expect(has(`features.${f}`), f).toBe(true);
    }
  });

  it('covers dynamic keys', () => {
    for (const r of ['admin', 'manager', 'employee']) expect(has(`roles.${r}`)).toBe(true);
    for (const s of ['trialing', 'active', 'past_due', 'halted', 'cancelled', 'expired']) expect(has(`subscription.status_${s}`)).toBe(true);
    for (const k of ['deactivate', 'reactivate', 'revoke', 'leave']) {
      expect(has(`team.${k}`)).toBe(true);
      expect(has(`team.confirm_${k}_title`)).toBe(true);
      expect(has(`team.confirm_${k}_body`)).toBe(true);
    }
    for (const m of ['crm', 'billing', 'erp', 'hr']) expect(has(`modules.${m}.name`)).toBe(true);
  });
});
