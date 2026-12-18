import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const BLOCK_B_WS = process.env.BLOCK_B_WS === '1';
const DROP_B_DRAW = process.env.DROP_B_DRAW === '1';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);
setTimeout(() => { console.error('WATCHDOG'); process.exit(2); }, 150000).unref();

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});

async function mk(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('websocket', (ws) => {
    log(`[${tag}] WS open`, ws.url().slice(0, 70));
    ws.on('close', () => log(`[${tag}] WS CLOSE`, ws.url().slice(0, 70)));
  });
  page.on('console', (m) => { if (m.type() === 'error') log(`[${tag}] console error`, m.text().slice(0, 140)); });
  page.on('pageerror', (e) => log(`[${tag}] pageerror`, e.message));
  return { ctx, page };
}

const A = await mk('A');
const B = await mk('B');

let droppedDrawMsgs = 0;
if (DROP_B_DRAW) {
  await B.page.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((msg) => server.send(msg));
    server.onMessage((msg) => {
      const text = typeof msg === 'string' ? msg : Buffer.from(msg).toString('utf8');
      if (text.includes('doodle:draw')) {
        droppedDrawMsgs++;
        return; // simulate a lossy link dropping all live stroke chunks
      }
      ws.send(msg);
    });
  });
}
if (BLOCK_B_WS) {
  await B.page.routeWebSocket(/socket\.io/, (ws) => {
    log('[B] blocking websocket upgrade -> should stay on polling');
    ws.close();
  });
}

await A.page.goto(BASE, { waitUntil: 'domcontentloaded' });
await A.page.waitForSelector('.settings .icon-btn', { timeout: 40000 });
await sleep(900);
await A.page.locator('#player-name').fill('Drawer');
await A.page.getByRole('button', { name: /START A ROOM/ }).click();
await A.page.waitForSelector('.lobby-screen', { timeout: 15000 });
const code = (await A.page.locator('.room-code-big').innerText()).trim();

await B.page.goto(`${BASE}/?room=${code}`, { waitUntil: 'domcontentloaded' });
await B.page.waitForSelector('.invite-banner', { timeout: 20000 });
await B.page.locator('#player-name').fill('Guesser');
await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
await A.page.waitForSelector('.player-card-p2', { timeout: 15000 });
await B.page.waitForSelector('.lobby-screen', { timeout: 15000 });
await sleep(400);

await A.page.locator('.game-card', { hasText: 'Doodle Dash' }).click();
await Promise.all([
  A.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 8000 }),
  B.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 8000 }),
]);
await A.page.locator('.btn-lock').click();
await sleep(120);
await B.page.locator('.btn-lock').click();
await Promise.all([
  A.page.waitForSelector('.doodle-screen', { timeout: 15000 }),
  B.page.waitForSelector('.doodle-screen', { timeout: 15000 }),
]);

const cdp = new Map();
async function cdpFor(role) {
  if (!cdp.has(role)) cdp.set(role, await role.ctx.newCDPSession(role.page));
  return cdp.get(role);
}

async function pixelCount(page) {
  return page.evaluate(() => {
    const c = document.querySelector('.draw-canvas');
    if (!c) return -1;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) n++;
    return n;
  });
}

const drawPoints = [
  [0.25, 0.35], [0.34, 0.28], [0.45, 0.3], [0.56, 0.4], [0.58, 0.55], [0.46, 0.63], [0.32, 0.56], [0.4, 0.45],
];

