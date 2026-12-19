import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { simulateTankShot } from '../shared/src/index.ts';

/**
 * Solo acceptance E2E:
 *  - Tank Tussle is played against the built-in CPU rival.
 *  - Fowl Play solo is a 3-map score chase with no CPU (map clears, score,
 *    personal best, and out-of-birds run end).
 *  - Solo lobby keeps PLAY above the scrolling list so bottom browser bars
 *    never hide it.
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
}, 420_000).unref();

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
/* Setup: solo lobby layout + catalog                                      */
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
assert((await page.locator('.solo-cpu-chip').count()) === 1, 'only Tank Tussle advertises VS CPU');
{
  const layout = await page.evaluate(() => {
    const r = (s) => {
      const b = document.querySelector(s)?.getBoundingClientRect();
      return b ? { top: Math.round(b.top), bottom: Math.round(b.bottom) } : null;
    };
    return {
      play: r('[data-solo-play]'),
      grid: r('.solo-grid'),
      hero: r('.solo-hero'),
      innerH: innerHeight,
      docH: document.documentElement.scrollHeight,
    };
  });
  log('solo lobby layout:', layout);
  assert(layout.play && layout.play.top > 0 && layout.play.bottom < layout.innerH - 80, 'PLAY button sits high above bottom browser chrome');
  assert(layout.hero && layout.play.top > layout.hero.bottom, 'PLAY sits right under the hero');
  assert(layout.grid && layout.play.bottom < layout.grid.top, 'game list scrolls below the PLAY button');
  assert(layout.docH <= layout.innerH + 1, 'solo lobby page does not scroll');
}
await assertNoPageScroll('solo lobby');
await shot('v6-solo-lobby.png');

async function pickSolo(gameId, screenSel) {
  await page.locator(`[data-solo-card="${gameId}"]`).click();
  await page.waitForFunction((id) => document.querySelector(`[data-solo-card="${id}"]`)?.classList.contains('is-selected'), gameId, { timeout: 6000 });
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-solo-play]');
    return b && !b.disabled;
  }, null, { timeout: 4000 });
  await page.locator('[data-solo-play]').click();
  await page.waitForSelector(screenSel, { timeout: 12000 });
  await sleep(550);
}

async function backToSoloLobby() {
  await page.locator('.winner-actions .btn-outline-light').click();
  await page.waitForSelector('.solo-lobby-screen', { timeout: 9000 });
  await sleep(450);
}

/* ====================================================================== */
/* 1. TANK TUSSLE vs CPU                                                   */
/* ====================================================================== */

