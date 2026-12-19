import {
  BUBBLE_COLS,
  BUBBLE_ROWS,
  DOODLE_PROMPTS,
  MIND_PROMPTS,
  QUIZ_SEEDS,
  GAMES,
  ECHO_TARGET_WINS,
  GRID_SIZE,
  GRID_TARGET_WINS,
  GRID_WIN_LENGTH,
  RPS_TARGET_WINS,
  SLING_BIRDS,
  SLING_LAYOUTS,
  SLING_TARGET_WINS,
  TANK_MAX_HP,
  TANK_TANKS_X,
  TANK_TERRAIN_SAMPLES,
  TANK_TARGET_WINS,
  bubbleGroupAt,
  bubbleHasMoves,
  createBubbleGrid,
  createTankTerrain,
  hintPattern,
  isGuessCorrect,
  levenshtein,
  pickDoodleOptions,
  pickMindPrompts,
  pickQuizQuestions,
  popBubbleGroup,
  secureRandomInt,
  secureRandomString,
  simulateSlingShot,
  simulateTankShot,
  terrainHeightAt,
} from '../shared/src/index.ts';

let problems = 0;
const check = (cond, msg) => { if (!cond) { problems++; console.error('FAIL:', msg); } };

// Quiz data integrity
const qSeen = new Set();
for (const s of QUIZ_SEEDS) {
  check(typeof s.q === 'string' && s.q.length > 8, 'question text: ' + s.q);
  check(s.wrong.length === 3, '3 wrong options: ' + s.q);
  const opts = [s.correct, ...s.wrong].map((o) => o.trim().toLowerCase());
  check(new Set(opts).size === 4, 'duplicate options: ' + s.q);
  check(!qSeen.has(s.q), 'duplicate question: ' + s.q);
  qSeen.add(s.q);
}
check(QUIZ_SEEDS.length >= 100, 'quiz pool size: ' + QUIZ_SEEDS.length);

// Runtime quiz building
for (let i = 0; i < 30; i++) {
  const qs = pickQuizQuestions(8);
  check(qs.length === 8, '8 questions');
  check(new Set(qs.map((q) => q.q)).size === 8, 'no duplicate questions per game');
  for (const q of qs) {
    check(q.options.length === 4, '4 options');
    check(q.answer >= 0 && q.answer < 4, 'answer index');
    check(new Set(q.options).size === 4, 'shuffled options unique');
  }
}

// Doodle data integrity
const dSeen = new Set();
const tiers = { 1: 0, 2: 0, 3: 0 };
for (const p of DOODLE_PROMPTS) {
  check(!dSeen.has(p.word.toLowerCase()), 'duplicate doodle word: ' + p.word);
  dSeen.add(p.word.toLowerCase());
  tiers[p.difficulty]++;
  check(hintPattern(p.word, 0).includes('•'), 'hint 0: ' + p.word);
  check(isGuessCorrect(p.word, p.word), 'self guess: ' + p.word);
  check(isGuessCorrect(p.word.toUpperCase() + '!', p.word), 'normalized guess: ' + p.word);
}
check(tiers[1] === 40 && tiers[2] === 40 && tiers[3] === 40, 'doodle tiers balanced: ' + JSON.stringify(tiers));

// Guessing behavior
check(isGuessCorrect('piza', 'pizza'), 'typo tolerance pizza');
check(isGuessCorrect('hot air baloon', 'hot air balloon'), 'typo tolerance phrase');
check(!isGuessCorrect('cat', 'dog'), 'not equal');
check(isGuessCorrect('avocado', 'avocado'), 'exact');
check(levenshtein('kitten', 'sitting') === 3, 'levenshtein sanity');
check(!isGuessCorrect('piz', 'pizza'), 'too short guess not accepted');

// Doodle options distribution
for (let i = 0; i < 50; i++) {
  const opts = pickDoodleOptions();
  check(opts.length === 3 && opts[0].points === 1 && opts[1].points === 2 && opts[2].points === 3, 'doodle options tiers');
}

