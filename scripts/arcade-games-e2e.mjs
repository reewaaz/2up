import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {
  bubbleGroupAt,
  popBubbleGroup,
  simulateTankShot,
} from '../shared/src/index.ts';

/**
 * Wave-3 E2E: Tank Tussle, Fowl Play, Bubble Breaker.
 * Runs two mobile contexts against a local server (BASE_URL, default :4000)
 * or the static GitHub Pages build (BASE_URL=https://reewaaz.github.io/2up/).
 */

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(',').map((s) => s.trim())) : null;
const want = (key) => !ONLY || ONLY.has(key);
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => {
  console.error('WATCHDOG exit');
  process.exit(2);
}, 420_000).unref();

const PULL_MAX_PX = 112;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
  args: [
    '--no-first-run',
    '--disable-background-networking',
    '--mute-audio',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
});
const logs = [];
async function mk(tag) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${tag}][${m.type()}] ${m.text().slice(0, 240)}`);
  });
  page.on('pageerror', (e) => logs.push(`[${tag}][pageerror] ${e.message}`));
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name) });

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT: ' + msg);
}

const A = await mk('A');
const B = await mk('B');

await A.page.goto(BASE, { waitUntil: 'domcontentloaded' });
await A.page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
await sleep(500);
await A.page.locator('#player-name').fill('Alex');
await A.page.getByRole('button', { name: /START A ROOM/ }).click();
await A.page.waitForSelector('.lobby-screen', { timeout: 15000 });
const code = (await A.page.locator('.room-code-big').innerText()).trim();
const lobbyCount = await A.page.locator('.game-card').count();
log('room:', code, '| lobby game cards:', lobbyCount);
assert(lobbyCount === 11, `lobby lists 11 games (got ${lobbyCount})`);

await B.page.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}room=${code}`, { waitUntil: 'domcontentloaded' }).catch(async () => {
  await B.page.goto(`${BASE}?room=${code}`, { waitUntil: 'domcontentloaded' });
});
await B.page.waitForSelector('.invite-banner', { timeout: 25000 });
await B.page.locator('#player-name').fill('Sam');
await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
await A.page.waitForSelector('.player-card-p2', { timeout: 15000 });
await B.page.waitForSelector('.lobby-screen', { timeout: 15000 });
await sleep(400);

async function startGame(title) {
  await A.page.locator('.game-card', { hasText: title }).click();
  await A.page.waitForFunction(
    (t) => document.querySelector('.game-card.is-selected .game-title')?.textContent?.includes(t),
    title,
    { timeout: 6000 },
  );
  await Promise.all([
    A.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 6000 }),
    B.page.waitForSelector('.btn-lock:not([disabled])', { timeout: 6000 }),
  ]);
  await A.page.locator('.btn-lock').click();
  await sleep(120);
  await B.page.locator('.btn-lock').click();
}

async function backToLobby(via, other) {
  await via.page.locator('.winner-actions .btn-outline-light').click();
  await Promise.all([
    via.page.waitForSelector('.lobby-screen', { timeout: 9000 }),
    other.page.waitForSelector('.lobby-screen', { timeout: 9000 }),
  ]);
  await sleep(350);
}

/**
 * Slingshot drag: pull opposite the launch with a screen-space vector.
 * dirSign +1 => launch right (drag left), -1 => launch left (drag right).
 */
async function dragShot(page, selector, { dirSign, angleDeg, power, startFracX, startFracY }) {
  const box = await page.locator(selector).boundingBox();
  assert(box, 'drag target missing: ' + selector);
  const len = Math.min(1, Math.max(0, power)) * PULL_MAX_PX;
  const rad = (angleDeg * Math.PI) / 180;
  const dx = -dirSign * len * Math.cos(rad);
  const dy = len * Math.sin(rad);
  const sx = box.x + box.width * startFracX;
  const sy = box.y + box.height * startFracY;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await sleep(35);
  await page.mouse.move(sx + dx * 0.5, sy + dy * 0.5, { steps: 5 });
  await sleep(30);
  await page.mouse.move(sx + dx, sy + dy, { steps: 5 });
  await sleep(50);
  await page.mouse.up();
}

/* ====================================================================== */
/* 1. BUBBLE BREAKER                                                       */
/* ====================================================================== */

