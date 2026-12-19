import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { simulateTankShot } from '../shared/src/index.ts';

/**
 * Solo vs CPU E2E: Tank Tussle and Fowl Play in Solo mode.
 * Human plays slot 1; a server-side CPU rival plays slot 2.
 */

const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const SHOTS = path.resolve('shots');
fs.mkdirSync(SHOTS, { recursive: true });
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => {
  console.error('WATCHDOG exit');
  process.exit(2);
}, 360_000).unref();

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT: ' + msg);
}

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
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
  isMobile: true,
  hasTouch: true,
  locale: 'en-US',
});
const page = await ctx.newPage();
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text().slice(0, 240)}`);
});
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const shot = (name) => page.screenshot({ path: path.join(SHOTS, name) });

async function assertNoPageScroll(label) {
  const info = await page.evaluate(() => ({
    innerH: window.innerHeight,
    docH: document.documentElement.scrollHeight,
    bodyH: document.body.scrollHeight,
    bodyOverflow: getComputedStyle(document.body).overflowY,
  }));
  assert(
    info.docH <= info.innerH + 1 && info.bodyH <= info.innerH + 1 && info.bodyOverflow === 'hidden',
    `${label}: no vertical page scroll (${JSON.stringify(info)})`,
  );
}

async function dragTank(angleDeg, power) {
  const box = await page.locator('.tank-battlefield').boundingBox();
  assert(box, 'tank battlefield missing');
  const len = Math.min(1, Math.max(0, power)) * PULL_MAX_PX;
  const rad = (angleDeg * Math.PI) / 180;
  const dx = -len * Math.cos(rad);
  const dy = len * Math.sin(rad);
  const sx = box.x + box.width * 0.67;
  const sy = box.y + box.height * 0.4;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await sleep(35);
  await page.mouse.move(sx + dx * 0.5, sy + dy * 0.5, { steps: 5 });
  await sleep(30);
  await page.mouse.move(sx + dx, sy + dy, { steps: 5 });
  await sleep(50);
  await page.mouse.up();
}

async function dragSling(angleDeg, power) {
  const box = await page.locator('.sling-battlefield').boundingBox();
  assert(box, 'sling battlefield missing');
  const len = Math.min(1, Math.max(0, power)) * PULL_MAX_PX;
  const rad = (angleDeg * Math.PI) / 180;
  const dx = -len * Math.cos(rad);
  const dy = len * Math.sin(rad);
  const sx = box.x + box.width * 0.64;
  const sy = box.y + box.height * 0.4;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await sleep(35);
  await page.mouse.move(sx + dx * 0.5, sy + dy * 0.5, { steps: 5 });
  await sleep(30);
  await page.mouse.move(sx + dx, sy + dy, { steps: 5 });
  await sleep(50);
  await page.mouse.up();
}

const readTank = () =>
  page.evaluate(() => {
    const el = document.querySelector('.tank-battlefield');
    if (!el) return null;
    return {
      phase: el.getAttribute('data-phase'),
      turn: Number(el.getAttribute('data-turn')),
      round: Number(el.getAttribute('data-round')),
      hp: el.getAttribute('data-hp').split(',').map(Number),
      wind: Number(el.getAttribute('data-wind')),
      terrain: el.getAttribute('data-terrain').split(',').map(Number),
      tanksX: el.getAttribute('data-tanksx').split(',').map(Number),
      rounds: el.getAttribute('data-rounds').split(',').map(Number),
      roundOver: el.getAttribute('data-round-over') === '1',
    };
  });

function findTankShot(st) {
  const target = 2;
  const base = { terrain: st.terrain, tanksX: st.tanksX, wind: st.wind };
  let best = null;
  for (let angle = 8; angle <= 82; angle += 1) {
    for (let pi = 24; pi <= 96; pi += 1) {
      const power = pi / 100;
      const o = simulateTankShot({ slot: 1, angle, power, ...base });
      if (o.hitSlot !== target) continue;
      const dmg = o.damage[target - 1];
      if (dmg < 40) continue;
      let minD = dmg;
      for (const da of [-1.5, 0, 1.5]) {
        for (const dp of [-0.012, 0, 0.012]) {
          const o2 = simulateTankShot({ slot: 1, angle: angle + da, power: power + dp, ...base });
          const d2 = o2.hitSlot === target ? o2.damage[target - 1] : 0;
          if (d2 < minD) minD = d2;
        }
      }
      const score = minD * 100 + dmg + (o.direct ? 400 : 0) - Math.abs(angle - 45) * 0.4 - Math.abs(power - 0.7) * 30;
      if (!best || score > best.score) best = { angle, power, dmg, minD, direct: o.direct, score };
    }
  }
  return best;
}

/* ====================================================================== */
/* Setup: solo lobby                                                       */
/* ====================================================================== */

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
await sleep(500);
await assertNoPageScroll('landing');
await page.locator('#player-name').fill('Alex');
await page.locator('[data-solo-button]').click();
await page.waitForSelector('.solo-lobby-screen', { timeout: 15000 });
await sleep(500);
assert((await page.locator('.solo-card').count()) === 5, 'solo lobby lists 5 solo games');
assert((await page.locator('.solo-cpu-chip').count()) === 2, 'two solo games show VS CPU');
const lobbyText = (await page.locator('.solo-lobby-screen').innerText()).replace(/\s+/g, ' ');
log('solo lobby:', lobbyText.slice(0, 180));
await assertNoPageScroll('solo lobby');
await shot('v5-solo-lobby.png');

/* ====================================================================== */
/* 1. TANK TUSSLE vs CPU                                                   */
/* ====================================================================== */

async function pickSolo(gameId, screenSel) {
  await page.locator(`[data-solo-card="${gameId}"]`).click();
  await page.waitForFunction((id) => document.querySelector(`[data-solo-card="${id}"]`)?.classList.contains('is-selected'), gameId, { timeout: 6000 });
  await page.locator('[data-solo-play]').click();
  await page.waitForSelector(screenSel, { timeout: 12000 });
  await sleep(550);
}

async function backToSoloLobby() {
  await page.locator('.winner-actions .btn-outline-light').click();
  await page.waitForSelector('.solo-lobby-screen', { timeout: 9000 });
  await sleep(450);
}

await pickSolo('tank', '.tank-screen');
{
  assert((await page.locator('.versus-header-solo').count()) === 0, 'tank vs CPU uses the duel header');
  const oppPill = (await page.locator('.score-pill-p2').innerText()).replace(/\s+/g, ' ');
  log('tank rival pill:', oppPill);
  assert(/CPU/i.test(oppPill), 'tank solo rival is CPU');
  await assertNoPageScroll('tank solo');
  await shot('v5-tank-cpu-start.png');

  let cpuTurnSeen = false;
  let cpuFired = false;
  let cpuShotShot = false;
  let resultShot = false;
  let roundShot = false;
  let humanShots = 0;
  const hpLog = [];
  let lastHp = [100, 100];
  const seenRounds = new Set();
  const start = Date.now();

  while (Date.now() - start < 130_000) {
    if (await page.locator('.winner-screen').count()) break;
    const st = await readTank().catch(() => null);
    if (!st) {
      await sleep(120);
      continue;
    }
    const hpKey = `${st.hp[0]}-${st.hp[1]}`;
    if (st.hp[0] !== lastHp[0] || st.hp[1] !== lastHp[1]) {
      hpLog.push(hpKey);
      lastHp = st.hp;
    }
    if (st.phase === 'aim' && st.turn === 2) {
      if (!cpuTurnSeen) {
        cpuTurnSeen = true;
        await shot('v5-tank-cpu-turn.png');
        log('CPU aim turn detected (thinking)');
      }
      await sleep(100);
      // If the phase flipped away from CPU aim, the CPU has fired.
      const after = await readTank().catch(() => null);
      if (after && (after.phase !== 'aim' || after.turn !== 2)) cpuFired = true;
      continue;
    }
    if (st.phase === 'aim' && st.turn === 1) {
      const plan = findTankShot(st);
      assert(plan, 'human tank shot plan found');
      if (cpuTurnSeen && !cpuShotShot && (st.hp[0] < 100 || st.hp[1] < 100)) cpuShotShot = true;
      await dragTank(plan.angle, plan.power);
      humanShots += 1;
      let next = null;
      for (let i = 0; i < 40; i++) {
        await sleep(50);
        next = await readTank().catch(() => null);
        if (next && next.phase !== 'aim') break;
      }
      if (next && next.phase === 'flying') cpuFired = cpuFired || cpuTurnSeen;
      log(`tank human shot #${humanShots}: ${plan.angle}° ${plan.power.toFixed(2)} → phase ${next?.phase}; hp ${next?.hp.join('-')}`);
      await sleep(110);
      continue;
    }
    if (st.phase === 'flying' && st.turn === 2) cpuFired = true;
    if (st.phase === 'result') {
      if (cpuTurnSeen) cpuFired = true;
      if (!resultShot) {
        await sleep(200);
        await shot('v5-tank-result.png');
        resultShot = true;
      }
      if (st.roundOver && !seenRounds.has(st.round)) {
        seenRounds.add(st.round);
        await page.waitForSelector('.echo-result-card', { timeout: 2500 }).catch(() => {});
        await sleep(260);
        if (!roundShot) {
          await shot('v5-tank-round.png');
          roundShot = true;
        }
        const card = await page.locator('.echo-result-card').innerText().then((t) => t.replace(/\s+/g, ' ')).catch(() => 'no card');
        log(`tank round ${st.round} over: hp ${st.hp.join('-')} rounds ${st.rounds.join('-')} | ${card.slice(0, 100)}`);
      }
      await sleep(130);
      continue;
    }
    await sleep(90);
  }

  log('tank solo: human shots', humanShots, '| cpu turn seen', cpuTurnSeen, '| cpu fired', cpuFired, '| hp history', hpLog.join(' -> '));
  await page.waitForSelector('.winner-screen', { timeout: 15000 });
  await sleep(800);
  const title = (await page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const cards = await page.locator('.final-card').allInnerTexts();
  log('TANK vs CPU winner:', title, '| series:', series, '| cards:', cards.map((c) => c.replace(/\s+/g, ' ')).join(' || '));
  assert(cpuTurnSeen && cpuFired, 'CPU took and fired at least one turn');
  assert(cards.length === 2, 'tank vs CPU winner shows both final cards');
  assert(cards.some((c) => /CPU/i.test(c)), 'CPU card appears on winner screen');
  assert(/Alex\s+1\s+—\s+0\s+CPU/.test(series), 'Alex beats CPU in the tank series');
  assert(/YOU\s+COOKED/i.test(title), 'human wins the tank duel');
  await assertNoPageScroll('tank vs CPU winner');
  await shot('v5-tank-winner.png');
  await backToSoloLobby();
  assert((await page.locator('.solo-card').count()) === 5, 'back in solo lobby after tank');
}