console.log(
  `Quiz seeds: ${QUIZ_SEEDS.length} | Doodle prompts: ${DOODLE_PROMPTS.length} (easy ${tiers[1]}, medium ${tiers[2]}, hard ${tiers[3]}) | Mind prompts: ${MIND_PROMPTS.length} | Games: ${GAMES.length}`,
);
console.log(`Sample patterns: ${hintPattern('pizza', 0)} | ${hintPattern('pizza', 1)} | ${hintPattern('hot air balloon', 2)}`);

// Mind Match data integrity
const mSeen = new Set();
for (const p of MIND_PROMPTS) {
  check(p.options.length === 4, 'mind 4 options: ' + p.prompt);
  check(new Set(p.options.map((o) => o.toLowerCase())).size === 4, 'mind unique options: ' + p.prompt);
  check(p.options.every((o) => typeof o === 'string' && o.trim().length > 0), 'mind non-empty option: ' + p.prompt);
  check(!mSeen.has(p.prompt), 'duplicate mind prompt: ' + p.prompt);
  mSeen.add(p.prompt);
  check(p.tag.length > 0 && p.tag === p.tag.toUpperCase(), 'mind tag uppercase: ' + p.prompt);
}
check(MIND_PROMPTS.length >= 40, 'mind prompt pool: ' + MIND_PROMPTS.length);
for (let i = 0; i < 20; i++) {
  const picked = pickMindPrompts(8);
  check(picked.length === 8 && new Set(picked.map((p) => p.prompt)).size === 8, 'mind pick 8 unique');
  check(picked.every((p) => p.options.length === 4), 'mind picked options');
}

// Catalog sanity: every advertised game has unique id + copy
check(GAMES.length === 11, 'GAMES has 11 entries');
check(new Set(GAMES.map((g) => g.id)).size === GAMES.length, 'unique game ids');
check(GAMES.every((g) => g.title && g.tag && g.blurb && g.icon), 'game meta complete');
check(new Set(GAMES.map((g) => g.icon)).size === GAMES.length, 'unique game icons');

/* ------------------------------ Tank Tussle ------------------------------ */
for (const seed of [1, 42, 987654321]) {
  const terrain = createTankTerrain(seed);
  check(terrain.length === TANK_TERRAIN_SAMPLES, 'tank terrain sample count');
  check(
    terrain.every((h) => h >= 600 && h <= 770),
    'tank terrain in bounds',
  );
  const hL = terrainHeightAt(terrain, TANK_TANKS_X[0]);
  const hR = terrainHeightAt(terrain, TANK_TANKS_X[1]);
  check(Math.abs(hL - hR) < 1.5, 'tank pads level');
  const shot = simulateTankShot({ slot: 1, angle: 45, power: 0.7, terrain, tanksX: TANK_TANKS_X, wind: 1 });
  check(shot.path.length >= 4 && shot.path.length % 2 === 0, 'tank path pairs');
  check(shot.damage[0] === 0 || shot.damage[1] === 0, 'tank single-side damage');
  check(shot.flightMs >= 180 && shot.flightMs < 6500, 'tank flight time sane');
  // Zero-power lob still legal, clamps input
  const weird = simulateTankShot({ slot: 2, angle: 999, power: -5, terrain, tanksX: TANK_TANKS_X, wind: -3 });
  check(Number.isFinite(weird.impactX) && Number.isFinite(weird.impactY), 'tank clamps bad input');
}
check(TANK_TARGET_WINS === 2 && TANK_MAX_HP === 100, 'tank match rules');
{
  // Sanity: at least one direct-hit solution exists for each side on a fixed map.
  const terrain = createTankTerrain(12345);
  for (const slot of [1, 2]) {
    let hit = false;
    for (let angle = 10; angle <= 80 && !hit; angle += 2) {
      for (let power = 0.3; power <= 1 && !hit; power += 0.02) {
        const out = simulateTankShot({ slot, angle, power, terrain, tanksX: TANK_TANKS_X, wind: 1 });
        if (out.hitSlot === (slot === 1 ? 2 : 1) && out.damage[slot === 1 ? 1 : 0] >= 30) hit = true;
      }
    }
    check(hit, `tank slot ${slot} can land meaningful damage`);
  }
}

