import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const started = Date.now();
const log = (...args) => console.log(`[${((Date.now() - started) / 1000).toFixed(1)}s]`, ...args);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const watchdog = setTimeout(() => {
  console.error('WATCHDOG: e2e exceeded 420s, forcing exit');
  process.exit(2);
}, 420_000);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: ['--no-first-run', '--disable-background-networking', '--mute-audio'],
});

const logs = [];
async function makePage(tag) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    locale: 'en-US',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
  return page;
}

const shot = async (page, name) => {
  await page.screenshot({ path: path.join(SHOTS, name) });
};
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => '')).trim();

const a = await makePage('A');
const b = await makePage('B');

/* ------------------------------ Landing ------------------------------ */
await a.goto(BASE, { waitUntil: 'networkidle' });
await a.waitForTimeout(900);
await shot(a, '01-landing.png');
await a.locator('#player-name').fill('Alex');
await a.getByRole('button', { name: /START A ROOM/ }).click();
await a.waitForSelector('.lobby-screen', { timeout: 8000 });
const code = (await a.locator('.room-code-big').innerText()).trim();
log('room created:', code);

await b.goto(`${BASE}/?room=${code}`, { waitUntil: 'networkidle' });
await b.waitForSelector('.invite-banner', { timeout: 5000 });
await shot(b, '04-invite.png');
await b.locator('#player-name').fill('Sam');
await b.getByRole('button', { name: 'JOIN', exact: true }).click();
await a.waitForSelector('.player-card-p2', { timeout: 8000 });
await b.waitForSelector('.lobby-screen', { timeout: 8000 });
await sleep(500);
await shot(a, '05-lobby-host.png');
await shot(b, '06-lobby-guest.png');
log('both in lobby:', (await text(a, '.matchup')).replace(/\s+/g, ' ').slice(0, 80));

/* --------------------------- Rejoin on refresh --------------------------- */
await b.reload({ waitUntil: 'networkidle' });
await b.waitForSelector('.lobby-screen', { timeout: 8000 });
await b.waitForFunction(() => document.querySelectorAll('.player-card').length === 2, null, { timeout: 8000 });
await sleep(300);
await a.waitForFunction(() => !!document.querySelector('.player-card-p2 .tag-ready, .player-card-p2') && document.querySelector('.player-status') !== null, null, { timeout: 5000 });
const bConnected = await b.evaluate(() => document.querySelector('.player-card.is-offline') === null);
log('rejoin after reload ok, no offline card:', bConnected);

async function startGame(title) {
  await a.locator('.game-card', { hasText: title }).click();
  await a.waitForFunction(
    (t) => document.querySelector('.game-card.is-selected .game-title')?.textContent?.includes(t),
    title,
    { timeout: 5000 },
  );
  await b.waitForFunction(
    (t) => document.querySelector('.game-card.is-selected .game-title')?.textContent?.includes(t),
    title,
    { timeout: 5000 },
  );
  await Promise.all([
    a.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
    b.waitForSelector('.btn-lock:not([disabled])', { timeout: 5000 }),
  ]);
  await a.locator('.btn-lock').click();
  await sleep(120);
  await b.locator('.btn-lock').click();
  log('locked in:', title);
  await a.waitForSelector('.countdown-screen', { timeout: 6000 });
  await sleep(350);
  await shot(a, '09-countdown.png');
}

async function backToLobby(viaPage, otherPage) {
  await viaPage.locator('.winner-actions .btn-outline-light').click();
  await Promise.all([
    viaPage.waitForSelector('.lobby-screen', { timeout: 6000 }),
    otherPage.waitForSelector('.lobby-screen', { timeout: 6000 }),
  ]);
  await sleep(300);
}

/* ================================ QUIZ ================================ */
await startGame('Quiz Clash');
await Promise.all([
  a.waitForSelector('.quiz-screen', { timeout: 8000 }),
  b.waitForSelector('.quiz-screen', { timeout: 8000 }),
]);
await sleep(500);
await shot(a, '10-quiz-question.png');
await shot(b, '10b-quiz-question-b.png');

let quizRevealShot = false;
let quizDone = false;
const quizStart = Date.now();
while (Date.now() - quizStart < 65000) {
  if (await a.locator('.winner-screen').count()) {
    quizDone = true;
    break;
  }
  for (const p of [a, b]) {
    const canClick = await p.evaluate(() => {
      const btn = document.querySelector('.option');
      return !!btn && !btn.disabled;
    });
    if (canClick) await p.locator('.option').first().click({ timeout: 1500 }).catch(() => {});
  }
  if (!quizRevealShot && (await a.locator('.option.is-correct').count())) {
    await sleep(380);
    await shot(a, '11-quiz-reveal.png');
    quizRevealShot = true;
  }
  await sleep(220);
}
if (!quizDone) throw new Error('Quiz did not finish in time');
await sleep(900);
log('QUIZ winner A:', (await text(a, '.winner-title')).replace(/\s+/g, ' '), '| series:', (await text(a, '.series-strip-val')).replace(/\s+/g, ' '));
await shot(a, '12-quiz-winner-a.png');
await shot(b, '12b-quiz-winner-b.png');
await backToLobby(b, a);