const readBubble = (page) =>
  page.evaluate(() => {
    const cells = [...document.querySelectorAll('.bubble-cell')];
    cells.sort((a, b) => Number(a.getAttribute('data-bubble-index')) - Number(b.getAttribute('data-bubble-index')));
    return cells.map((c) => {
      const v = c.getAttribute('data-color');
      return v === '' || v == null ? -1 : Number(v);
    });
  });

function pickBubbleMove(board, mode) {
  let best = null;
  for (let i = 0; i < board.length; i++) {
    if (board[i] < 0) continue;
    const group = bubbleGroupAt(board, i);
    if (group.length < 2) continue;
    if (mode === 'best') {
      if (!best || group.length > best.len) best = { index: i, len: group.length };
    } else {
      // Rival plays "first pair first": still valid, usually lower scoring.
      if (group.length === 2) return { index: i, len: 2 };
      if (!best) best = { index: i, len: group.length };
    }
  }
  return best;
}

if (want('bubble')) {
  await startGame('Bubble Breaker');
  await Promise.all([
    A.page.waitForSelector('.bubble-screen', { timeout: 15000 }),
    B.page.waitForSelector('.bubble-screen', { timeout: 15000 }),
  ]);
  await sleep(550);
  await shot(A.page, 'arc-01-bubble-start.png');
  await shot(B.page, 'arc-01b-bubble-start-b.png');
  let movesA = 0;
  let movesB = 0;
  let poppedA = 0;
  let poppedB = 0;
  let midShot = false;
  let startShot = false;
  const start = Date.now();
  while (Date.now() - start < 75_000) {
    if (await A.page.locator('.winner-screen').count()) break;
    let acted = false;
    for (const who of ['A', 'B']) {
      const page = who === 'A' ? A.page : B.page;
      if (await page.locator('.winner-screen').count()) break;
      const done = await page.evaluate(() => document.querySelector('.bubble-board')?.getAttribute('data-done') === '1');
      if (done) continue;
      const board = await readBubble(page);
      const move = pickBubbleMove(board, who === 'A' ? 'best' : 'first');
      if (!move) continue;
      const expected = popBubbleGroup(board, move.index);
      if (!expected) continue;
      const cell = page.locator(`.bubble-cell[data-bubble-index="${move.index}"]`);
      await cell.click({ timeout: 2500 }).catch(() => {});
      acted = true;
      if (who === 'A') {
        movesA += 1;
        poppedA += expected.popped;
        if (!midShot && movesA === 2) {
          await sleep(60);
          await shot(A.page, 'arc-02-bubble-pop.png');
          midShot = true;
        }
      } else {
        movesB += 1;
        poppedB += expected.popped;
        if (!startShot && movesB === 2) {
          await sleep(60);
          await shot(B.page, 'arc-02b-bubble-pop-b.png');
          startShot = true;
        }
      }
      await sleep(28);
    }
    if (!acted) await sleep(50);
  }
  log('bubble moves:', { movesA, movesB, poppedA, poppedB });
  assert(poppedA > 15 && poppedB > 10, 'both players popped bubbles');
  await A.page.waitForSelector('.winner-screen', { timeout: 12_000 });
  await sleep(700);
  const winTitle = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const scores = await A.page.locator('.winner-score, .score-big, .winner-scores').allInnerTexts().catch(() => []);
  log('BUBBLE winner:', winTitle, '| series:', series, '| score nodes:', scores.map((s) => s.replace(/\s+/g, ' ')).join(' / '));
  await shot(A.page, 'arc-03-bubble-winner.png');
  assert(winTitle.length > 0 && series.length > 0, 'bubble winner screen shows a result');
  assert((await B.page.locator('.winner-screen').count()) === 1, 'bubble opponent also sees winner screen');
  await backToLobby(A, B);
}

/* ====================================================================== */
/* 2. TANK TUSSLE                                                          */
/* ====================================================================== */

