import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('WATCHDOG exit'); process.exit(2); }, 300_000).unref();

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});
const logs = [];
async function mk(tag) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name) });

const A = await mk('A');
const B = await mk('B');
await A.page.goto(BASE, { waitUntil: 'domcontentloaded' });
await A.page.waitForSelector('.settings .icon-btn', { timeout: 40000 });
await sleep(600);
const gameCards = await A.page.locator('.game-card').count();
log('game cards in lobby (landing?):', gameCards);

await A.page.locator('#player-name').fill('Alex');
await A.page.getByRole('button', { name: /START A ROOM/ }).click();
await A.page.waitForSelector('.lobby-screen', { timeout: 12000 });
const code = (await A.page.locator('.room-code-big').innerText()).trim();
log('room:', code, '| game cards:', await A.page.locator('.game-card').count(), '| random btn:', await A.page.locator('.random-btn').count());

await B.page.goto(`${BASE}/?room=${code}`, { waitUntil: 'domcontentloaded' });
await B.page.waitForSelector('.invite-banner', { timeout: 20000 });
await B.page.locator('#player-name').fill('Sam');
await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
await A.page.waitForSelector('.player-card-p2', { timeout: 15000 });
await B.page.waitForSelector('.lobby-screen', { timeout: 15000 });
await sleep(400);
log('both in lobby; header hint on guest:', (await B.page.locator('.section-hint').innerText()).trim());

async function startGame(title, readyShot) {
  await A.page.locator('.game-card', { hasText: title }).click();
  await A.page.waitForFunction((t) => document.querySelector('.game-card.is-selected .game-title')?.textContent?.includes(t), title, { timeout: 6000 });
  await Promise.all([
    A.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 6000 }),
    B.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 6000 }),
  ]);
  await A.page.locator('.btn-lock').click();
  await sleep(120);
  await B.page.locator('.btn-lock').click();
  if (readyShot) {
    await A.page.waitForSelector('.countdown-screen', { timeout: 8000 });
    await sleep(300);
  }
}

async function backToLobby(via, other) {
  await via.page.locator('.winner-actions .btn-outline-light').click();
  await Promise.all([
    via.page.waitForSelector('.lobby-screen', { timeout: 8000 }),
    other.page.waitForSelector('.lobby-screen', { timeout: 8000 }),
  ]);
  await sleep(350);
}

/* ============================ 1. SURPRISE ME ============================ */
await A.page.locator('.random-btn').click();
await sleep(500);
const randomPick = await A.page.locator('.game-card.is-selected .game-title').innerText().catch(() => 'NONE');
log('SURPRISE ME selected:', randomPick);
if (!randomPick || randomPick === 'NONE') throw new Error('Surprise Me did not select a game');

/* ============================= 2. MIND MATCH ============================= */
await startGame('Mind Match', true);
await Promise.all([A.page.waitForSelector('.mind-screen', { timeout: 12000 }), B.page.waitForSelector('.mind-screen', { timeout: 12000 })]);
await sleep(450);
await shot(A.page, 'ng-01-mind-question.png');
await shot(B.page, 'ng-01b-mind-question-b.png');
{
  const roles = [await A.page.locator('.mind-rolebar').innerText(), await B.page.locator('.mind-rolebar').innerText()];
  log('mind roles:', roles.map((r) => r.replace(/\s+/g, ' ')).join(' | '));
  let revealShot = false;
  const start = Date.now();
  while (Date.now() - start < 70000) {
    if (await A.page.locator('.winner-screen').count()) break;
    for (const role of [A, B]) {
      const canAnswer = await role.page.evaluate(() => {
        const b = document.querySelector('.mind-option');
        return !!b && !b.disabled;
      });
      if (canAnswer) {
        const idx = Math.floor(Math.random() * 4);
        await role.page.locator(`.mind-option[data-option="${idx}"]`).click({ timeout: 2000 }).catch(() => {});
      }
    }
    if (!revealShot && (await A.page.locator('.mind-option.is-match, .mind-option.is-pickwin').count()) > 0) {
      await sleep(380);
      await shot(A.page, 'ng-02-mind-reveal.png');
      revealShot = true;
    }
    await sleep(180);
  }
  await sleep(800);
  log('MIND winner:', (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' '), '| series:', (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));
  await shot(A.page, 'ng-03-mind-winner.png');
  await backToLobby(A, B);
}

