import { QUIZ_SEEDS, DOODLE_PROMPTS, hintPattern, isGuessCorrect, levenshtein, pickQuizQuestions, pickDoodleOptions } from '../shared/src/index.ts';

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

console.log(`Quiz seeds: ${QUIZ_SEEDS.length} | Doodle prompts: ${DOODLE_PROMPTS.length} (easy ${tiers[1]}, medium ${tiers[2]}, hard ${tiers[3]})`);
console.log(`Sample patterns: ${hintPattern('pizza', 0)} | ${hintPattern('pizza', 1)} | ${hintPattern('hot air balloon', 2)}`);
console.log(problems ? `${problems} PROBLEM(S)` : 'ALL SHARED LOGIC CHECKS PASSED');
process.exit(problems ? 1 : 0);