const readTank = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.tank-battlefield');
    if (!el) return null;
    return {
      phase: el.getAttribute('data-phase'),
      turn: Number(el.getAttribute('data-turn')),
      round: Number(el.getAttribute('data-round')),
      hp: el
        .getAttribute('data-hp')
        .split(',')
        .map((v) => Number(v)),
      wind: Number(el.getAttribute('data-wind')),
      terrain: el
        .getAttribute('data-terrain')
        .split(',')
        .map((v) => Number(v)),
      tanksX: el
        .getAttribute('data-tanksx')
        .split(',')
        .map((v) => Number(v)),
      rounds: el
        .getAttribute('data-rounds')
        .split(',')
        .map((v) => Number(v)),
      roundOver: el.getAttribute('data-round-over') === '1',
    };
  });

function findTankShot(st, slot) {
  const target = slot === 1 ? 2 : 1;
  let best = null;
  const base = { terrain: st.terrain, tanksX: st.tanksX, wind: st.wind };
  for (let angle = 8; angle <= 82; angle += 1) {
    for (let pi = 24; pi <= 96; pi += 1) {
      const power = pi / 100;
      const o = simulateTankShot({ slot, angle, power, ...base });
      if (o.hitSlot !== target) continue;
      const dmg = o.damage[target - 1];
      if (dmg < 36) continue;
      let minD = dmg;
      for (const da of [-1.5, 0, 1.5]) {
        for (const dp of [-0.012, 0, 0.012]) {
          const o2 = simulateTankShot({ slot, angle: angle + da, power: power + dp, ...base });
          const d2 = o2.hitSlot === target ? o2.damage[target - 1] : 0;
          if (d2 < minD) minD = d2;
        }
      }
      const score = minD * 100 + dmg + (o.direct ? 400 : 0) - Math.abs(angle - 45) * 0.4 - Math.abs(power - 0.7) * 30;
      if (!best || score > best.score) {
        best = { angle, power, dmg, minD, direct: o.direct, score };
      }
    }
  }
  return best;
}

if (want('tank')) {
  await startGame('Tank Tussle');
  await Promise.all([
    A.page.waitForSelector('.tank-screen', { timeout: 15000 }),
    B.page.waitForSelector('.tank-screen', { timeout: 15000 }),
  ]);
  await sleep(550);
  await shot(A.page, 'arc-04-tank-start.png');
  await shot(B.page, 'arc-04b-tank-start-b.png');
  const start = Date.now();
  let shotsFired = 0;
  let resultShot = false;
  let roundShot = false;
  let flyShot = false;
  const seenRounds = new Set();
  const hpLog = [];
  let lastHp = [100, 100];
  let lastActionAt = 0;
  while (Date.now() - start < 190_000) {
    if (await A.page.locator('.winner-screen').count()) break;
    const st = await readTank(A.page).catch(() => null);
    if (!st) {
      await sleep(150);
      continue;
    }
    if (st.hp[0] !== lastHp[0] || st.hp[1] !== lastHp[1]) {
      hpLog.push(`${st.hp[0]}-${st.hp[1]}`);
      lastHp = st.hp;
    }
    if (st.phase === 'result') {
      if (!resultShot) {
        await sleep(220);
        await shot(A.page, 'arc-05-tank-result.png');
        resultShot = true;
      }
      if (st.roundOver && !seenRounds.has(st.round)) {
        seenRounds.add(st.round);
        await A.page.waitForSelector('.echo-result-card', { timeout: 2500 }).catch(() => {});
        await sleep(260);
        if (!roundShot) {
          await shot(A.page, 'arc-06-tank-round.png');
          roundShot = true;
        }
        const roundTxt = await A.page
          .locator('.echo-result-card')
          .innerText()
          .then((t) => t.replace(/\s+/g, ' '))
          .catch(() => 'no card');
        log(`tank round ${st.round} over | hp ${st.hp.join('-')} | rounds ${st.rounds.join('-')} | card: ${roundTxt.slice(0, 90)}`);
      }
      await sleep(140);
      continue;
    }
    if (st.phase === 'aim') {
      const who = st.turn === 1 ? 'A' : 'B';
      const page = who === 'A' ? A.page : B.page;
      if (st.roundOver) {
        await sleep(120);
        continue;
      }
      if (Date.now() - lastActionAt < 120) {
        await sleep(60);
        continue;
      }
      const shotPlan = findTankShot(st, st.turn);
      assert(shotPlan, `tank shot plan for slot ${st.turn}`);
      await dragShot(page, '.tank-battlefield', {
        dirSign: st.turn === 1 ? 1 : -1,
        angleDeg: shotPlan.angle,
        power: shotPlan.power,
        startFracX: st.turn === 1 ? 0.67 : 0.33,
        startFracY: 0.4,
      });
      shotsFired += 1;
      lastActionAt = Date.now();
      let phase = null;
      for (let i = 0; i < 50; i++) {
        await sleep(50);
        const cur = await readTank(A.page).catch(() => null);
        phase = cur?.phase;
        if (phase && phase !== 'aim') break;
      }
      if (phase === 'aim') {
        log(`tank ${who} drag did not register (staying aim) — retrying`);
        await sleep(160);
        continue;
      }
      log(
        `tank shot #${shotsFired}: P${st.turn} (${who}) aim ${shotPlan.angle}° ${shotPlan.power.toFixed(2)} power -> phase ${phase}; card ${await A.page
          .locator('.tank-status .tank-turn-pill')
          .innerText()
          .catch(() => '?')}`,
      );
      if (!flyShot && phase === 'flying') {
        await sleep(110);
        await shot(page, 'arc-04c-tank-flying.png');
        flyShot = true;
      }
      await sleep(120);
      continue;
    }
    await sleep(90);
  }
  log('tank shots fired:', shotsFired, '| hp history:', hpLog.join(' -> '));
  await A.page.waitForSelector('.winner-screen', { timeout: 15_000 });
  await sleep(750);
  const winTitle = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  log('TANK winner:', winTitle, '| series:', series);
  await shot(A.page, 'arc-07-tank-winner.png');
  assert(shotsFired >= 6, 'tank match played multiple shots');
  await backToLobby(A, B);
}