/* ====================================================================== */
/* 2. FOWL PLAY vs CPU                                                     */
/* ====================================================================== */

await pickSolo('sling', '.sling-screen');
{
  assert((await page.locator('.versus-header-solo').count()) === 0, 'fowl play vs CPU uses the duel header');
  assert((await page.locator('.sling-side').count()) === 2, 'fowl play solo shows own + CPU side');
  const strip = (await page.locator('.sling-strip').innerText()).replace(/\s+/g, ' ');
  log('sling strip:', strip);
  assert(/CPU/i.test(strip), 'fowl play rival strip is CPU');
  await assertNoPageScroll('sling solo');
  await shot('v5-sling-cpu-start.png');

  const readSling = () =>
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

  const plans = {
    1: [
      [0, 0.37],
      [0, 0.51],
    ],
    2: [
      [0, 0.19],
      [30, 0.49],
    ],
    3: [[0, 0.37]],
  };
  let activeRound = 0;
  let humanIdx = 0;
  let humanShots = 0;
  let minOppBirds = 3;
  let oppPigsPeak = 0;
  let cpuShotSnapshot = false;
  const resultShotRounds = new Set();
  const roundCards = [];
  const start = Date.now();

  while (Date.now() - start < 130_000) {
    if (await page.locator('.winner-screen').count()) break;
    const st = await readSling().catch(() => null);
    if (!st) {
      await sleep(110);
      continue;
    }
    if (st.oppBirds < minOppBirds) minOppBirds = st.oppBirds;
    if (st.oppPigs > oppPigsPeak) oppPigsPeak = st.oppPigs;
    if (!cpuShotSnapshot && (st.oppBirds < 3 || st.oppPigs > 0)) {
      cpuShotSnapshot = true;
      await shot('v5-sling-cpu-active.png');
      log(`CPU joined the race: oppBirds=${st.oppBirds} oppPigs=${st.oppPigs} round=${st.round}`);
    }
    if (st.round !== activeRound) {
      activeRound = st.round;
      humanIdx = 0;
    }
    if (st.phase === 'result') {
      if (!resultShotRounds.has(st.round)) {
        resultShotRounds.add(st.round);
        await sleep(420);
        await shot(`v5-sling-result-r${st.round}.png`);
        const card = await page.locator('.sling-result-wrap .echo-result-card').innerText().then((t) => t.replace(/\s+/g, ' ')).catch(() => 'no card');
        roundCards.push(card.slice(0, 120));
        log(`sling round ${st.round} card: ${card.slice(0, 120)}`);
      }
      await sleep(120);
      continue;
    }
    if (st.phase === 'play' && !st.pending && !st.done) {
      const plan = plans[st.round] ?? [];
      if (humanIdx < plan.length) {
        const [angle, power] = plan[humanIdx];
        humanIdx += 1;
        const expectBirds = st.birds - 1;
        await dragSling(angle, power);
        humanShots += 1;
        await page
          .waitForFunction(
            (eb) => {
              if (document.querySelector('.winner-screen')) return true;
              const el = document.querySelector('.sling-battlefield');
              if (!el) return false;
              return el.getAttribute('data-phase') === 'result' || Number(el.getAttribute('data-birds')) === eb;
            },
            expectBirds,
            { timeout: 5000 },
          )
          .catch(() => {});
        log(`sling human shot #${humanShots}: round ${st.round} ${angle}° ${power}`);
      }
    }
    await sleep(85);
  }

  log(
    'sling solo: human shots',
    humanShots,
    '| minOppBirds',
    minOppBirds,
    '| oppPigsPeak',
    oppPigsPeak,
    '| round cards:',
    roundCards.join(' || '),
  );
  await page.waitForSelector('.winner-screen', { timeout: 12000 });
  await sleep(800);
  const title = (await page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const cards = await page.locator('.final-card').allInnerTexts();
  log('FOWL PLAY vs CPU winner:', title, '| series:', series, '| cards:', cards.map((c) => c.replace(/\s+/g, ' ')).join(' || '));
  assert(minOppBirds <= 2 || oppPigsPeak >= 1, 'CPU flung a bird and/or knocked pigs');
  assert(cards.length === 2, 'fowl play vs CPU winner shows both cards');
  assert(cards.some((c) => /CPU/i.test(c)), 'CPU card appears on fowl play winner');
  assert(/Alex\s+\d\s+—\s+\d\s+CPU/.test(series), 'series is Alex vs CPU');
  await assertNoPageScroll('fowl play vs CPU winner');
  await shot('v5-sling-winner.png');
  await backToSoloLobby();
  assert((await page.locator('.solo-card').count()) === 5, 'back in solo lobby after fowl play');
  await shot('v5-solo-lobby-after.png');
}

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
process.exit(0);