await pickSolo('tank', '.tank-screen');
{
  assert((await page.locator('.versus-header-solo').count()) === 0, 'tank vs CPU uses the duel header');
  const oppPill = (await page.locator('.score-pill-p2').innerText()).replace(/\s+/g, ' ');
  log('tank rival pill:', oppPill);
  assert(/CPU/i.test(oppPill), 'tank solo rival is CPU');
  await assertNoPageScroll('tank solo');
  await shot('v6-tank-cpu-start.png');

  let cpuTurnSeen = false;
  let cpuFired = false;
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
    if (st.hp[0] !== lastHp[0] || st.hp[1] !== lastHp[1]) {
      hpLog.push(`${st.hp[0]}-${st.hp[1]}`);
      lastHp = st.hp;
    }
    if (st.phase === 'aim' && st.turn === 2) {
      if (!cpuTurnSeen) {
        cpuTurnSeen = true;
        await shot('v6-tank-cpu-turn.png');
        log('CPU aim turn detected (thinking)');
      }
      await sleep(100);
      const after = await readTank().catch(() => null);
      if (after && (after.phase !== 'aim' || after.turn !== 2)) cpuFired = true;
      continue;
    }
    if (st.phase === 'aim' && st.turn === 1) {
      const plan = findTankShot(st);
      assert(plan, 'human tank shot plan found');
      await dragTank(plan.angle, plan.power);
      humanShots += 1;
      let next = null;
      for (let i = 0; i < 40; i++) {
        await sleep(50);
        next = await readTank().catch(() => null);
        if (next && next.phase !== 'aim') break;
      }
      log(`tank human shot #${humanShots}: ${plan.angle}° ${plan.power.toFixed(2)} → phase ${next?.phase}; hp ${next?.hp.join('-')}`);
      await sleep(110);
      continue;
    }
    if (st.phase === 'flying' && st.turn === 2) cpuFired = true;
    if (st.phase === 'result') {
      if (cpuTurnSeen) cpuFired = true;
      if (!resultShot) {
        await sleep(200);
        await shot('v6-tank-result.png');
        resultShot = true;
      }
      if (st.roundOver && !seenRounds.has(st.round)) {
        seenRounds.add(st.round);
        await page.waitForSelector('.echo-result-card', { timeout: 2500 }).catch(() => {});
        await sleep(260);
        if (!roundShot) {
          await shot('v6-tank-round.png');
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
  await shot('v6-tank-winner.png');
  await backToSoloLobby();
  assert((await page.locator('.solo-card').count()) === 5, 'back in solo lobby after tank');
}

/* ====================================================================== */
/* 2. FOWL PLAY solo — 3-map score run, no CPU                             */
/* ====================================================================== */

{
  const slingCard = (await page.locator('[data-solo-card="sling"]').innerText()).replace(/\s+/g, ' ');
  log('fowl play solo card:', slingCard);
  assert(/3-MAP RUN/i.test(slingCard) && !/CPU/i.test(slingCard), 'Fowl Play solo is a 3-map run, not CPU');
}

await pickSolo('sling', '.sling-screen');
{
  assert((await page.locator('.versus-header-solo').count()) === 1, 'fowl play solo uses solo header');
  assert((await page.locator('.sling-side').count()) === 1, 'fowl play solo has no rival strip');
  assert((await page.locator('.sling-strip.is-solo').count()) === 1, 'fowl play solo strip spans full width');
  assert((await page.locator('.sling-side-p2').count()) === 0, 'no opponent side in fowl solo');
  const header = (await page.locator('.versus-header').innerText()).replace(/\s+/g, ' ');
  log('fowl solo header:', header);
  assert(/MAP 1 OF 3/i.test(header) && !/CPU/i.test(header), 'solo header shows map progress, not CPU');
  assert((await page.locator('.sling-battlefield').getAttribute('data-solo')) === '1', 'sling battlefield marked solo');
  await assertNoPageScroll('sling solo');
  await shot('v6-sling-solo-start.png');

  // Layout follows --app-height (real visible viewport) even when the CSS viewport is taller
  // than the visible webview, as in in-app browser sheets where 100dvh overflows under toolbars.
  {
    const appH = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim());
    assert(appH === `${await page.evaluate(() => innerHeight)}px`, `--app-height tracks innerHeight (${appH})`);
    await page.evaluate(() => document.documentElement.style.setProperty('--app-height', '480px'));
    await sleep(350);
    const short = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s)?.getBoundingClientRect();
      const arena = rect('.sling-battlefield');
      const helper = rect('.sling-helper');
      const screen = rect('.sling-screen');
      return {
        screenH: Math.round(screen?.height ?? 0),
        arenaTop: Math.round(arena?.top ?? 0),
        arenaBottom: Math.round(arena?.bottom ?? 0),
        arenaH: Math.round(arena?.height ?? 0),
        helperBottom: Math.round(helper?.bottom ?? 0),
      };
    });
    log('short visible viewport (480px):', short);
    assert(short.screenH === 480, 'screen is sized by --app-height');
    assert(short.arenaH >= 200 && short.arenaBottom <= 480 && short.helperBottom <= 480, 'arena + helper fit inside the visible viewport');
    await shot('v6-sling-short-viewport.png');
    await page.evaluate(() => window.dispatchEvent(new Event('resize')));
    await sleep(450);
    const restored = await page.evaluate(() => ({
      appH: getComputedStyle(document.documentElement).getPropertyValue('--app-height').trim(),
      screenH: Math.round(document.querySelector('.sling-screen')?.getBoundingClientRect().height ?? 0),
      innerH: innerHeight,
    }));
    assert(restored.appH === `${restored.innerH}px` && restored.screenH === restored.innerH, 'resize restores the full visible height');
  }

  const readSling = () =>
    page.evaluate(() => {
      const el = document.querySelector('.sling-battlefield');
      if (!el) return null;
      return {
        phase: el.getAttribute('data-phase'),
        round: Number(el.getAttribute('data-round')),
        birds: Number(el.getAttribute('data-birds')),
        pigs: Number(el.getAttribute('data-pigs')),
        done: el.getAttribute('data-done') === '1',
        pending: el.getAttribute('data-pending') === '1',
        score: Number(el.getAttribute('data-score')),
        maps: Number(el.getAttribute('data-maps')),
        totalMaps: Number(el.getAttribute('data-total-maps')),
      };
    });

  const fireAndWaitShot = async (angle, power, opts = {}) => {
    const before = await readSling();
    const expectBirds = before.birds - 1;
    await dragSling(angle, power);
    await page.waitForFunction(
      (eb) => {
        if (document.querySelector('.winner-screen')) return true;
        const el = document.querySelector('.sling-battlefield');
        if (!el) return false;
        return el.getAttribute('data-phase') === 'result' || Number(el.getAttribute('data-birds')) === eb;
      },
      expectBirds,
      { timeout: 6000 },
    );
    if (opts.final) {
      await page.waitForFunction(
        () => !!document.querySelector('.winner-screen') || document.querySelector('.sling-battlefield')?.getAttribute('data-phase') === 'result',
        null,
        { timeout: 6000 },
      );
    } else {
      await page.waitForFunction(
        () => {
          if (document.querySelector('.winner-screen')) return true;
          const el = document.querySelector('.sling-battlefield');
          return el && el.getAttribute('data-phase') === 'result' ? true : el && el.getAttribute('data-pending') === '0';
        },
        null,
        { timeout: 7000 },
      );
    }
    await sleep(120);
    return readSling();
  };

  /* Map 1 — Pig Hut: 2 shots, 1 bird left. Score: 300 pigs + 500 clear + 150 bird = 950 */
  await fireAndWaitShot(0, 0.37);
  let st = await readSling();
  log('map 1 shot 1:', { birds: st.birds, pigs: st.pigs, score: st.score });
  assert(st.score === 200 && st.pigs === 2, 'map 1 shot 1 knocks 2 pigs (+200)');
  await fireAndWaitShot(0, 0.51, { final: true });
  st = await readSling();
  log('map 1 cleared:', { phase: st.phase, maps: st.maps, score: st.score });
  assert(st.phase === 'result' && st.maps === 1 && st.score === 950, 'map 1 cleared for 950 pts');
  await page.waitForSelector('.sling-result-wrap .echo-result-card', { timeout: 3000 });
  await sleep(350);
  const card1 = (await page.locator('.sling-result-wrap .echo-result-card').innerText()).replace(/\s+/g, ' ');
  log('map 1 card:', card1);
  assert(/MAP 1 CLEARED/i.test(card1) && /950 pts/i.test(card1), 'solo map result card shows clear + score');
  await shot('v6-sling-map1-clear.png');

  /* Map 2 — Twin Towers: 2 shots, 1 bird left. Score: +100 +200 +500 +150 = +950 → 1900 */
  await page.waitForFunction(
    () => {
      const el = document.querySelector('.sling-battlefield');
      return el && el.getAttribute('data-phase') === 'play' && el.getAttribute('data-round') === '2' && el.getAttribute('data-pending') === '0';
    },
    null,
    { timeout: 9000 },
  );
  await sleep(300);
  assert((await readSling()).score === 950, 'map 2 starts with map 1 score carried over');
  await shot('v6-sling-map2-start.png');
  await fireAndWaitShot(0, 0.19);
  st = await readSling();
  log('map 2 shot 1:', { birds: st.birds, pigs: st.pigs, score: st.score });
  assert(st.score === 1050 && st.pigs === 1, 'map 2 shot 1 knocks 1 pig (+100)');
  await fireAndWaitShot(30, 0.49, { final: true });
  st = await readSling();
  log('map 2 cleared:', { phase: st.phase, maps: st.maps, score: st.score });
  assert(st.phase === 'result' && st.maps === 2 && st.score === 1900, 'map 2 cleared for 1900 total');

  /* Map 3 — Stone Fort: 1-shot domino clear, 2 birds left. +300 +500 +300 = +1100 → 3000 → run complete */
  await page.waitForFunction(
    () => {
      const el = document.querySelector('.sling-battlefield');
      return el && el.getAttribute('data-phase') === 'play' && el.getAttribute('data-round') === '3' && el.getAttribute('data-pending') === '0';
    },
    null,
    { timeout: 9000 },
  );
  await sleep(300);
  await shot('v6-sling-map3-start.png');
  await dragSling(0, 0.37);
  await page.waitForSelector('.winner-screen', { timeout: 9000 });
  await sleep(800);
  const title = (await page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const score = await page.locator('.final-score').innerText();
  const summary = (await page.locator('.final-summary').innerText()).replace(/\s+/g, ' ');
  const best = (await page.locator('.solo-best-strip').innerText()).replace(/\s+/g, ' ');
  log('FOWL PLAY solo winner:', title, '| score:', score, '|', summary, '|', best);
  assert((await page.locator('.winner-solo').count()) === 1, 'fowl solo completes into NICE RUN winner');
  assert(/NICE\s+RUN/i.test(title), 'solo winner title');
  assert(score === '3000', `perfect 3-map run scores 3000 (got ${score})`);
  assert(/3 of 3 maps · 3000 pts/i.test(summary), 'summary reports 3 of 3 maps');
  assert(/NEW PERSONAL BEST/i.test(best), 'first run sets personal best');
  await assertNoPageScroll('fowl solo winner');
  await shot('v6-sling-winner.png');

  await backToSoloLobby();
  const chip = (await page.locator('[data-solo-card="sling"] .solo-best-chip').innerText().catch(() => '')).replace(/\s+/g, ' ');
  log('fowl play lobby chip after run:', chip);
  assert(/BEST\s+3000/i.test(chip), 'solo lobby stores Fowl Play best 3000');
  await shot('v6-solo-lobby-fowl-best.png');

  /* Out-of-birds run end: 3 weak shots on map 1 → run over, best stays 3000 */
  await page.locator('[data-solo-card="sling"]').click();
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-solo-play]');
    return b && !b.disabled;
  }, null, { timeout: 5000 });
  await page.locator('[data-solo-play]').click();
  await page.waitForSelector('.sling-screen', { timeout: 10000 });
  await sleep(500);
  for (let i = 0; i < 3; i++) {
    const before = await readSling();
    const expectBirds = before.birds - 1;
    await dragSling(0, 0.15);
    if (i < 2) {
      await page.waitForFunction(
        (eb) => {
          const el = document.querySelector('.sling-battlefield');
          return !!el && Number(el.getAttribute('data-birds')) === eb && el.getAttribute('data-pending') === '0';
        },
        expectBirds,
        { timeout: 7000 },
      );
    } else {
      await page.waitForSelector('.winner-screen', { timeout: 9000 });
    }
    await sleep(150);
  }
  await sleep(700);
  const title2 = (await page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const score2 = await page.locator('.final-score').innerText();
  const summary2 = (await page.locator('.final-summary').innerText()).replace(/\s+/g, ' ');
  const best2 = (await page.locator('.solo-best-strip').innerText()).replace(/\s+/g, ' ');
  log('FOWL PLAY out-of-birds run:', title2, '| score:', score2, '|', summary2, '|', best2);
  assert(/NICE\s+RUN/i.test(title2) && score2 === '0' && /0 of 3 maps/i.test(summary2), 'out-of-birds ends run with 0 maps / 0 pts');
  assert(/PERSONAL BEST/i.test(best2) && /3000/.test(best2), 'best stays 3000 after a weaker run');
  await shot('v6-sling-run-over.png');
  await backToSoloLobby();
}

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
process.exit(0);