/* ====================================================================== */
/* 3. FOWL PLAY                                                            */
/* ====================================================================== */

const readSling = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('.sling-battlefield');
    if (!el) return null;
    return {
      phase: el.getAttribute('data-phase'),
      round: Number(el.getAttribute('data-round')),
      birds: Number(el.getAttribute('data-birds')),
      oppBirds: Number(el.getAttribute('data-opp-birds')),
      pigs: Number(el.getAttribute('data-pigs')),
      oppPigs: Number(el.getAttribute('data-opp-pigs')),
      done: el.getAttribute('data-done') === '1',
      oppDone: el.getAttribute('data-opp-done') === '1',
      pending: el.getAttribute('data-pending') === '1',
    };
  });

async function slingShot(page, angleDeg, power, opts = {}) {
  const before = await readSling(page);
  assert(before && before.phase === 'play', 'sling shot requires play phase');
  const expectBirds = before.birds - 1;
  await dragShot(page, '.sling-battlefield', {
    dirSign: 1,
    angleDeg,
    power,
    startFracX: 0.64,
    startFracY: 0.4,
  });
  // Confirm the server accepted our shot (pending or birds decremented / result).
  await page.waitForFunction(
    (eb) => {
      const el = document.querySelector('.sling-battlefield');
      if (!el) return false;
      if (document.querySelector('.winner-screen')) return true;
      const phase = el.getAttribute('data-phase');
      return phase === 'result' || Number(el.getAttribute('data-birds')) === eb;
    },
    expectBirds,
    { timeout: 6000 },
  );
  const confirmed = Date.now();
  if (opts.midShot) {
    await sleep(opts.midShot);
    await shot(page, opts.midShotName || 'arc-09-sling-collapse.png');
  }
  // Wait for the local flight + tumble animation to finish (or the round to resolve).
  await page.waitForFunction(
    () => {
      if (document.querySelector('.winner-screen')) return true;
      const el = document.querySelector('.sling-battlefield');
      if (!el) return false;
      if (el.getAttribute('data-phase') === 'result') return true;
      return el.getAttribute('data-pending') === '0';
    },
    null,
    { timeout: 9000 },
  );
  await sleep(120);
  const after = await readSling(page);
  log(`  sling shot P? angle ${angleDeg}° p${power} (${Date.now() - confirmed}ms to confirm) ->`, {
    phase: after.phase,
    round: after.round,
    birds: after.birds,
    pigs: after.pigs,
    oppPigs: after.oppPigs,
    pending: after.pending,
  });
  if (opts.expectPigs != null) {
    assert(after.pigs === opts.expectPigs, `expected own pigs knocked ${opts.expectPigs}, got ${after.pigs}`);
  }
  return after;
}

