import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { bubbleGroupAt, popBubbleGroup } from '../shared/src/index.ts';

/**
 * Wave-4 E2E: Drop Four, Memory Match, Merge Up + Solo mode + non-scrolling layout.
 * Defaults to local server :4000, or pass BASE_URL for the static Pages build.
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
}, 460_000).unref();

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERT: ' + msg);
}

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
async function mk(tag, width = 390, height = 844) {
  const ctx = await browser.newContext({
    viewport: { width, height },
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

async function scrollInfo(page) {
  return page.evaluate(() => ({
    innerH: window.innerHeight,
    docH: document.documentElement.scrollHeight,
    bodyH: document.body.scrollHeight,
    bodyOverflow: getComputedStyle(document.body).overflowY,
  }));
}
async function assertNoPageScroll(page, label) {
  const info = await scrollInfo(page);
  assert(
    info.docH <= info.innerH + 1 && info.bodyH <= info.innerH + 1 && info.bodyOverflow === 'hidden',
    `${label}: page must not scroll vertically (${JSON.stringify(info)})`,
  );
}

/* Safe-area sanity: some edge-to-edge in-app browsers report absurd env(safe-area-inset-*) values. */
{
  const N = await mk('SAFE', 360, 760);
  const cdp = await N.ctx.newCDPSession(N.page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 170, bottom: 90, left: 0, right: 0 } });
  await N.page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await N.page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
  await sleep(600);
  const bogus = await N.page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    return {
      rawTop: getComputedStyle(document.documentElement).getPropertyValue('--safe-top').trim(),
      rawBottom: getComputedStyle(document.documentElement).getPropertyValue('--safe-bottom').trim(),
      logoTop: Math.round(rect('.logo')?.top ?? -1),
      topbarH: Math.round(rect('.topbar')?.height ?? -1),
      entryBottom: Math.round(rect('.entry-card')?.bottom ?? 9999),
      innerH: window.innerHeight,
      docH: document.documentElement.scrollHeight,
    };
  });
  log('bogus safe-area clamped:', bogus);
  assert(
    parseFloat(bogus.rawTop) <= 12 && parseFloat(bogus.rawBottom) <= 8 && bogus.logoTop <= 40 && bogus.topbarH <= 66,
    'oversized safe-area inset is clamped so header stays at the top',
  );
  assert(bogus.entryBottom <= bogus.innerH && bogus.docH <= bogus.innerH + 1, 'landing fits with clamped inset');
  await shot(N.page, 'v4-safe-clamped.png');

  const topLayout = await N.page.evaluate(() => {
    const tb = document.querySelector('.landing-screen .topbar')?.getBoundingClientRect();
    const hero = document.querySelector('.hero')?.getBoundingClientRect();
    return {
      compact: document.documentElement.classList.contains('vp-compact'),
      chips: getComputedStyle(document.querySelector('.hero-games')).display,
      gap: Math.round((hero?.top ?? 0) - (tb?.bottom ?? 0)),
      entryBottom: Math.round(document.querySelector('.entry-card')?.getBoundingClientRect().bottom ?? 0),
      innerH: window.innerHeight,
    };
  });
  log('top layout (360x760):', topLayout);
  assert(topLayout.compact && topLayout.chips === 'none', 'JS height class compacts short visible viewports');
  assert(topLayout.gap >= -2 && topLayout.gap <= 16, `hero sits directly under the topbar (gap ${topLayout.gap})`);
  assert(topLayout.entryBottom <= topLayout.innerH, 'entry card fully on screen');

  // Real notched-phone insets are preserved so the status bar is still cleared.
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 20, left: 0, right: 0 } });
  await N.page.reload({ waitUntil: 'domcontentloaded' });
  await N.page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
  await sleep(600);
  const legit = await N.page.evaluate(() => {
    const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
    return {
      varTop: getComputedStyle(document.documentElement).getPropertyValue('--safe-top').trim(),
      logoTop: Math.round(rect('.logo')?.top ?? -1),
      entryBottom: Math.round(rect('.entry-card')?.bottom ?? 9999),
      innerH: window.innerHeight,
      docH: document.documentElement.scrollHeight,
    };
  });
  log('legit notch safe-area kept:', legit);
  assert(Math.abs(parseFloat(legit.varTop) - 47) <= 1 && legit.logoTop >= 40, 'legit notch inset is preserved');
  assert(legit.entryBottom <= legit.innerH && legit.docH <= legit.innerH + 1, 'landing still fits with a real notch');

  // Soft keyboard: focusing an input releases the landing into normal scroll flow
  // so the form is reachable instead of clipping into blank background.
  await N.page.locator('#player-name').click();
  await sleep(280);
  assert(await N.page.evaluate(() => document.documentElement.classList.contains('is-typing')), 'typing mode engages on focus');
  await N.page.setViewportSize({ width: 360, height: 360 });
  await sleep(400);
  const typing = await N.page.evaluate(() => {
    const entry = document.querySelector('.entry-card')?.getBoundingClientRect();
    const input = document.querySelector('#player-name')?.getBoundingClientRect();
    return {
      cls: document.documentElement.classList.contains('is-typing'),
      innerH: window.innerHeight,
      scrollH: document.documentElement.scrollHeight,
      entryH: Math.round(entry?.height ?? 0),
      inputTop: Math.round(input?.top ?? 9999),
      inputBottom: Math.round(input?.bottom ?? 9999),
      overflow: getComputedStyle(document.querySelector('.landing-screen')).overflow,
    };
  });
  log('soft-keyboard typing mode @360px tall:', typing);
  assert(typing.cls && typing.overflow === 'visible', 'typing mode flows the landing while keyboard is open');
  assert(typing.entryH >= 280 && typing.inputTop >= 0 && typing.inputBottom <= typing.innerH, 'focused field stays visible above the keyboard');
  assert(typing.scrollH > typing.innerH, 'form can scroll above the keyboard');
  await N.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await sleep(200);
  const canReachButton = await N.page.evaluate(() => {
    const b = document.querySelector('.entry-card .btn-coral')?.getBoundingClientRect();
    return !!b && b.top >= 0 && b.bottom <= window.innerHeight;
  });
  assert(canReachButton, 'start-room button scrolls into view above the keyboard');
  await N.page.evaluate(() => document.activeElement?.blur());
  await N.page.setViewportSize({ width: 360, height: 760 });
  await sleep(500);
  const restored = await N.page.evaluate(() => ({
    typing: document.documentElement.classList.contains('is-typing'),
    scrollY: Math.round(window.scrollY),
    docH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
  }));
  assert(!restored.typing && restored.scrollY === 0 && restored.docH <= restored.innerH + 1, 'blur restores the fixed one-screen landing');
  await N.ctx.close();
}

