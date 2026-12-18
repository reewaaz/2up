import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const started = Date.now();
const log = (...args) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('WATCHDOG exit'); process.exit(2); }, 120_000).unref();

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});
const logs = [];
async function mk(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
  return page;
}

const a = await mk('A');
const b = await mk('B');
await a.goto(BASE, { waitUntil: 'networkidle' });
await a.waitForTimeout(700);

// Settings popover
await a.locator('.settings .icon-btn').click();
await a.waitForSelector('.settings-pop');
log('settings rows:', (await a.locator('.settings-row').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | '));
await a.locator('.settings-row .toggle').nth(0).click();
await a.locator('.settings-row .toggle').nth(1).click();
await a.locator('.settings-row .toggle').nth(0).click();
await a.locator('.settings-row .toggle').nth(1).click();
await a.keyboard.press('Escape');
await a.mouse.click(10, 300);

await a.locator('#player-name').fill('Riwaj');
await a.getByRole('button', { name: /START A ROOM/ }).click();
await a.waitForSelector('.lobby-screen', { timeout: 8000 });
const code = (await a.locator('.room-code-big').innerText()).trim();
await b.goto(`${BASE}/?room=${code}`, { waitUntil: 'networkidle' });
await b.locator('#player-name').fill('Sam');
await b.getByRole('button', { name: 'JOIN', exact: true }).click();
await a.waitForSelector('.player-card-p2', { timeout: 8000 });
await b.waitForSelector('.lobby-screen', { timeout: 8000 });
await sleep(300);

// Tap Battle
await a.locator('.game-card', { hasText: 'Tap Battle' }).click();
await Promise.all([
  a.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
  b.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
]);
await a.locator('.btn-lock').click();
await sleep(120);
await b.locator('.btn-lock').click();
await Promise.all([a.waitForSelector('.tap-screen', { timeout: 8000 }), b.waitForSelector('.tap-screen', { timeout: 8000 })]);
log('tap game started');

const t0 = Date.now();
let finished = false;
while (Date.now() - t0 < 45000) {
  if (await a.locator('.winner-screen').count()) { finished = true; break; }
  const live = await a.locator('.tap-arena.tap-phase-tap').count();
  if (live) {
    for (let i = 0; i < 36; i++) await a.mouse.click(195, 420);
    for (let i = 0; i < 4; i++) await b.mouse.click(195, 420);
    await a.waitForSelector('.tap-arena.tap-phase-result', { timeout: 9000 }).catch(() => {});
    await sleep(300);
    continue;
  }
  await sleep(90);
}
if (!finished) throw new Error('Tap Battle did not finish');
await sleep(700);
log('winner title A:', (await a.locator('.winner-title').innerText()).replace(/\s+/g, ' '), '| series:', (await a.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));
await a.screenshot({ path: path.join(SHOTS, 'final-tap-winner.png') });

// Rematch vote from both -> countdown
await b.locator('.winner-actions .btn-acid').click();
await a.waitForSelector('.rival-wants', { timeout: 4000 });
await a.locator('.winner-actions .btn-acid').click();
await Promise.all([a.waitForSelector('.countdown-screen', { timeout: 5000 }), b.waitForSelector('.countdown-screen', { timeout: 5000 })]);
log('rematch countdown ok');

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1000)]);
process.exit(0);