/* =============================== DOODLE =============================== */
await startGame('Doodle Dash');
await Promise.all([
  a.waitForSelector('.doodle-screen', { timeout: 8000 }),
  b.waitForSelector('.doodle-screen', { timeout: 8000 }),
]);
await sleep(500);
await shot(a, '20-doodle-choose.png');
await shot(b, '20b-doodle-wait.png');

const doodleProbe = (page) =>
  page.evaluate(() => ({
    winner: !!document.querySelector('.winner-screen'),
    choose: !!document.querySelector('.choose-card'),
    draw: !!document.querySelector('.draw-canvas.is-drawing'),
    reveal: !!document.querySelector('.reveal-card'),
    guessInput: !!document.querySelector('.guess-input'),
    word: document.querySelector('.word-chip')?.textContent?.trim() || null,
  }));

let doodleRevealShot = false;
let doodleDrawShot = false;
let wrongGuessDone = false;
let drewRoundKey = '';
let handledWord = '';
let doodleDone = false;
const doodleStart = Date.now();
while (Date.now() - doodleStart < 100000) {
  const [sa, sb] = await Promise.all([doodleProbe(a), doodleProbe(b)]);
  if (sa.winner || sb.winner) {
    doodleDone = true;
    break;
  }
  if (sa.reveal || sb.reveal) {
    if (!doodleRevealShot) {
      await sleep(320);
      await shot(a, '22-doodle-reveal.png');
      await shot(b, '22b-doodle-reveal-b.png');
      doodleRevealShot = true;
    }
    handledWord = '';
    await sleep(200);
    continue;
  }
  // Drawer picks a word
  for (const p of [a, b]) {
    const choose = p === a ? sa.choose : sb.choose;
    if (choose) {
      await p.locator('.choose-card').first().click({ timeout: 1500 }).catch(() => {});
      await sleep(160);
    }
  }
  const drawer = sa.draw && sa.word ? { page: a, word: sa.word } : sb.draw && sb.word ? { page: b, word: sb.word } : null;
  if (!drawer) {
    await sleep(150);
    continue;
  }
  const guesser = drawer.page === a ? b : a;
  const gs = drawer.page === a ? sb : sa;

  if (!doodleDrawShot) {
    await sleep(200);
    await shot(drawer.page, '21-doodle-draw.png');
    await shot(guesser, '21b-doodle-guesser.png');
    doodleDrawShot = true;
  }

  // Draw one stroke with the mouse and verify it appears on the guesser's canvas
  if (drewRoundKey !== drawer.word) {
    drewRoundKey = drawer.word;
    const box = await drawer.page.locator('.draw-canvas').boundingBox();
    if (box) {
      await drawer.page.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.36);
      await drawer.page.mouse.down();
      for (const [fx, fy] of [
        [0.36, 0.28],
        [0.48, 0.3],
        [0.62, 0.4],
        [0.6, 0.58],
        [0.44, 0.66],
        [0.3, 0.54],
        [0.38, 0.42],
      ]) {
        await drawer.page.mouse.move(box.x + box.width * fx, box.y + box.height * fy, { steps: 4 });
      }
      await drawer.page.mouse.up();
      await sleep(500);
      const painted = await guesser.evaluate(() => {
        const c = document.querySelector('.draw-canvas');
        if (!c) return -1;
        const ctx = c.getContext('2d');
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) {
            n++;
            if (n > 150) break;
          }
        }
        return n;
      });
      log('doodle stroke synced to guesser (non-white px sample):', painted, '| word:', drawer.word);
      if (painted < 50) throw new Error('Remote drawing did not sync to the guesser');
    }
  }

  if (gs.guessInput) {
    if (!wrongGuessDone) {
      wrongGuessDone = true;
      await guesser.locator('.guess-input').fill('zzzz');
      await guesser.locator('.guess-send').click();
      await sleep(420);
      const feed = (await text(drawer.page, '.guess-feed')).replace(/\s+/g, ' ');
      log('wrong guess feed on drawer:', feed.slice(0, 60));
      await shot(drawer.page, '21c-doodle-feed.png');
    } else if (handledWord !== drawer.word) {
      handledWord = drawer.word;
      await guesser.locator('.guess-input').fill(drawer.word.toLowerCase());
      await guesser.locator('.guess-send').click();
      await sleep(300);
    }
  }
  await sleep(150);
}
if (!doodleDone) throw new Error('Doodle Dash did not finish in time');
await sleep(900);
log('DOODLE winner A:', (await text(a, '.winner-title')).replace(/\s+/g, ' '), '| series:', (await text(a, '.series-strip-val')).replace(/\s+/g, ' '));
await shot(a, '23-doodle-winner-a.png');
await shot(b, '23b-doodle-winner-b.png');
await backToLobby(a, b);