/* ====================================================================== */
/* 0. Small-phone non-scroll sanity (landing + lobby @ 360×640)           */
/* ====================================================================== */

{
  const S = await mk('SMALL', 360, 640);
  await S.page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await S.page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
  await sleep(600);
  await assertNoPageScroll(S.page, 'small landing');
  await shot(S.page, 'v4-landing-360x640.png');
  await S.page.locator('#player-name').fill('Pocket');
  await S.page.getByRole('button', { name: /START A ROOM/ }).click();
  await S.page.waitForSelector('.lobby-screen', { timeout: 15000 });
  await sleep(450);
  await assertNoPageScroll(S.page, 'small lobby');
  await shot(S.page, 'v4-lobby-360x640.png');
  await S.ctx.close();
  log('small viewport landing + lobby: one screen, no page scroll');
}

/* ====================================================================== */
/* 1. Duo room setup                                                       */
/* ====================================================================== */

const A = await mk('A');
const B = await mk('B');
await A.page.goto(BASE, { waitUntil: 'domcontentloaded' });
await A.page.waitForSelector('.settings .icon-btn', { timeout: 45000 });
await sleep(500);
await assertNoPageScroll(A.page, 'landing');
await A.page.locator('#player-name').fill('Alex');
await A.page.getByRole('button', { name: /START A ROOM/ }).click();
await A.page.waitForSelector('.lobby-screen', { timeout: 15000 });
const code = (await A.page.locator('.room-code-big').innerText()).trim();
const lobbyCount = await A.page.locator('.game-card').count();
log('room:', code, '| lobby game cards:', lobbyCount);
assert(lobbyCount === 14, `lobby lists 14 games (got ${lobbyCount})`);
assert((await A.page.locator('.game-solo-chip').count()) === 5, 'lobby badges 5 solo-ready games');