/* ------------------------------- Fowl Play ------------------------------- */
check(SLING_TARGET_WINS === 2 && SLING_BIRDS === 3 && SLING_LAYOUTS.length === 3, 'sling rules');
for (let li = 0; li < SLING_LAYOUTS.length; li++) {
  const layout = SLING_LAYOUTS[li];
  const ids = layout.map((o) => o.id);
  check(new Set(ids).size === ids.length, `sling layout ${li + 1} unique ids`);
  const pigs = layout.filter((o) => o.kind === 'pig');
  check(pigs.length === 3, `sling layout ${li + 1} three pigs`);
  const idSet = new Set(ids);
  check(
    layout.every((o) => o.held.every((h) => idSet.has(h))),
    `sling layout ${li + 1} held refs resolve`,
  );
  // A lob that lands short knocks nothing.
  const weak = simulateSlingShot({ layout, alive: ids, angle: 0, power: 0.15 });
  check(weak.knockedIds.length === 0, `sling layout ${li + 1} short shot knocks nothing`);
  // Collapse closure: anything held by a knocked piece is knocked too.
  for (const [angle, power] of [
    [0, 0.37],
    [30, 0.5],
    [55, 0.6],
    [20, 0.85],
  ] as const) {
    const out = simulateSlingShot({ layout, alive: ids, angle, power });
    const knocked = new Set(out.knockedIds);
    check(
      out.knockedIds.every((id) => idSet.has(id)),
      `sling layout ${li + 1} knocked ids valid`,
    );
    for (const o of layout) {
      if (!knocked.has(o.id)) continue;
      check(
        o.held.every((h) => knocked.has(h)),
        `sling layout ${li + 1} collapse closure (${o.id} -> ${o.held.join(',')})`,
      );
    }
    check(out.path.length % 2 === 0 && out.flightMs >= 160, `sling layout ${li + 1} path/time`);
  }
}
{
  // Authored solution checks: Hut clears in 2 birds, Stone Fort topples in 1.
  const hut = SLING_LAYOUTS[0];
  const hutAlive = hut.map((o) => o.id);
  const s1 = simulateSlingShot({ layout: hut, alive: hutAlive, angle: 0, power: 0.37 });
  const pigs1 = s1.knockedIds.filter((id) => hut.find((o) => o.id === id)?.kind === 'pig');
  check(pigs1.length === 2, `hut first shot drops 2 pigs (got ${pigs1.length})`);
  const alive2 = hutAlive.filter((id) => !s1.knockedIds.includes(id));
  const s2 = simulateSlingShot({ layout: hut, alive: alive2, angle: 0, power: 0.51 });
  const pigs2 = s2.knockedIds.filter((id) => hut.find((o) => o.id === id)?.kind === 'pig');
  check(pigs2.length === 1, 'hut second shot drops last pig');
  const fort = SLING_LAYOUTS[2];
  const fortOut = simulateSlingShot({ layout: fort, alive: fort.map((o) => o.id), angle: 0, power: 0.37 });
  check(
    fortOut.knockedIds.filter((id) => fort.find((o) => o.id === id)?.kind === 'pig').length === 3,
    'stone fort domino clear',
  );
}

