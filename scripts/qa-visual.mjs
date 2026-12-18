import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });

setTimeout(() => {
  console.error('WATCHDOG: script exceeded 110s, forcing exit');
  process.exit(2);
}, 110_000).unref();

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});

const logs = [];
function hook(page, tag) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
}

const ctxA = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  hasTouch: true,
  isMobile: true,
  locale: 'en-US',
});
const a = await ctxA.newPage();
hook(a, 'A');
await a.goto(BASE, { waitUntil: 'networkidle' });
await a.waitForTimeout(1800);
await a.screenshot({ path: path.join(SHOTS, '01-landing.png') });

// Desktop landing
const ctxD = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const d = await ctxD.newPage();
hook(d, 'D');
await d.goto(BASE, { waitUntil: 'networkidle' });
await d.waitForTimeout(1400);
await d.screenshot({ path: path.join(SHOTS, '02-landing-desktop.png') });
await ctxD.close();

// Create a room as Alex
await a.locator('#player-name').fill('Alex');
await a.getByRole('button', { name: /START A ROOM/ }).click();
await a.waitForSelector('.lobby-screen', { timeout: 8000 });
await a.waitForTimeout(500);
await a.screenshot({ path: path.join(SHOTS, '03-lobby-solo.png') });
const code = (await a.locator('.room-code-big').innerText()).trim();
console.log('room code:', code);

// Second phone joins through the invite link
const ctxB = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  hasTouch: true,
  isMobile: true,
  locale: 'en-US',
});
const b = await ctxB.newPage();
hook(b, 'B');
await b.goto(`${BASE}/?room=${code}`, { waitUntil: 'networkidle' });
await b.waitForTimeout(900);
await b.screenshot({ path: path.join(SHOTS, '04-invite.png') });
await b.locator('#player-name').fill('Sam');
await b.getByRole('button', { name: 'JOIN', exact: true }).click();
await b.waitForSelector('.lobby-screen', { timeout: 8000 });
await a.waitForSelector('.player-card-p2', { timeout: 8000 });
await a.waitForTimeout(700);
await a.screenshot({ path: path.join(SHOTS, '05-lobby-host.png') });
await b.screenshot({ path: path.join(SHOTS, '06-lobby-guest.png') });

console.log('LOGS:', logs.length ? '\n' + logs.join('\n') : 'none');

await browser.close().catch(() => {});
process.exit(0);
