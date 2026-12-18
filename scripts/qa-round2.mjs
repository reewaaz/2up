import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const started = Date.now();
const log = (...args) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...args);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const watchdog = setTimeout(() => {
  console.error('WATCHDOG exit');
  process.exit(2);
}, 240_000);

const browser = await chromium.launch({
  executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});
const logs = [];
async function newCtx(viewport = { width: 390, height: 844 }, storage) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-US' });
  if (storage) await ctx.addInitScript((s) => { try { sessionStorage.setItem('2up.session', s); } catch {} }, storage);
  return ctx;
}
async function hook(page, tag) {
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name) });

/* ---------------- 1. Small phone landing + invite (360x640) ---------------- */
{
  const ctx = await newCtx({ width: 360, height: 640 });
  const p = await ctx.newPage();
  await hook(p, 'small');
  await p.goto(BASE, { waitUntil: 'networkidle' });
  await sleep(900);
  await shot(p, 'r2-01-small-landing.png');
  const metrics = await p.evaluate(() => ({ sh: document.documentElement.scrollHeight, ch: window.innerHeight }));
  log('360x640 landing scrollHeight vs viewport:', metrics.sh, metrics.ch);
  await ctx.close();
}
{
  const ctx = await newCtx({ width: 390, height: 844 });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/?room=ZZZZ`, { waitUntil: 'networkidle' });
  await sleep(700);
  await shot(p, 'r2-02-invite-full.png');
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await sleep(300);
  await shot(p, 'r2-03-invite-scrolled.png');
  await ctx.close();
}

/* ------------------- 2. Two players: room + test helpers ------------------- */
const ctxA = await newCtx();
const a = await ctxA.newPage();
await hook(a, 'A');
await a.goto(BASE, { waitUntil: 'networkidle' });
await sleep(600);
await a.locator('#player-name').fill('Alexandria');
await a.getByRole('button', { name: /START A ROOM/ }).click();
await a.waitForSelector('.lobby-screen', { timeout: 8000 });
const code = (await a.locator('.room-code-big').innerText()).trim();

const ctxB = await newCtx();
const b = await ctxB.newPage();
await hook(b, 'B');
await b.goto(`${BASE}/?room=${code}`, { waitUntil: 'networkidle' });
await b.locator('#player-name').fill('Sam');
await b.getByRole('button', { name: 'JOIN', exact: true }).click();
await a.waitForSelector('.player-card-p2', { timeout: 8000 });
await sleep(400);
await shot(a, 'r2-04-lobby.png');

async function lockBoth(title) {
  await a.locator('.game-card', { hasText: title }).click();
  await sleep(250);
  await Promise.all([
    a.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
    b.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
  ]);
  await a.locator('.btn-lock').click();
  await sleep(120);
  await b.locator('.btn-lock').click();
  await sleep(300);
}

/* --------------- 3. Quick Draw: wait -> GO screenshot -> leave? --------------- */
// Start Quick Draw via a fresh room flow: we can simply test Doodle first, then Quick Draw is last game.
// Since games don't allow leaving mid-game, order matters: Doodle -> navigate to GO test via quickdraw needs another room.
// So use a second room for QuickDraw GO + reconnect test.

/* --------------- 4. Doodle fixes (word prompt) on current room --------------- */
await lockBoth('Doodle Dash');
await Promise.all([a.waitForSelector('.doodle-screen', { timeout: 8000 }), b.waitForSelector('.doodle-screen', { timeout: 8000 })]);
await sleep(400);
await shot(a, 'r2-05-doodle-choose.png');
const isADrawer = (await a.locator('.choose-card').count()) > 0;
const drawerPage = isADrawer ? a : b;
const guesserPage = isADrawer ? b : a;
await drawerPage.locator('.choose-card').first().click();
await sleep(700);
await shot(drawerPage, 'r2-06-doodle-draw-fixed.png');
await shot(guesserPage, 'r2-07-doodle-guess-fixed.png');
log('doodle topline text on drawer:', (await drawerPage.locator('.doodle-topline').innerText()).replace(/\s+/g, ' '));
await ctxA.close();
await ctxB.close();

/* ------------------- 5. New room: QuickDraw GO + reconnect ------------------- */
const ctxA2 = await newCtx();
const a2 = await ctxA2.newPage();
await hook(a2, 'A2');
await a2.goto(BASE, { waitUntil: 'networkidle' });
await sleep(600);
await a2.locator('#player-name').fill('Alex');
await a2.getByRole('button', { name: /START A ROOM/ }).click();
await a2.waitForSelector('.lobby-screen', { timeout: 8000 });
const code2 = (await a2.locator('.room-code-big').innerText()).trim();

const ctxB2 = await newCtx();
const b2 = await ctxB2.newPage();
await hook(b2, 'B2');
await b2.goto(`${BASE}/?room=${code2}`, { waitUntil: 'networkidle' });
await b2.locator('#player-name').fill('Sam');
await b2.getByRole('button', { name: 'JOIN', exact: true }).click();
await a2.waitForSelector('.player-card-p2', { timeout: 8000 });
await b2.waitForSelector('.lobby-screen', { timeout: 8000 });
await sleep(300);

async function lock(aPage, bPage, title) {
  await aPage.locator('.game-card', { hasText: title }).click();
  await sleep(250);
  await Promise.all([
    aPage.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
    bPage.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
  ]);
  await aPage.locator('.btn-lock').click();
  await sleep(120);
  await bPage.locator('.btn-lock').click();
}

await lock(a2, b2, 'Quick Draw');
await Promise.all([a2.waitForSelector('.qd-screen-wait', { timeout: 8000 }), b2.waitForSelector('.qd-screen-wait', { timeout: 8000 })]);
await a2.waitForSelector('.qd-screen-go', { timeout: 9000 });
await shot(a2, 'r2-08-qd-go.png');
// don't tap: let it time out, then test quiz reconnect in a new room (games can't be changed mid-game).
await ctxA2.close();
await ctxB2.close();

/* ---------------------- 6. Quiz header + reconnect test ---------------------- */
const ctxA3 = await newCtx();
const a3 = await ctxA3.newPage();
await hook(a3, 'A3');
await a3.goto(BASE, { waitUntil: 'networkidle' });
await sleep(600);
await a3.locator('#player-name').fill('Alex');
await a3.getByRole('button', { name: /START A ROOM/ }).click();
await a3.waitForSelector('.lobby-screen', { timeout: 8000 });
const code3 = (await a3.locator('.room-code-big').innerText()).trim();

const ctxB3 = await newCtx();
const b3 = await ctxB3.newPage();
await b3.goto(`${BASE}/?room=${code3}`, { waitUntil: 'networkidle' });
await b3.locator('#player-name').fill('Sam');
await b3.getByRole('button', { name: 'JOIN', exact: true }).click();
await a3.waitForSelector('.player-card-p2', { timeout: 8000 });
await b3.waitForSelector('.lobby-screen', { timeout: 8000 });
await sleep(300);
await lock(a3, b3, 'Quiz Clash');
await Promise.all([a3.waitForSelector('.quiz-screen', { timeout: 8000 }), b3.waitForSelector('.quiz-screen', { timeout: 8000 })]);
await sleep(400);
await shot(a3, 'r2-09-quiz-header.png');
const qBefore = (await a3.locator('.q-text').innerText()).trim();

// Save B's session, then kill B's tab
const savedSession = await b3.evaluate(() => sessionStorage.getItem('2up.session'));
await ctxB3.close();
await a3.waitForSelector('.overlay-dim', { timeout: 5000 });
await sleep(300);
await shot(a3, 'r2-10-opponent-away.png');
const awayTitle = (await a3.locator('.overlay-card h2').innerText()).trim();
const qDuring = (await a3.locator('.q-text').innerText()).trim();
const remainingDuring = await a3.locator('.mini-bar i').first().evaluate((el) => el.style.width).catch(() => '');
await sleep(1600);
const qDuring2 = (await a3.locator('.q-text').innerText()).trim();
const remainingAfter = await a3.locator('.mini-bar i').first().evaluate((el) => el.style.width).catch(() => '');
log('disconnect overlay:', awayTitle, '| question frozen:', qBefore === qDuring && qDuring === qDuring2, '| timer widths:', remainingDuring, '→', remainingAfter);

// Rejoin as B in a new context using the saved session
const ctxB3b = await newCtx({ width: 390, height: 844 }, savedSession);
const b3b = await ctxB3b.newPage();
await hook(b3b, 'B3b');
await b3b.goto(BASE, { waitUntil: 'networkidle' });
await b3b.waitForSelector('.quiz-screen', { timeout: 8000 });
await a3.waitForFunction(() => document.querySelector('.overlay-dim') === null, null, { timeout: 5000 });
await sleep(350);
await shot(a3, 'r2-11-reconnected.png');
log('reconnected: overlay gone on A; B quiz screen back; score pills:', (await a3.locator('.versus-header').innerText()).replace(/\s+/g, ' '));
// verify game resumed: wait for reveal (both answered or timeout) within 12s
const resumed = await a3.waitForSelector('.option.is-correct', { timeout: 13000 }).then(() => true).catch(() => false);
log('quiz resumed and revealed after reconnect:', resumed);

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
clearTimeout(watchdog);
await Promise.race([browser.close().catch(() => {}), sleep(1200)]);
process.exit(0);