/* ============================= 3. COLOR ECHO ============================= */
await A.page.evaluate(() => {
  window.__echo = { seq: [], last: null, watching: false, ready: false };
  const tick = () => {
    const show = !!document.querySelector('.echo-board.echo-phase-show');
    const input = !!document.querySelector('.echo-board.echo-phase-input');
    if (show) {
      if (!window.__echo.watching) {
        window.__echo.watching = true;
        window.__echo.seq = [];
        window.__echo.last = null;
        window.__echo.ready = false;
      }
      const lit = document.querySelector('.echo-pad.is-lit');
      if (lit) {
        const pad = Number(lit.getAttribute('data-pad'));
        if (pad !== window.__echo.last) {
          window.__echo.seq.push(pad);
          window.__echo.last = pad;
        }
      } else {
        window.__echo.last = null;
      }
    } else {
      window.__echo.watching = false;
      if (input) window.__echo.ready = true;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
await B.page.evaluate(() => {
  window.__echoB = { count: 0 };
  const tick = () => {
    const lit = document.querySelector('.echo-pad.is-lit');
    if (lit) window.__echoB.count += 1;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

await startGame('Color Echo', false);
await Promise.all([A.page.waitForSelector('.echo-screen', { timeout: 12000 }), B.page.waitForSelector('.echo-screen', { timeout: 12000 })]);
await sleep(350);
await shot(A.page, 'ng-04-echo-show.png');
{
  const start = Date.now();
  let roundsPlayed = 0;
  let resultShot = false;
  let lastRoundKey = '';
  while (Date.now() - start < 70000) {
    if (await A.page.locator('.winner-screen').count()) break;
    const st = await A.page.evaluate(() => ({
      ready: window.__echo.ready,
      seq: [...window.__echo.seq],
      phase: document.querySelector('.echo-board')?.className || '',
      result: !!document.querySelector('.echo-result-card'),
      round: document.querySelector('.versus-center-top')?.textContent || '',
    }));
    if (st.ready && st.seq.length >= 3) {
      await A.page.evaluate(() => { window.__echo.ready = false; });
      roundsPlayed += 1;
      log(`echo round ${roundsPlayed}: learned sequence [${st.seq.join(',')}] (len ${st.seq.length}); tapping`);
      for (const pad of st.seq) {
        await A.page.locator(`.echo-pad[data-pad="${pad}"]`).dispatchEvent('pointerdown', { pointerType: 'touch', button: 0, bubbles: true });
        await sleep(55);
      }
      await A.page.waitForSelector('.echo-result-card', { timeout: 5000 }).catch(() => {});
      await sleep(350);
      if (!resultShot) {
        await shot(A.page, 'ng-05-echo-result.png');
        resultShot = true;
      }
      // wait for the result to clear into the next level or winner
      await A.page.waitForFunction(() => !document.querySelector('.echo-result-card') || !!document.querySelector('.winner-screen'), null, { timeout: 9000 }).catch(() => {});
      continue;
    }
    if (st.result && lastRoundKey !== st.round) lastRoundKey = st.round;
    await sleep(80);
  }
  await sleep(700);
  const bLit = await B.page.evaluate(() => window.__echoB.count);
  log('echo rounds tapped by A:', roundsPlayed, '| B saw lit-pad frames:', bLit);
  if (roundsPlayed < 3) throw new Error('Color Echo did not play 3 winning rounds');
  log('ECHO winner:', (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' '), '| series:', (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));
  await shot(A.page, 'ng-06-echo-winner.png');
  await backToLobby(B, A);
}

/* ============================== 4. GRID GRAB ============================== */
await startGame('Grid Grab', false);
await Promise.all([A.page.waitForSelector('.grid-screen', { timeout: 12000 }), B.page.waitForSelector('.grid-screen', { timeout: 12000 })]);
await sleep(400);
await shot(A.page, 'ng-07-grid-play.png');
{
  const start = Date.now();
  let aIdx = 0;
  let bIdx = 0;
  let resultShot = false;
  const aTargets = [0, 1, 2, 0, 1, 2, 0, 1, 2];
  const bTargets = [12, 11, 10, 15, 14, 13, 8, 9, 12];
  while (Date.now() - start < 65000) {
    if (await A.page.locator('.winner-screen').count()) break;
    const resultVisible = await A.page.locator('.grid-result-card').count();
    if (resultVisible) {
      if (!resultShot) {
        await sleep(300);
        await shot(A.page, 'ng-08-grid-result.png');
        resultShot = true;
      }
      await A.page.waitForFunction(() => !document.querySelector('.grid-result-card') || !!document.querySelector('.winner-screen'), null, { timeout: 8000 }).catch(() => {});
      continue;
    }
    const [aTurn, bTurn] = await Promise.all([
      A.page.evaluate(() => document.querySelector('.grid-board')?.getAttribute('data-you-turn') === '1'),
      B.page.evaluate(() => document.querySelector('.grid-board')?.getAttribute('data-you-turn') === '1'),
    ]);
    if (aTurn) {
      const target = aTargets[aIdx % aTargets.length];
      const cell = A.page.locator(`.grid-cell[data-index="${target}"]`);
      if ((await cell.getAttribute('data-owner')) === '0') {
        await cell.click({ timeout: 1500 }).catch(() => {});
        aIdx++;
      } else aIdx++;
      await sleep(120);
    } else if (bTurn) {
      const target = bTargets[bIdx % bTargets.length];
      const cell = B.page.locator(`.grid-cell[data-index="${target}"]`);
      if ((await cell.getAttribute('data-owner')) === '0') {
        await cell.click({ timeout: 1500 }).catch(() => {});
        bIdx++;
      } else bIdx++;
      await sleep(120);
    } else {
      await sleep(80);
    }
  }
  await sleep(700);
  log('GRID winner:', (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' '), '| series:', (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));
  await shot(A.page, 'ng-09-grid-winner.png');
  await backToLobby(A, B);
}

/* =============================== 5. SHOWDOWN =============================== */
await startGame('Showdown', false);
await Promise.all([A.page.waitForSelector('.rps-screen', { timeout: 12000 }), B.page.waitForSelector('.rps-screen', { timeout: 12000 })]);
await sleep(400);
await shot(A.page, 'ng-10-rps-choose.png');
{
  // Round 1 tie (both rock), then A wins three straight
  const plan = [
    ['rock', 'rock'],
    ['paper', 'rock'],
    ['rock', 'scissors'],
    ['scissors', 'paper'],
  ];
  let revealShot = false;
  for (let r = 0; r < plan.length; r++) {
    const [aHand, bHand] = plan[r];
    await A.page.waitForSelector('.rps-phase-choose', { timeout: 9000 });
    await sleep(250);
    await Promise.all([
      A.page.locator(`.rps-hand[data-hand="${aHand}"]`).click({ timeout: 3000 }),
      B.page.locator(`.rps-hand[data-hand="${bHand}"]`).click({ timeout: 3000 }),
    ]);
    await A.page.waitForSelector('.rps-phase-reveal', { timeout: 5000 });
    await sleep(450);
    if (!revealShot) {
      await shot(A.page, 'ng-11-rps-tie.png');
    }
    const outcome = (await A.page.locator('.rps-outcome').innerText()).replace(/\s+/g, ' ').slice(0, 90);
    log(`rps round ${r + 1} (${aHand} vs ${bHand}):`, outcome);
    if (r === 1) {
      await shot(A.page, 'ng-12-rps-win.png');
      revealShot = true;
    }
    if (r < plan.length - 1) {
      await A.page.waitForFunction(() => !!document.querySelector('.rps-phase-choose') || !!document.querySelector('.winner-screen'), null, { timeout: 8000 }).catch(() => {});
    }
  }
  await A.page.waitForFunction(() => !!document.querySelector('.winner-screen'), null, { timeout: 9000 });
  await sleep(750);
  log('RPS winner:', (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' '), '| series:', (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));
  await shot(A.page, 'ng-13-rps-winner.png');
}

/* ===================== 6. SERIES CHAMPION BADGE ===================== */
const champ = await A.page.locator('.series-champion').innerText().catch(() => 'NONE');
log('series champion badge on Winner:', champ.replace(/\s+/g, ' '));
log('series total after 4 new games:', (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' '));

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1200)]);
process.exit(0);
