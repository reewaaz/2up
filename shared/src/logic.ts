import { DOODLE_PROMPTS } from './doodle-data.ts';
import { MIND_PROMPTS } from './mind-data.ts';
import { QUIZ_SEEDS } from './quiz-data.ts';
import {
  DOODLE_HINT_1_MS,
  DOODLE_HINT_2_MS,
  ICON_CHOICES,
  NAME_MAX_LENGTH,
  type DoodleDifficulty,
  type DoodleOption,
  type Slot,
} from './types.ts';

export interface QuizQuestion {
  id: string;
  category: string;
  q: string;
  options: string[];
  answer: number;
}

export function shuffle<T>(input: readonly T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Builds a fresh set of runtime quiz questions with shuffled option order. */
export function pickQuizQuestions(count: number): QuizQuestion[] {
  return shuffle(QUIZ_SEEDS)
    .slice(0, count)
    .map((seed, i) => {
      const options = shuffle([seed.correct, ...seed.wrong]);
      return {
        id: `q${i}-${seed.category}`,
        category: seed.category,
        q: seed.q,
        options,
        answer: options.indexOf(seed.correct),
      };
    });
}

/** One easy, one medium, one hard prompt for the drawer to choose from. */
export function pickDoodleOptions(): DoodleOption[] {
  const tiers: DoodleDifficulty[] = [1, 2, 3];
  return tiers.map((difficulty) => {
    const pool = DOODLE_PROMPTS.filter((p) => p.difficulty === difficulty);
    const seed = pool[Math.floor(Math.random() * pool.length)];
    return {
      word: seed.word,
      category: seed.category,
      difficulty,
      points: difficulty,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Mind Match prompts                                                   */
/* ------------------------------------------------------------------ */

export interface MindPrompt {
  id: string;
  tag: string;
  prompt: string;
  options: string[];
}

export function pickMindPrompts(count: number): MindPrompt[] {
  return shuffle(MIND_PROMPTS)
    .slice(0, count)
    .map((seed, i) => ({
      id: `mind-${i}-${seed.tag}`,
      tag: seed.tag,
      prompt: seed.prompt,
      options: [...seed.options],
    }));
}

/* ------------------------------------------------------------------ */
/* Doodle guessing helpers                                             */
/* ------------------------------------------------------------------ */

export function normalizeGuess(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array<number>(b.length + 1);
  let curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[b.length];
}

/** Exact (punctuation/case/space-insensitive) match, or one typo away for longer words. */
export function isGuessCorrect(guess: string, word: string): boolean {
  const g = normalizeGuess(guess);
  const w = normalizeGuess(word);
  if (!g || !w) return false;
  if (g === w) return true;
  if (w.length >= 4 && Math.abs(g.length - w.length) <= 1 && levenshtein(g, w) <= 1) return true;
  return false;
}

export function getDoodleHintLevel(elapsedMs: number): 0 | 1 | 2 {
  if (elapsedMs >= DOODLE_HINT_2_MS) return 2;
  if (elapsedMs >= DOODLE_HINT_1_MS) return 1;
  return 0;
}

/**
 * Renders the guesser's letter pattern:
 *   level 0 ->  • • • • •
 *   level 1 ->  P • • • •   (first letter of each word)
 *   level 2 ->  P • • • A   (first + last letter)
 */
export function hintPattern(word: string, level: number): string {
  return word
    .trim()
    .split(/\s+/)
    .map((part) => {
      const chars = [...part];
      return chars
        .map((ch, i) => {
          if (!/[a-z0-9]/i.test(ch)) return ch;
          const isFirst = i === 0;
          const isLast = i === chars.length - 1 && chars.length > 2;
          const reveal = (level >= 1 && isFirst) || (level >= 2 && isLast);
          return reveal ? ch.toUpperCase() : '•';
        })
        .join(' ');
    })
    .join('   ');
}

/* ------------------------------------------------------------------ */
/* Misc sanitizers                                                     */
/* ------------------------------------------------------------------ */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function slotIndex(slot: Slot): number {
  return slot - 1;
}

export function otherSlot(slot: Slot): Slot {
  return slot === 1 ? 2 : 1;
}

export function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  return [...clean].slice(0, NAME_MAX_LENGTH).join('');
}

export function sanitizeIcon(raw: unknown): string {
  if (typeof raw === 'string' && (ICON_CHOICES as readonly string[]).includes(raw)) return raw;
  return ICON_CHOICES[0];
}

export function formatRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/* ------------------------------------------------------------------ */
/* Browser + Node safe randomness (Web Crypto)                         */
/* ------------------------------------------------------------------ */

export function secureRandomInt(max: number): number {
  if (!Number.isFinite(max) || max <= 1) return 0;
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  for (let i = 0; i < 128; i++) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/** URL-safe random string (base64url, no padding). */
export function secureRandomString(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
