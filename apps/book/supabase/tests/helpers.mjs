// Database test helpers. Requires a local Postgres (superuser) at TEST_DATABASE_URL,
// e.g. postgres://postgres@127.0.0.1:54329/postgres
import pg from 'pg';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(here, '..', 'migrations');
const BASE_URL = process.env.TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:54329/postgres';

export async function createTestDb() {
  const name = 'suite_test_' + randomUUID().replace(/-/g, '').slice(0, 12);
  const admin = new pg.Client({ connectionString: BASE_URL });
  await admin.connect();
  await admin.query(`create database ${name}`);
  await admin.end();

  const url = new URL(BASE_URL);
  url.pathname = '/' + name;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  await db.query(readFileSync(join(here, 'supabase_stub.sql'), 'utf8'));
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.query(readFileSync(join(MIGRATIONS, f), 'utf8'));
    } catch (e) {
      e.message = `${f}: ${e.message}`;
      throw e;
    }
  }

  const ctx = {
    db,
    /** Connection string of this throwaway database (for tests that need extra connections). */
    url: url.toString(),
    /** Run SQL as superuser (like the service role / migrations). */
    sql: (text, params) => db.query(text, params).then((r) => r.rows),
    /**
     * Run SQL as a client: who = 'anon' | { id, email } (authenticated) | 'service'.
     * Each call is its own transaction, exactly like one PostgREST request.
     */
    as: async (who, text, params) => {
      const role = who === 'anon' ? 'anon' : who === 'service' ? 'service_role' : 'authenticated';
      const claims = typeof who === 'object' ? { sub: who.id, email: who.email, role } : { role };
      await db.query('begin');
      try {
        await db.query(`set local role ${role}`);
        await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
        const r = await db.query(text, params);
        await db.query('commit');
        return r.rows;
      } catch (e) {
        await db.query('rollback');
        throw e;
      }
    },
    /** Create an auth user (the profile is created by trigger). */
    user: async (email, fullName = email.split('@')[0]) => {
      const [u] = await ctx.sql(
        `insert into auth.users (email, raw_user_meta_data, email_confirmed_at) values ($1, $2, now()) returning id, email`,
        [email, { full_name: fullName }],
      );
      return u;
    },
    close: async () => {
      await db.end();
      const a = new pg.Client({ connectionString: BASE_URL });
      await a.connect();
      await a.query(`drop database if exists ${name} with (force)`);
      await a.end();
    },
  };
  return ctx;
}

/** Assert that a promise rejects with a Postgres error whose message or code matches. */
export async function rejects(promise, match) {
  try {
    await promise;
  } catch (e) {
    const ok = typeof match === 'string' ? e.message === match || e.code === match : match.test(e.message);
    if (!ok) throw new Error(`Expected error ${match}, got: ${e.code} ${e.message}`);
    return e;
  }
  throw new Error(`Expected error ${match}, but the query succeeded`);
}
