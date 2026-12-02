// Local demo of the app with sample data (no Supabase project needed).
// Opens a real Chrome window. Changes live only in memory until the window is closed.
// Usage: npm run demo -w web
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { SB, session, createBackend } from './fixtures.mjs';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const BASE = 'http://127.0.0.1:4173';

const preview = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1'], { stdio: 'ignore' });
const stop = () => { try { preview.kill(); } catch { /* already stopped */ } process.exit(0); };
process.on('SIGINT', stop);

for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE)).ok) break; } catch { /* starting */ }
  await new Promise((r) => setTimeout(r, 250));
}

const browser = await chromium.launch({ executablePath: CHROME, headless: false, args: ['--start-maximized'] });
const ctx = await browser.newContext({ viewport: null });
await ctx.route(`${SB}/**`, createBackend());
await ctx.addInitScript((s) => { if (!localStorage.getItem('sb-smoke-test-auth-token')) localStorage.setItem('sb-smoke-test-auth-token', s); }, JSON.stringify(session));
const page = await ctx.newPage();
await page.goto(BASE + '/abc-digital');
console.log('\nUXONIC Books demo is open in Chrome (sample data, nothing is saved).');
console.log('Close the Chrome window or press Ctrl+C here to stop.\n');
browser.on('disconnected', stop);