let allPass = true;
for (const roundLabel of ['round-1', 'round-2']) {
  // Wait for draw phase, clicking a word if this side has to choose
  let drawer = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    for (const [tag, role] of [['A', A], ['B', B]]) {
      if ((await role.page.locator('.choose-card').count()) > 0) {
        const tClick = Date.now();
        await role.page.locator('.choose-card').first().click({ timeout: 5000 })
          .then(() => log(`${roundLabel}: clicked choose on ${tag} in ${Date.now() - tClick}ms`))
          .catch((err) => log(`${roundLabel}: choose click ${tag} FAILED after ${Date.now() - tClick}ms: ${String(err.message).split('\n')[0]}`));
        await sleep(250);
      }
    }
    const aDrawing = (await A.page.locator('.draw-canvas.is-drawing').count()) > 0;
    const bDrawing = (await B.page.locator('.draw-canvas.is-drawing').count()) > 0;
    if (aDrawing || bDrawing) {
      drawer = aDrawing ? A : B;
      break;
    }
    await sleep(120);
  }
  if (!drawer) {
    for (const [tag, role] of [['A', A], ['B', B]]) {
      const diag = await role.page.evaluate(() => ({
        screen: [...document.querySelectorAll('.screen')].map((e) => e.className).join(' | '),
        center: document.querySelector('.versus-center')?.textContent?.replace(/\s+/g, ' ').slice(0, 40) || null,
        heading: document.querySelector('.doodle-h2')?.textContent || null,
        choose: document.querySelectorAll('.choose-card').length,
        reveal: !!document.querySelector('.reveal-card'),
        canvas: !!document.querySelector('.draw-canvas'),
        overlay: document.querySelector('.overlay-dim')?.textContent?.replace(/\s+/g, ' ').slice(0, 80) || null,
        toast: document.querySelector('.toast')?.textContent || null,
      }));
      log(`STUCK ${tag}:`, JSON.stringify(diag));
      await role.page.screenshot({ path: path.join(SHOTS, `doodle-stuck-${tag}.png`) }).catch(() => {});
    }
    throw new Error('never reached draw phase for ' + roundLabel);
  }
  const guesser = drawer === A ? B : A;
  log(`${roundLabel}: drawer = ${drawer === A ? 'A (host)' : 'B (guest)'}`);
  await sleep(250);

  const box = await drawer.page.locator('.draw-canvas').boundingBox();
  const cdpClient = await cdpFor(drawer);
  const toXY = ([fx, fy]) => ({ x: box.x + box.width * fx, y: box.y + box.height * fy, id: 1 });
  await cdpClient.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [toXY(drawPoints[0])] });
  for (const pt of drawPoints.slice(1)) {
    await cdpClient.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [toXY(pt)] });
    await sleep(35);
  }
  await cdpClient.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(900);

  const [drawerPx, guesserPx] = await Promise.all([pixelCount(drawer.page), pixelCount(guesser.page)]);
  const pass = guesserPx > 100;
  allPass = allPass && pass;
  if (DROP_B_DRAW) log('[B] live doodle:draw messages dropped so far:', droppedDrawMsgs);
  log(`${roundLabel}: non-white px -> drawer ${drawerPx}, guesser ${guesserPx} -> ${pass ? 'PASS' : 'FAIL'}`);
  await guesser.page.screenshot({ path: path.join(SHOTS, `sync-${roundLabel}-guesser-${process.env.TAG || 'local'}.png`) });
  await drawer.page.screenshot({ path: path.join(SHOTS, `sync-${roundLabel}-drawer-${process.env.TAG || 'local'}.png`) });

  // Solve the word and verify reveal
  const word = (await drawer.page.locator('.word-chip').innerText()).trim().toLowerCase();
  await guesser.page.locator('.guess-input').fill(word);
  await guesser.page.locator('.guess-send').click();
  await guesser.page.waitForSelector('.reveal-card', { timeout: 4000 });
  log(`${roundLabel}: solved "${word}", reveal visible`);
  // wait for reveal to clear before the next round starts drawing
  await guesser.page.waitForSelector('.reveal-card', { state: 'detached', timeout: 8000 }).catch(() => {});
}

log('RESULT:', allPass ? 'PASS art visible on guesser in both directions' : 'FAIL art missing on guesser');
await Promise.race([browser.close().catch(() => {}), sleep(1000)]);
process.exit(0);