/* ============================== TAP BATTLE ============================== */
await startGame('Tap Battle');
await Promise.all([
  a.waitForSelector('.tap-screen', { timeout: 8000 }),
  b.waitForSelector('.tap-screen', { timeout: 8000 }),
]);
await sleep(250);
await shot(a, '30-tap-ready.png');

let tapLiveShot = false;
let tapResultShot = false;
let tapDone = false;
const tapStart = Date.now();
while (Date.now() - tapStart < 60000) {
  if (await a.locator('.winner-screen').count()) {
    tapDone = true;
    break;
  }
  const live = await a.locator('.tap-arena.tap-phase-tap').count();
  if (live) {
    for (let i = 0; i < 11; i++) await a.mouse.click(195, 420);
    for (let i = 0; i < 2; i++) await b.mouse.click(195, 420);
    if (!tapLiveShot) {
      await shot(a, '31-tap-live.png');
      await shot(b, '31b-tap-live-b.png');
      tapLiveShot = true;
    }
    for (let i = 0; i < 28; i++) await a.mouse.click(195, 420);
    for (let i = 0; i < 5; i++) await b.mouse.click(195, 420);
    await a.waitForSelector('.tap-arena.tap-phase-result', { timeout: 9000 }).catch(() => {});
    await sleep(280);
    if (!tapResultShot) {
      await shot(a, '32-tap-result.png');
      tapResultShot = true;
    }
    await sleep(400);
    continue;
  }
  await sleep(130);
}
if (!tapDone) throw new Error('Tap Battle did not finish in time');
await sleep(900);
log('TAP winner A:', (await text(a, '.winner-title')).replace(/\s+/g, ' '), '| series:', (await text(a, '.series-strip-val')).replace(/\s+/g, ' '));
await shot(a, '33-tap-winner-a.png');
await backToLobby(b, a);

/* ============================== QUICK DRAW ============================== */
await startGame('Quick Draw');
await Promise.all([
  a.waitForSelector('.qd-screen-wait', { timeout: 8000 }),
  b.waitForSelector('.qd-screen-wait', { timeout: 8000 }),
]);
await sleep(320);
await shot(a, '40-qd-wait.png');

// B false-starts on purpose
await sleep(250);
await b.mouse.click(195, 430);
await Promise.all([
  a.waitForSelector('.qd-screen-result', { timeout: 3000 }),
  b.waitForSelector('.qd-screen-result', { timeout: 3000 }),
]);
await sleep(380);
await shot(a, '41-qd-result-win.png');
await shot(b, '41b-qd-result-false-start.png');
log('QD false start -> title A:', await text(a, '.qd-result-title'), '| title B:', await text(b, '.qd-result-title'));

let qdClicks = 0;
let qdDone = false;
const qdStart = Date.now();
while (Date.now() - qdStart < 65000) {
  const st = await a.evaluate(() => ({
    winner: !!document.querySelector('.winner-screen'),
    go: !!document.querySelector('.qd-screen-go'),
    result: !!document.querySelector('.qd-screen-result'),
  }));
  if (st.winner) {
    qdDone = true;
    break;
  }
  if (st.go) {
    await a.mouse.click(195, 430);
    qdClicks++;
    await sleep(320);
    continue;
  }
  await sleep(35);
}
if (!qdDone) throw new Error('Quick Draw did not finish in time');
await sleep(1000);
log('QD clicks:', qdClicks, '| winner A:', (await text(a, '.winner-title')).replace(/\s+/g, ' '), '| series:', (await text(a, '.series-strip-val')).replace(/\s+/g, ' '));
await shot(a, '42-qd-winner-a.png');
await shot(b, '42b-qd-winner-b.png');

// Test rematch vote UI: B votes, A should see "wants a rematch", then A votes -> countdown
await b.locator('.winner-actions .btn-acid').click();
await a.waitForSelector('.rival-wants', { timeout: 4000 });
await shot(a, '43-qd-rematch-request.png');
log('rematch request visible on A:', (await text(a, '.rival-wants')).replace(/\s+/g, ' '));
await a.locator('.winner-actions .btn-acid').click();
await Promise.all([
  a.waitForSelector('.countdown-screen', { timeout: 5000 }),
  b.waitForSelector('.countdown-screen', { timeout: 5000 }),
]);
log('rematch accepted -> countdown started');
await sleep(350);
await shot(a, '44-rematch-countdown.png');

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
clearTimeout(watchdog);
await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
process.exit(0);