await B.page.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}room=${code}`, { waitUntil: 'domcontentloaded' });
await B.page.waitForSelector('.invite-banner', { timeout: 25000 });
await B.page.locator('#player-name').fill('Sam');
await B.page.getByRole('button', { name: 'JOIN', exact: true }).click();
await A.page.waitForSelector('.player-card-p2', { timeout: 15000 });
await B.page.waitForSelector('.lobby-screen', { timeout: 15000 });
await sleep(450);
await assertNoPageScroll(A.page, 'duo lobby 390x844');
await shot(A.page, 'v4-lobby-duo.png');
{
  const grid = await A.page.locator('.game-grid').evaluate((el) => ({
    clientH: el.clientHeight,
    scrollH: el.scrollHeight,
    cards: el.querySelectorAll('.game-card').length,
  }));
  log('duo lobby picker:', grid);
  assert(grid.cards === 14, 'all 14 game cards rendered in picker');
  assert(grid.scrollH > grid.clientH, 'picker is the inner scroll area on 844');
  await A.page.locator('.game-grid').evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await sleep(250);
  await shot(A.page, 'v4-lobby-duo-picker-bottom.png');
  await A.page.locator('.game-grid').evaluate((el) => {
    el.scrollTop = 0;
  });
}

async function startGame(title, id) {
  const card = A.page.locator(`.game-card[data-game-id="${id}"]`);
  await card.scrollIntoViewIfNeeded();
  await sleep(90);
  let picked = false;
  for (let attempt = 0; attempt < 3 && !picked; attempt++) {
    await card.click({ timeout: 3000 }).catch(() => {});
    picked = await A.page
      .waitForFunction((gid) => !!document.querySelector(`.game-card[data-game-id="${gid}"].is-selected`), id, { timeout: 1800 })
      .then(() => true)
      .catch(() => false);
  }
  const selected = await A.page.locator('.game-card.is-selected .game-title').innerText().catch(() => 'NONE');
  assert(picked && selected.includes(title), `host picked ${title} (selected: ${selected})`);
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
  await sleep(400);
}

/* ====================================================================== */
/* 2. DROP FOUR — best of 3, A wins 2-0 via two scripted lines            */
/* ====================================================================== */

await startGame('Drop Four', 'drop4');
await Promise.all([
  A.page.waitForSelector('.drop4-screen', { timeout: 15000 }),
  B.page.waitForSelector('.drop4-screen', { timeout: 15000 }),
]);
await sleep(550);
await shot(A.page, 'v4-drop4-start.png');
await shot(B.page, 'v4-drop4-start-b.png');
await assertNoPageScroll(A.page, 'drop4 game screen');
{
  const readDrop = (page) =>
    page.evaluate(() => {
      const el = document.querySelector('[data-drop4-board]');
      if (!el) return null;
      return {
        phase: el.getAttribute('data-phase'),
        turn: Number(el.getAttribute('data-turn')),
        round: Number(el.getAttribute('data-round')),
        rounds: el.getAttribute('data-rounds').split(',').map(Number),
        cells: el.getAttribute('data-cells'),
      };
    });
  const plans = {
    1: { 1: [3, 3, 3, 3], 2: [0, 0, 0] },
    2: { 1: [1, 2, 3, 4], 2: [0, 6, 0, 6] },
    3: { 1: [3, 3, 3, 3], 2: [0, 0, 0] },
  };
  let seenRound = 0;
  let idx = { 1: 0, 2: 0 };
  let lastKey = '';
  let lastResultShot = 0;
  let midShot = false;
  let clicks = 0;
  const start = Date.now();
  while (Date.now() - start < 110_000) {
    if (await A.page.locator('.winner-screen').count()) break;
    const st = await readDrop(A.page);
    if (!st) {
      await sleep(120);
      continue;
    }
    if (st.round !== seenRound) {
      seenRound = st.round;
      idx = { 1: 0, 2: 0 };
    }
    if (st.phase === 'result') {
      if (lastResultShot !== st.round) {
        await sleep(380);
        await shot(A.page, `v4-drop4-result-r${st.round}.png`);
        lastResultShot = st.round;
        const card = await A.page.locator('.drop4-result-wrap .echo-result-card').innerText().catch(() => 'no card');
        log(`drop4 round ${st.round} result:`, card.replace(/\s+/g, ' ').slice(0, 120));
      }
      await sleep(130);
      continue;
    }
    const key = `${st.round}:${st.cells}`;
    if (lastKey === key) {
      await sleep(90);
      continue;
    }
    const who = st.turn;
    const col = plans[st.round]?.[who]?.[idx[who]];
    assert(col !== undefined, `drop4 plan has a move for round ${st.round} slot ${who}`);
    const page = who === 1 ? A.page : B.page;
    await page.locator(`.drop4-col[data-col="${col}"]`).click({ timeout: 2500 });
    clicks += 1;
    idx[who] += 1;
    lastKey = key;
    let changed = false;
    for (let i = 0; i < 24; i++) {
      await sleep(70);
      const after = await readDrop(A.page).catch(() => null);
      if (!after) break;
      if (after.cells !== st.cells || after.phase !== st.phase) {
        changed = true;
        break;
      }
    }
    if (!changed) {
      lastKey = '';
      idx[who] -= 1;
    }
    if (!midShot && clicks >= 4) {
      await sleep(60);
      await shot(A.page, 'v4-drop4-mid.png');
      midShot = true;
    }
  }
  log('drop4 clicks:', clicks);
  await A.page.waitForSelector('.winner-screen', { timeout: 15000 });
  await sleep(800);
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const firstScore = await A.page.locator('.final-card-p1 .final-score').innerText();
  log('DROP FOUR winner:', title, '| series:', series, '| rounds score:', firstScore);
  assert(firstScore === '2', `Alex wins two Drop Four rounds (got ${firstScore})`);
  assert(/Alex\s+1\s+—\s+0\s+Sam/.test(series), 'Drop Four game counts as one series win');
  await assertNoPageScroll(A.page, 'drop4 winner');
  await shot(A.page, 'v4-drop4-winner.png');
  await backToLobby(A, B);
}

/* ====================================================================== */
/* 3. MEMORY MATCH — shared 4×4 board, both players take turns            */
/* ====================================================================== */

const readMemory = (page) =>
  page.evaluate(() => {
    const b = document.querySelector('[data-memory-board]');
    if (!b) return null;
    const cards = [...document.querySelectorAll('.memory-card')];
    cards.sort((a, c) => Number(a.getAttribute('data-memory-index')) - Number(c.getAttribute('data-memory-index')));
    return {
      phase: b.getAttribute('data-phase'),
      turn: Number(b.getAttribute('data-turn')),
      pairs: b.getAttribute('data-pairs').split(',').map(Number),
      flips: b.getAttribute('data-flips').split(',').map(Number),
      revealed: (b.getAttribute('data-revealed') || '').split(',').filter(Boolean).map(Number),
      states: cards.map((c) => c.getAttribute('data-state')),
      icons: cards.map((c) => c.getAttribute('data-icon') || ''),
    };
  });

async function playMemory(pages, { solo }) {
  const known = new Map();
  const A = pages.A;
  const B = pages.B;
  let clicks = 0;
  let midShot = false;
  const start = Date.now();
  let idle = 0;
  while (Date.now() - start < 120_000) {
    if (await A.locator('.winner-screen').count()) break;
    const st = await readMemory(A);
    if (!st) {
      await sleep(100);
      continue;
    }
    for (let i = 0; i < st.states.length; i++) {
      if ((st.states[i] === 'up' || st.states[i] === 'matched') && st.icons[i]) known.set(i, st.icons[i]);
    }
    if (!midShot && st.pairs[0] + st.pairs[1] >= 2) {
      await sleep(60);
      await shot(A, 'v4-memory-mid.png');
      midShot = true;
    }
    if (st.phase !== 'play') {
      await sleep(90);
      continue;
    }
    const hidden = st.states.map((s, i) => (s === 'hidden' ? i : -1)).filter((i) => i >= 0);
    if (!hidden.length) {
      await sleep(110);
      if (++idle > 80) break;
      continue;
    }
    idle = 0;
    const turn = solo ? 1 : st.turn;
    const page = turn === 1 ? A : B;
    let pick;
    if (st.revealed.length === 0) {
      if (turn === 1) {
        const byIcon = new Map();
        let pair = null;
        for (const i of hidden) {
          const ic = known.get(i);
          if (!ic) continue;
          if (byIcon.has(ic)) {
            pair = [byIcon.get(ic), i];
            break;
          }
          byIcon.set(ic, i);
        }
        pick = pair ? pair[0] : (hidden.find((i) => !known.has(i)) ?? hidden[0]);
      } else {
        pick = hidden[0];
      }
    } else {
      const first = st.revealed[0];
      const firstIcon = known.get(first) ?? st.icons[first];
      const candidates = hidden.filter((i) => i !== first);
      if (!candidates.length) {
        await sleep(100);
        continue;
      }
      if (turn === 1) {
        pick = candidates.find((i) => known.get(i) === firstIcon);
        if (pick === undefined) pick = candidates.find((i) => !known.has(i)) ?? candidates[0];
      } else {
        // Rival plays without memory (tries to avoid known pairs).
        pick = candidates.find((i) => known.has(i) && known.get(i) !== firstIcon) ?? candidates[0];
      }
    }
    await page.locator(`.memory-card[data-memory-index="${pick}"]`).click({ timeout: 2500 }).catch(() => {});
    clicks += 1;
    await sleep(115);
  }
  return clicks;
}

await startGame('Memory Match', 'memory');
await Promise.all([
  A.page.waitForSelector('.memory-screen', { timeout: 15000 }),
  B.page.waitForSelector('.memory-screen', { timeout: 15000 }),
]);
await sleep(550);
await assertNoPageScroll(A.page, 'memory screen');
await shot(A.page, 'v4-memory-start.png');
{
  const startBoard = await readMemory(A.page);
  log('memory start:', { phase: startBoard.phase, turn: startBoard.turn, flips: startBoard.flips });
  assert(startBoard.phase === 'play' && startBoard.turn === 1, 'memory starts on P1 turn');
  // Hidden cards must not leak icons in the DOM.
  const leaked = await A.page.evaluate(() =>
    [...document.querySelectorAll('.memory-card')].filter(
      (c) => c.getAttribute('data-state') === 'hidden' && (c.getAttribute('data-icon') || '') !== '',
    ).length,
  );
  assert(leaked === 0, 'hidden memory cards do not leak icons in DOM');
  const clicks = await playMemory({ A: A.page, B: B.page }, { solo: false });
  log('memory duo clicks:', clicks);
  await A.page.waitForSelector('.winner-screen', { timeout: 15000 });
  await B.page.waitForSelector('.winner-screen', { timeout: 20000 }).catch(async (err) => {
    const diag = await B.page.evaluate(() => ({
      winner: !!document.querySelector('.winner-screen'),
      memory: !!document.querySelector('.memory-screen'),
      board: document.querySelector('[data-memory-board]')?.getAttribute('data-pairs'),
      title: document.querySelector('.winner-title')?.textContent ?? '',
      layer: document.querySelector('.app-layer')?.className,
    }));
    log('B did not show memory winner; diag:', diag);
    throw err;
  });
  await sleep(750);
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const cards = await A.page.locator('.final-card').allInnerTexts();
  log('MEMORY winner:', title, '| series:', series, '| cards:', cards.map((c) => c.replace(/\s+/g, ' ')).join(' || '));
  await assertNoPageScroll(A.page, 'memory winner');
  await shot(A.page, 'v4-memory-winner.png');
  await backToLobby(A, B);
}

/* ====================================================================== */
/* 4. MERGE UP — duo race, STOP ends runs, winner screen                  */
/* ====================================================================== */

const readMerge = (page) =>
  page.evaluate(() => {
    const el = document.querySelector('[data-merge-board]');
    if (!el) return null;
    return {
      grid: el.getAttribute('data-grid').split(',').map(Number),
      score: Number(el.getAttribute('data-score')),
      best: Number(el.getAttribute('data-best')),
      done: el.getAttribute('data-done') === '1',
      oppDone: el.getAttribute('data-opp-done') === '1',
      oppScore: Number(el.getAttribute('data-opp-score')),
    };
  });

await startGame('Merge Up', 'merge');
await Promise.all([
  A.page.waitForSelector('.merge-screen', { timeout: 15000 }),
  B.page.waitForSelector('.merge-screen', { timeout: 15000 }),
]);
await sleep(550);
await assertNoPageScroll(A.page, 'merge screen');
await shot(A.page, 'v4-merge-duo-start.png');
{
  const startA = await readMerge(A.page);
  const startB = await readMerge(B.page);
  log('merge start A:', startA.grid.join(','), '| B:', startB.grid.join(','));
  assert(startA.grid.length === 16 && startB.grid.length === 16, 'merge boards are 4x4');
  assert(startA.grid.filter((v) => v > 0).length === 2, 'merge starts with two tiles');

  // B plays one slide then stops.
  await B.page.locator('.merge-arrow[data-merge-dir="left"]').click();
  await sleep(260);
  await B.page.locator('.merge-arrow[data-merge-dir="up"]').click();
  await sleep(260);
  const afterB = await readMerge(B.page);
  log('merge B after 2 moves:', { score: afterB.score, best: afterB.best });
  await B.page.locator('[data-merge-stop]').click();
  for (let i = 0; i < 20; i++) {
    await sleep(100);
    if ((await readMerge(B.page)).done) break;
  }
  assert((await readMerge(B.page)).done, 'merge B stopped its run');
  const seesOppDone = await A.page.evaluate(() => document.querySelector('[data-merge-board]')?.getAttribute('data-opp-done') === '1');
  assert(seesOppDone, 'A sees rival marked done');

  // A slides via buttons and one swipe, trying to score, then stops.
  let scored = false;
  let moves = 0;
  const dirs = ['left', 'up', 'right', 'down', 'left', 'down', 'right', 'up', 'left', 'up'];
  for (const dir of dirs) {
    if (moves >= 3 && scored) break;
    const before = await readMerge(A.page);
    await A.page.locator(`.merge-arrow[data-merge-dir="${dir}"]`).click();
    await sleep(240);
    const after = await readMerge(A.page);
    moves += 1;
    if (after.score > before.score || after.grid.join() !== before.grid.join()) scored = true;
  }
  // Swipe check on the board (left swipe).
  const box = await A.page.locator('[data-merge-board]').boundingBox();
  const beforeSwipe = await readMerge(A.page);
  await A.page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5);
  await A.page.mouse.down();
  await A.page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5, { steps: 6 });
  await sleep(40);
  await A.page.mouse.up();
  await sleep(280);
  const afterSwipe = await readMerge(A.page);
  log('merge A moves:', moves, '| before/after swipe grid changed:', beforeSwipe.grid.join() !== afterSwipe.grid.join(), '| score:', afterSwipe.score, 'best:', afterSwipe.best);
  await shot(A.page, 'v4-merge-duo-mid.png');
  await A.page.locator('[data-merge-stop]').click();
  await A.page.waitForSelector('.winner-screen', { timeout: 9000 });
  await B.page.waitForSelector('.winner-screen', { timeout: 9000 });
  await sleep(750);
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const series = (await A.page.locator('.series-strip-val').innerText()).replace(/\s+/g, ' ');
  const cards = await A.page.locator('.final-card').allInnerTexts();
  log('MERGE winner:', title, '| series:', series, '| cards:', cards.map((c) => c.replace(/\s+/g, ' ')).join(' || '));
  await assertNoPageScroll(A.page, 'merge winner');
  await shot(A.page, 'v4-merge-winner.png');
  await backToLobby(A, B);
}

/* ====================================================================== */
/* 5. Leave duo room → both back on landing                               */
/* ====================================================================== */

await A.page.locator('.lobby-leave').click();
await A.page.waitForSelector('.landing-screen', { timeout: 9000 });
// Static host leaving closes the room → guest lands automatically.
// On the Node server the guest is promoted to host in the lobby → they leave too.
const bLanded = await B.page
  .waitForSelector('.landing-screen', { timeout: 4000 })
  .then(() => true)
  .catch(() => false);
if (!bLanded) {
  await B.page.waitForSelector('.lobby-screen', { timeout: 6000 });
  await B.page.locator('.lobby-leave').click();
  await B.page.waitForSelector('.landing-screen', { timeout: 9000 });
}
await sleep(450);
log('left duo room; both on landing');

/* ====================================================================== */
/* 6. SOLO MODE — Bubble Breaker, Memory Match, Merge Up                  */
/* ====================================================================== */

await A.page.locator('#player-name').fill('Alex');
await A.page.locator('[data-solo-button]').click();
await A.page.waitForSelector('.solo-lobby-screen', { timeout: 15000 });
await sleep(500);
await assertNoPageScroll(A.page, 'solo lobby');
assert((await A.page.locator('.solo-card').count()) === 5, 'solo lobby lists 5 solo games');
assert((await A.page.locator('.solo-cpu-chip').count()) === 1, 'only Tank advertises VS CPU');
assert((await A.page.locator('[data-solo-play]').isDisabled()), 'solo play disabled before picking');
await shot(A.page, 'v4-solo-lobby.png');

async function playSolo(gameId, screenSelector, shotName) {
  await A.page.locator(`[data-solo-card="${gameId}"]`).click();
  await A.page.waitForFunction((id) => document.querySelector(`[data-solo-card="${id}"]`)?.classList.contains('is-selected'), gameId, { timeout: 5000 });
  await A.page.locator('[data-solo-play]').click();
  await A.page.waitForSelector(screenSelector, { timeout: 10000 });
  await sleep(500);
  await shot(A.page, shotName);
  await assertNoPageScroll(A.page, `solo ${gameId} screen`);
  assert((await A.page.locator('.versus-header-solo').count()) === 1, `solo ${gameId} uses solo header`);
  assert((await A.page.locator('.score-pill-p2, .score-pill-empty').count()) === 0, `solo ${gameId} has no rival score pill`);
}

async function backToSoloLobby() {
  await A.page.locator('.winner-actions .btn-outline-light').click();
  await A.page.waitForSelector('.solo-lobby-screen', { timeout: 9000 });
  await sleep(400);
}

/* ---- 6a. Solo Bubble Breaker ---- */
await playSolo('bubble', '.bubble-screen', 'v4-solo-bubble.png');
assert((await A.page.locator('.bubble-side').count()) === 1, 'solo bubble hides rival strip');
await shot(A.page, 'v4-solo-bubble-start.png');
{
  const readBubble = () =>
    A.page.evaluate(() => {
      const cells = [...document.querySelectorAll('.bubble-cell')];
      cells.sort((a, b) => Number(a.getAttribute('data-bubble-index')) - Number(b.getAttribute('data-bubble-index')));
      return cells.map((c) => {
        const v = c.getAttribute('data-color');
        return v === '' || v == null ? -1 : Number(v);
      });
    });
  let moves = 0;
  let popped = 0;
  const start = Date.now();
  while (Date.now() - start < 70_000) {
    if (await A.page.locator('.winner-screen').count()) break;
    const board = await readBubble();
    let best = null;
    for (let i = 0; i < board.length; i++) {
      if (board[i] < 0) continue;
      const grp = bubbleGroupAt(board, i);
      if (grp.length > 1 && (!best || grp.length > best.len)) best = { index: i, len: grp.length };
    }
    if (!best) {
      await sleep(100);
      continue;
    }
    const sim = popBubbleGroup(board, best.index);
    popped += sim ? sim.popped : 0;
    await A.page.locator(`.bubble-cell[data-bubble-index="${best.index}"]`).click({ timeout: 2000 }).catch(() => {});
    moves += 1;
    await sleep(32);
  }
  log('solo bubble moves:', moves, '| bubbles:', popped);
  await A.page.waitForSelector('.winner-screen', { timeout: 12000 });
  await sleep(800);
  assert((await A.page.locator('.winner-solo').count()) === 1, 'solo bubble shows solo winner screen');
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const score = await A.page.locator('.final-score').innerText();
  const bestText = (await A.page.locator('.solo-best-strip').innerText()).replace(/\s+/g, ' ');
  log('SOLO BUBBLE winner:', title, '| score:', score, '| best strip:', bestText);
  assert(/NICE\s+RUN/.test(title), 'solo winner title NICE RUN.');
  assert(Number(score) > 0, 'solo bubble records a score');
  assert(/NEW PERSONAL BEST|PERSONAL BEST/.test(bestText), 'solo winner shows personal best');
  await assertNoPageScroll(A.page, 'solo bubble winner');
  await shot(A.page, 'v4-solo-bubble-winner.png');
  await backToSoloLobby();
  const bubbleBest = (await A.page.locator('[data-solo-card="bubble"] .solo-best-chip').innerText().catch(() => '')).replace(/\s+/g, ' ');
  log('solo lobby bubble best chip:', bubbleBest || 'none');
  assert(bubbleBest.includes(score), 'solo lobby shows stored personal best');
}

/* ---- 6b. Solo Memory Match ---- */
await playSolo('memory', '.memory-screen', 'v4-solo-memory.png');
{
  assert((await A.page.locator('.versus-header-solo').count()) === 1, 'solo memory header');
  assert((await A.page.locator('.memory-chip-opp').count()) === 0, 'solo memory hides rival chip');
  await shot(A.page, 'v4-solo-memory-start.png');
  const clicks = await playMemory({ A: A.page, B: B.page }, { solo: true });
  log('solo memory clicks:', clicks);
  await A.page.waitForSelector('.winner-screen', { timeout: 12000 });
  await sleep(800);
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const score = await A.page.locator('.final-score').innerText();
  const summary = await A.page.locator('.final-summary').innerText();
  const bestText = (await A.page.locator('.solo-best-strip').innerText()).replace(/\s+/g, ' ');
  log('SOLO MEMORY winner:', title, '| score:', score, '|', summary, '|', bestText);
  assert(/8 pairs/i.test(summary), 'solo memory summary shows all 8 pairs');
  assert(Number(score) > 0, 'solo memory has efficiency score');
  assert(/PERSONAL BEST/.test(bestText), 'solo memory shows best strip');
  await shot(A.page, 'v4-solo-memory-winner.png');
  await backToSoloLobby();
}

/* ---- 6c. Solo Merge Up + rematch + exit ---- */
await playSolo('merge', '.merge-screen', 'v4-solo-merge.png');
{
  const cycle = ['left', 'up', 'right', 'down'];
  let st = await readMerge(A.page);
  for (let i = 0; i < 28 && (st.score === 0 || i < 2); i++) {
    await A.page.locator(`.merge-arrow[data-merge-dir="${cycle[i % cycle.length]}"]`).click();
    await sleep(200);
    st = await readMerge(A.page);
  }
  log('solo merge after moves:', { score: st.score, best: st.best });
  assert(st.score > 0, 'solo merge scores by merging');
  await A.page.locator('[data-merge-stop]').click();
  await A.page.waitForSelector('.winner-screen', { timeout: 9000 });
  await sleep(750);
  const title = (await A.page.locator('.winner-title').innerText()).replace(/\s+/g, ' ');
  const score = await A.page.locator('.final-score').innerText();
  const summary = (await A.page.locator('.final-summary').innerText()).replace(/\s+/g, ' ');
  log('SOLO MERGE winner:', title, '| score:', score, '|', summary);
  assert(/NICE\s+RUN/.test(title) && Number(score) === st.score, 'solo merge winner matches score');
  await shot(A.page, 'v4-solo-merge-winner.png');

  // Rematch starts instantly (no countdown) in solo.
  await A.page.locator('.winner-actions .btn-acid').click();
  await A.page.waitForSelector('.merge-screen', { timeout: 9000 });
  const countdownSeen = await A.page.locator('.countdown-screen').count();
  await sleep(450);
  const fresh = await readMerge(A.page);
  log('solo rematch fresh state:', { score: fresh.score, tiles: fresh.grid.filter((v) => v > 0).length, countdownSeen });
  assert(fresh.score === 0 && fresh.grid.filter((v) => v > 0).length === 2, 'solo rematch restarts fresh instantly');
  await A.page.locator('[data-merge-stop]').click();
  await A.page.waitForSelector('.winner-screen', { timeout: 9000 });
  await sleep(500);
  await A.page.locator('.winner-actions .btn-outline-light').click();
  await A.page.waitForSelector('.solo-lobby-screen', { timeout: 9000 });
  await sleep(350);
  await shot(A.page, 'v4-solo-lobby-bests.png');
  await A.page.locator('.solo-leave').click();
  await A.page.waitForSelector('.landing-screen', { timeout: 9000 });
  await sleep(400);
  log('solo exit back to landing OK');
}

console.log('\n=== CONSOLE LOGS ===\n' + (logs.length ? logs.join('\n') : 'none'));
await Promise.race([browser.close().catch(() => {}), sleep(1500)]);
process.exit(0);
