import {
  DOODLE_PROMPTS,
  MIND_PROMPTS,
  QUIZ_SEEDS,
  GAMES,
  ECHO_TARGET_WINS,
  GRID_SIZE,
  GRID_TARGET_WINS,
  GRID_WIN_LENGTH,
  RPS_TARGET_WINS,
  hintPattern,
  isGuessCorrect,
  levenshtein,
  pickDoodleOptions,
  pickMindPrompts,
  pickQuizQuestions,
  secureRandomInt,
  secureRandomString,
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
check(GAMES.length === 8, 'GAMES has 8 entries');
check(new Set(GAMES.map((g) => g.id)).size === GAMES.length, 'unique game ids');
check(GAMES.every((g) => g.title && g.tag && g.blurb && g.icon), 'game meta complete');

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