/* ----------------------------- Bubble Breaker ---------------------------- */
check(BUBBLE_COLS === 8 && BUBBLE_ROWS === 10, 'bubble dimensions');
for (const seed of [1, 98765, 424242]) {
  const grid = createBubbleGrid(seed);
  check(grid.length === BUBBLE_COLS * BUBBLE_ROWS, 'bubble grid length');
  check(grid.every((v) => Number.isInteger(v) && v >= 0 && v < 4), 'bubble colors valid');
  check(bubbleHasMoves(grid), 'bubble grid starts with moves');
  // Find first group of 2+.
  let pick = -1;
  for (let i = 0; i < grid.length; i++) {
    if (bubbleGroupAt(grid, i).length >= 2) {
      pick = i;
      break;
    }
  }
  check(pick >= 0, 'bubble group found');
  const group = bubbleGroupAt(grid, pick);
  const res = popBubbleGroup(grid, pick);
  check(res !== null, 'bubble pop succeeds');
  if (res) {
    check(res.popped === group.length, 'bubble popped count matches group');
    check(res.points === group.length * (group.length - 1) * 10, 'bubble score formula');
    check(res.grid.length === grid.length, 'bubble grid size preserved');
    // Gravity + left collapse invariants: per column filled from bottom; no gaps between columns.
    let sawEmptyCol = false;
    for (let c = 0; c < BUBBLE_COLS; c++) {
      let gap = false;
      let any = false;
      for (let r = BUBBLE_ROWS - 1; r >= 0; r--) {
        const v = res.grid[r * BUBBLE_COLS + c];
        if (v >= 0) {
          any = true;
          check(!gap, 'bubble gravity: no floating bubble');
        } else if (any) {
          gap = true;
        }
      }
      if (!any) sawEmptyCol = true;
      else check(!sawEmptyCol, 'bubble columns collapse left');
    }
  }
  // Singletons cannot pop.
  let solo = -1;
  for (let i = 0; i < grid.length; i++) {
    if (bubbleGroupAt(grid, i).length === 1) {
      solo = i;
      break;
    }
  }
  if (solo >= 0) check(popBubbleGroup(grid, solo) === null, 'single bubble cannot pop');
  check(popBubbleGroup(grid, -1) === null && popBubbleGroup(grid, 9999) === null, 'bad index safe');

  // Greedy full board solve terminates without moves.
  let g = grid.slice();
  let moves = 0;
  let score = 0;
  let popped = 0;
  for (;;) {
    let best = -1;
    let bestLen = 1;
    for (let i = 0; i < g.length; i++) {
      if (g[i] < 0) continue;
      const grp = bubbleGroupAt(g, i);
      if (grp.length > bestLen) {
        best = i;
        bestLen = grp.length;
      }
    }
    if (best < 0) break;
    const step = popBubbleGroup(g, best);
    if (!step) break;
    g = step.grid;
    moves += 1;
    popped += step.popped;
    score += step.points;
    check(moves < 200, 'bubble solver terminates');
  }
  check(!bubbleHasMoves(g), 'bubble end state has no moves');
  check(moves > 3 && popped > 10 && score > 0, 'bubble full solve makes progress');
}

// Web Crypto helpers used by the browser-hosted engine
const rndValues = Array.from({ length: 300 }, () => secureRandomInt(32));
check(rndValues.every((n) => Number.isInteger(n) && n >= 0 && n < 32), 'secureRandomInt range');
check(new Set(rndValues).size > 15, 'secureRandomInt variety');
const tok = secureRandomString(18);
check(tok.length >= 20 && /^[A-Za-z0-9_-]+$/.test(tok), 'secureRandomString url-safe: ' + tok);
check(secureRandomString(18) !== tok, 'secureRandomString unique');

// Win targets & board dimensions
check(ECHO_TARGET_WINS === 3 && GRID_TARGET_WINS === 2 && RPS_TARGET_WINS === 3, 'win targets');
check(GRID_SIZE * GRID_SIZE === 16 && GRID_WIN_LENGTH === 3, 'grid dimensions');

console.log(problems ? `${problems} PROBLEM(S)` : 'ALL SHARED LOGIC CHECKS PASSED');
process.exit(problems ? 1 : 0);