if (want('sling')) {
  await startGame('Fowl Play');
  await Promise.all([
    A.page.waitForSelector('.sling-screen', { timeout: 15000 }),
    B.page.waitForSelector('.sling-screen', { timeout: 15000 }),
  ]);
  await sleep(600);
  await shot(A.page, 'arc-08-sling-start.png');
  await shot(B.page, 'arc-08b-sling-start-b.png');
  // Rival takes one practice lob in round 1 (short shot, knocks nothing).
  const bStart = await readSling(B.page);
  assert(bStart.round === 1 && bStart.birds === 3, 'sling round 1 begins with 3 birds');
  await slingShot(B.page, 0, 0.15, { expectPigs: 0 });
  await sleep(200);
  const bAfter = await readSling(B.page);
  assert(bAfter.pigs === 0, 'rival practice lob knocks no pigs');
  let aSees = await readSling(A.page);
  for (let i = 0; i < 15 && aSees.oppBirds !== 2; i++) {
    await sleep(100);
    aSees = await readSling(A.page);
  }
  assert(aSees.oppBirds === 2 && aSees.oppPigs === 0, 'A sees rival spent a bird (0 pigs)');
  await shot(B.page, 'arc-08c-sling-after-miss.png');

  // Round 1 · Pig Hut: two shots clear all three pigs.
  const r1s1 = await slingShot(A.page, 0, 0.37, {
    midShot: 840,
    midShotName: 'arc-09-sling-collapse.png',
    expectPigs: 2,
  });
  assert(r1s1.phase === 'play', 'round 1 still live after first shot');
  const r1s2 = await slingShot(A.page, 0, 0.51, { expectPigs: 3 });
  assert(r1s2.phase === 'result', 'round 1 clears into result phase');

  await A.page.waitForSelector('.sling-result-wrap .echo-result-card', { timeout: 3000 });
  await sleep(420);
  await shot(A.page, 'arc-10-sling-result.png');
  await shot(B.page, 'arc-10b-sling-result-b.png');
  const r1Card = (await A.page.locator('.sling-result-wrap .echo-result-card').innerText()).replace(/\s+/g, ' ');
  log('sling round 1 card:', r1Card.slice(0, 120));
  assert(/ROUND YOURS|TOWER TOPPLED/i.test(r1Card), 'round 1 result card celebrates the clear');

  // Round 2 · Twin Towers: wait for the next round to start.
  await A.page.waitForFunction(
    () => {
      const el = document.querySelector('.sling-battlefield');
      return el && el.getAttribute('data-phase') === 'play' && el.getAttribute('data-round') === '2';
    },
    null,
    { timeout: 9000 },
  );
  await sleep(650);
  await shot(A.page, 'arc-11-sling-round2.png');
  const r2start = await readSling(A.page);
  assert(r2start.birds === 3 && r2start.pigs === 0, 'round 2 resets birds & pigs');
  log('sling round 2 start:', r2start);

  const r2s1 = await slingShot(A.page, 0, 0.19, { expectPigs: 1 });
  assert(r2s1.phase === 'play', 'round 2 still live after first tower');
  const r2s2 = await slingShot(A.page, 30, 0.49, { expectPigs: 3 });
  assert(r2s2.phase === 'result', 'round 2 clears into result phase');

  await A.page.waitForSelector('.winner-screen', { timeout: 9000 });
  await sleep(700);
  const winTitle = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  log('SLING winner:', winTitle, '| series:', series);
  await shot(A.page, 'arc-12-sling-winner.png');
  const seriesMatch = series.match(/Alex\s+(\d+)\s+—\s+(\d+)\s+Sam/);
  assert(winTitle.length > 0 && seriesMatch && Number(seriesMatch[1]) > Number(seriesMatch[2]), 'Alex wins Fowl Play and leads the series');
  assert((await B.page.locator('.winner-screen').count()) === 1, 'sling opponent also sees winner screen');
  await backToLobby(A, B);
}

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
process.exit(0);
