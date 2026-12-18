import type { Server } from 'socket.io';
import {
  COUNTDOWN_MS,
  DOODLE_CHOOSE_MS,
  DOODLE_DRAW_MS,
  DOODLE_REVEAL_MS,
  DOODLE_TOTAL_ROUNDS,
  GAMES,
  QD_RESULT_MS,
  QD_TARGET_POINTS,
  QD_TIMEOUT_MS,
  QUIZ_QUESTION_MS,
  QUIZ_REVEAL_MS,
  QUIZ_TOTAL_ROUNDS,
  RECONNECT_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TAP_READY_MS,
  TAP_RESULT_MS,
  TAP_ROUND_MS,
  TAP_ROUNDS_TO_WIN,
  clamp,
  formatRoomCode,
  getDoodleHintLevel,
  hintPattern,
  isGuessCorrect,
  otherSlot,
  pickDoodleOptions,
  pickQuizQuestions,
  sanitizeIcon,
  sanitizeName,
  secureRandomInt,
  secureRandomString,
  slotIndex,
  type ClientToServerEvents,
  type DoodleOption,
  type DoodleRoundResult,
  type DoodleSyncPayload,
  type DrawChunk,
  type DrawStroke,
  type GameAction,
  type GameId,
  type GuessBubble,
  type ProfilePayload,
  type PublicDoodleState,
  type PublicGameOver,
  type PublicGameState,
  type PublicPlayer,
  type PublicQuickDrawState,
  type PublicQuizState,
  type PublicRoom,
  type PublicTapState,
  type QuickDrawReason,
  type QuizReveal,
  type QuizRevealResult,
  type RoomPhase,
  type ServerToClientEvents,
  type Slot,
} from '../../shared/src/index.ts';
import type { QuizQuestion } from '../../shared/src/logic.ts';

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

export interface SocketData {
  roomCode?: string;
  slot?: Slot;
}

const TICK_MS = 50;
const PERIODIC_BROADCAST_MS = 180;
const ROOM_CAP = 3000;

/* ------------------------------------------------------------------ */
/* Internal state                                                      */
/* ------------------------------------------------------------------ */

export interface ServerPlayer {
  slot: Slot;
  secret: string;
  socketId: string | null;
  connected: boolean;
  name: string;
  icon: string;
  ready: boolean;
  disconnectedAt: number | null;
}

interface QuizAnswer {
  option: number;
  remainingMs: number;
}

interface QuizInternal {
  gameId: 'quiz';
  round: number;
  phase: 'question' | 'reveal';
  remainingMs: number;
  questions: QuizQuestion[];
  answers: [QuizAnswer | null, QuizAnswer | null];
  streaks: [number, number];
  scores: [number, number];
  reveal: QuizReveal | null;
  correct: [number, number];
}

interface DoodleInternal {
  gameId: 'doodle';
  round: number;
  phase: 'choose' | 'draw' | 'reveal';
  remainingMs: number;
  drawerSlot: Slot;
  options: DoodleOption[];
  chosen: DoodleOption | null;
  scores: [number, number];
  solves: [number, number];
  strokes: DrawStroke[];
  guesses: GuessBubble[];
  result: DoodleRoundResult | null;
  guessTimes: number[];
}

interface TapInternal {
  gameId: 'tap';
  roundIndex: number;
  phase: 'ready' | 'tap' | 'result';
  remainingMs: number;
  roundsWon: [number, number];
  taps: [number, number];
  totalTaps: [number, number];
  result: { winnerSlot: Slot | null; tie: boolean; taps: [number, number] } | null;
  tapsThisTick: [number, number];
}

interface QuickDrawInternal {
  gameId: 'quickdraw';
  phase: 'wait' | 'go' | 'result';
  waitMs: number;
  goElapsedMs: number;
  resultMs: number;
  points: [number, number];
  roundNumber: number;
  result: { winnerSlot: Slot | null; reason: QuickDrawReason; reactionMs: number | null } | null;
  reactions: [number[], number[]];
}

type InternalGame = QuizInternal | DoodleInternal | TapInternal | QuickDrawInternal;

interface GameOverInternal {
  gameId: GameId;
  winnerSlot: Slot | null;
  scores: [number, number];
  summary: [string, string];
}

export interface Room {
  code: string;
  hostSlot: Slot;
  players: [ServerPlayer | null, ServerPlayer | null];
  gameId: GameId | null;
  phase: RoomPhase;
  countdownMs: number;
  series: [number, number];
  game: InternalGame | null;
  gameover: GameOverInternal | null;
  rematchVotes: [boolean, boolean];
  dirty: boolean;
  lastBroadcast: number;
  createdAt: number;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function normalizeCode(raw: unknown): string {
  return typeof raw === 'string' ? formatRoomCode(raw).slice(0, ROOM_CODE_LENGTH) : '';
}

function randomQdWaitMs(): number {
  return 1600 + Math.random() * 3200;
}

function avgReaction(list: number[]): string {
  if (!list.length) return 'no clean taps';
  const avg = Math.round(list.reduce((a, b) => a + b, 0) / list.length);
  return `${avg} ms avg`;
}

function finishGame(
  room: Room,
  winnerSlot: Slot | null,
  scores: [number, number],
  summary: [string, string],
): void {
  const gameId = room.gameId;
  if (!gameId) return;
  if (winnerSlot) room.series[slotIndex(winnerSlot)] += 1;
  room.phase = 'gameover';
  room.game = null;
  room.gameover = { gameId, winnerSlot, scores: [scores[0], scores[1]], summary: [summary[0], summary[1]] };
  room.rematchVotes = [false, false];
  room.countdownMs = 0;
  for (const p of room.players) if (p) p.ready = false;
  room.dirty = true;
}

function winnerFromScores(scores: [number, number]): Slot | null {
  if (scores[0] === scores[1]) return null;
  return scores[0] > scores[1] ? 1 : 2;
}

/* ------------------------------------------------------------------ */
/* Quiz Clash                                                          */
/* ------------------------------------------------------------------ */

function createQuizGame(): QuizInternal {
  return {
    gameId: 'quiz',
    round: 0,
    phase: 'question',
    remainingMs: QUIZ_QUESTION_MS,
    questions: pickQuizQuestions(QUIZ_TOTAL_ROUNDS),
    answers: [null, null],
    streaks: [0, 0],
    scores: [0, 0],
    reveal: null,
    correct: [0, 0],
  };
}

function startQuizQuestion(g: QuizInternal): void {
  g.phase = 'question';
  g.remainingMs = QUIZ_QUESTION_MS;
  g.answers = [null, null];
  g.reveal = null;
}

function finishQuizRound(g: QuizInternal): void {
  const question = g.questions[g.round];
  const results = ([0, 1] as const).map((i) => {
    const ans = g.answers[i];
    const wasCorrect = ans !== null && ans.option === question.answer;
    const prevStreak = g.streaks[i];
    let earned = 0;
    if (wasCorrect && ans) {
      const speed = Math.round((50 * clamp(ans.remainingMs, 0, QUIZ_QUESTION_MS)) / QUIZ_QUESTION_MS);
      const streakBonus = prevStreak >= 2 ? 50 : 0;
      earned = 100 + speed + streakBonus;
      g.scores[i] += earned;
      g.streaks[i] = prevStreak + 1;
      g.correct[i] += 1;
    } else {
      g.streaks[i] = 0;
    }
    return {
      choice: ans ? ans.option : null,
      correct: wasCorrect,
      earned,
      streak: g.streaks[i],
    } satisfies QuizRevealResult;
  }) as [QuizRevealResult, QuizRevealResult];
  g.reveal = { answer: question.answer, results };
  g.phase = 'reveal';
  g.remainingMs = QUIZ_REVEAL_MS;
}

function submitQuizAnswer(room: Room, g: QuizInternal, slot: Slot, option: number): void {
  if (g.phase !== 'question') return;
  const idx = slotIndex(slot);
  if (g.answers[idx]) return;
  if (!Number.isInteger(option) || option < 0 || option >= g.questions[g.round].options.length) return;
  g.answers[idx] = { option, remainingMs: Math.max(0, g.remainingMs) };
  if (g.answers[0] && g.answers[1]) finishQuizRound(g);
  room.dirty = true;
}

function tickQuiz(room: Room, g: QuizInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.phase === 'question') {
    if (g.remainingMs <= 0) {
      finishQuizRound(g);
      room.dirty = true;
    }
    return;
  }
  if (g.remainingMs <= 0) {
    if (g.round + 1 >= QUIZ_TOTAL_ROUNDS) {
      finishGame(
        room,
        winnerFromScores(g.scores),
        [g.scores[0], g.scores[1]],
        [`${g.correct[0]}/${QUIZ_TOTAL_ROUNDS} correct`, `${g.correct[1]}/${QUIZ_TOTAL_ROUNDS} correct`],
      );
    } else {
      g.round += 1;
      startQuizQuestion(g);
      room.dirty = true;
    }
  }
}

function buildQuizPublic(g: QuizInternal, slot: Slot): PublicQuizState {
  const q = g.questions[g.round];
  return {
    gameId: 'quiz',
    round: g.round,
    totalRounds: QUIZ_TOTAL_ROUNDS,
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    question: { category: q.category, q: q.q, options: q.options },
    answered: [g.answers[0] !== null, g.answers[1] !== null],
    yourChoice: g.answers[slotIndex(slot)]?.option ?? null,
    reveal: g.phase === 'reveal' ? g.reveal : null,
    scores: [g.scores[0], g.scores[1]],
    streaks: [g.streaks[0], g.streaks[1]],
  };
}

/* ------------------------------------------------------------------ */
/* Doodle Dash                                                         */
/* ------------------------------------------------------------------ */

function createDoodleGame(): DoodleInternal {
  return {
    gameId: 'doodle',
    round: 0,
    phase: 'choose',
    remainingMs: DOODLE_CHOOSE_MS,
    drawerSlot: 1,
    options: pickDoodleOptions(),
    chosen: null,
    scores: [0, 0],
    solves: [0, 0],
    strokes: [],
    guesses: [],
    result: null,
    guessTimes: [],
  };
}

function startDoodleRound(room: Room, g: DoodleInternal): void {
  g.drawerSlot = g.round % 2 === 0 ? 1 : 2;
  g.phase = 'choose';
  g.remainingMs = DOODLE_CHOOSE_MS;
  g.options = pickDoodleOptions();
  g.chosen = null;
  g.strokes = [];
  g.guesses = [];
  g.result = null;
  g.guessTimes = [];
  room.dirty = true;
}

function beginDoodleDraw(room: Room, g: DoodleInternal, option: DoodleOption): void {
  g.chosen = option;
  g.phase = 'draw';
  g.remainingMs = DOODLE_DRAW_MS;
  g.strokes = [];
  g.guesses = [];
  g.result = null;
  room.dirty = true;
}

function submitDoodlePick(room: Room, g: DoodleInternal, slot: Slot, index: number): void {
  if (g.phase !== 'choose' || slot !== g.drawerSlot) return;
  if (!Number.isInteger(index) || index < 0 || index >= g.options.length) return;
  beginDoodleDraw(room, g, g.options[index]);
}

function submitDoodleGuess(room: Room, g: DoodleInternal, slot: Slot, rawText: unknown): void {
  if (g.phase !== 'draw' || slot === g.drawerSlot || !g.chosen) return;
  const text = String(rawText ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  if (!text) return;
  const now = Date.now();
  g.guessTimes = g.guessTimes.filter((t) => now - t < 1000);
  if (g.guessTimes.length >= 8) return;
  g.guessTimes.push(now);

  const correct = isGuessCorrect(text, g.chosen.word);
  g.guesses.push({ slot, text, correct });
  if (g.guesses.length > 6) g.guesses = g.guesses.slice(-6);

  if (correct) {
    const guesserIdx = slotIndex(slot);
    const drawerIdx = slotIndex(g.drawerSlot);
    const speed = Math.round((50 * clamp(g.remainingMs, 0, DOODLE_DRAW_MS)) / DOODLE_DRAW_MS);
    const guesserPoints = g.chosen.points * 100 + speed;
    const drawerPoints = 50;
    g.scores[guesserIdx] += guesserPoints;
    g.scores[drawerIdx] += drawerPoints;
    g.solves[guesserIdx] += 1;
    g.result = {
      word: g.chosen.word,
      solved: true,
      guesserSlot: slot,
      drawerSlot: g.drawerSlot,
      guesserPoints,
      drawerPoints,
    };
    g.phase = 'reveal';
    g.remainingMs = DOODLE_REVEAL_MS;
  }
  room.dirty = true;
}

function tickDoodle(room: Room, g: DoodleInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.phase === 'choose') {
    if (g.remainingMs <= 0) {
      const opt = g.options[Math.floor(Math.random() * g.options.length)];
      beginDoodleDraw(room, g, opt);
    }
    return;
  }
  if (g.phase === 'draw') {
    if (g.remainingMs <= 0 && g.chosen) {
      g.result = {
        word: g.chosen.word,
        solved: false,
        guesserSlot: otherSlot(g.drawerSlot),
        drawerSlot: g.drawerSlot,
        guesserPoints: 0,
        drawerPoints: 0,
      };
      g.phase = 'reveal';
      g.remainingMs = DOODLE_REVEAL_MS;
      room.dirty = true;
    }
    return;
  }
  if (g.remainingMs <= 0) {
    if (g.round + 1 >= DOODLE_TOTAL_ROUNDS) {
      finishGame(
        room,
        winnerFromScores(g.scores),
        [g.scores[0], g.scores[1]],
        [`${g.solves[0]} solved`, `${g.solves[1]} solved`],
      );
    } else {
      g.round += 1;
      startDoodleRound(room, g);
    }
  }
}

function buildDoodlePublic(g: DoodleInternal, slot: Slot): PublicDoodleState {
  const state: PublicDoodleState = {
    gameId: 'doodle',
    round: g.round,
    totalRounds: DOODLE_TOTAL_ROUNDS,
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    roundDurationMs:
      g.phase === 'draw' ? DOODLE_DRAW_MS : g.phase === 'choose' ? DOODLE_CHOOSE_MS : DOODLE_REVEAL_MS,
    drawerSlot: g.drawerSlot,
    scores: [g.scores[0], g.scores[1]],
    guesses: g.guesses.slice(-4).map((b) => ({ ...b })),
    result: g.phase === 'reveal' && g.result ? { ...g.result } : null,
  };
  const isDrawer = slot === g.drawerSlot;
  if (g.phase === 'choose' && isDrawer) {
    state.options = g.options.map((o) => ({ ...o }));
  }
  if (g.phase === 'draw' && g.chosen) {
    if (isDrawer) {
      state.word = g.chosen.word;
      state.category = g.chosen.category;
    } else {
      const elapsed = DOODLE_DRAW_MS - Math.max(0, g.remainingMs);
      const level = getDoodleHintLevel(elapsed);
      state.category = g.chosen.category;
      state.wordLength = g.chosen.word.length;
      state.hintLevel = level;
      state.hintPattern = hintPattern(g.chosen.word, level);
    }
  }
  if (g.phase === 'reveal' && g.chosen) state.category = g.chosen.category;
  return state;
}

function sanitizeChunk(raw: unknown): DrawChunk | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Partial<DrawChunk>;
  if (typeof c.id !== 'string' || !/^[a-zA-Z0-9_-]{1,32}$/.test(c.id)) return null;
  if (typeof c.color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(c.color)) return null;
  if (typeof c.size !== 'number' || !Number.isFinite(c.size)) return null;
  if (!Array.isArray(c.points)) return null;
  const pts: number[] = [];
  for (let i = 0; i + 1 < c.points.length && pts.length < 120; i += 2) {
    const x = Number(c.points[i]);
    const y = Number(c.points[i + 1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    pts.push(Math.round(clamp(x, 0, 1) * 10000) / 10000, Math.round(clamp(y, 0, 1) * 10000) / 10000);
  }
  if (!pts.length) return null;
  return { id: c.id, color: c.color.toLowerCase(), size: clamp(c.size, 1, 48), points: pts };
}

/* ------------------------------------------------------------------ */
/* Tap Battle                                                          */
/* ------------------------------------------------------------------ */

function createTapGame(): TapInternal {
  return {
    gameId: 'tap',
    roundIndex: 1,
    phase: 'ready',
    remainingMs: TAP_READY_MS,
    roundsWon: [0, 0],
    taps: [0, 0],
    totalTaps: [0, 0],
    result: null,
    tapsThisTick: [0, 0],
  };
}

function tapPress(room: Room, g: TapInternal, slot: Slot): void {
  if (g.phase !== 'tap') return;
  const i = slotIndex(slot);
  if (g.tapsThisTick[i] >= 4) return;
  g.taps[i] += 1;
  g.tapsThisTick[i] += 1;
  room.dirty = true;
}

function tickTap(room: Room, g: TapInternal, dt: number): void {
  g.tapsThisTick = [0, 0];
  if (g.phase === 'ready') {
    g.remainingMs -= dt;
    if (g.remainingMs <= 0) {
      g.phase = 'tap';
      g.remainingMs = TAP_ROUND_MS;
      g.taps = [0, 0];
      g.result = null;
      room.dirty = true;
    }
    return;
  }
  if (g.phase === 'tap') {
    g.remainingMs -= dt;
    room.dirty = true;
    if (g.remainingMs <= 0) {
      const a = g.taps[0];
      const b = g.taps[1];
      g.totalTaps[0] += a;
      g.totalTaps[1] += b;
      if (a === b) {
        g.result = { winnerSlot: null, tie: true, taps: [a, b] };
      } else {
        const winner: Slot = a > b ? 1 : 2;
        g.roundsWon[winner - 1] += 1;
        g.result = { winnerSlot: winner, tie: false, taps: [a, b] };
      }
      g.phase = 'result';
      g.remainingMs = TAP_RESULT_MS;
      room.dirty = true;
    }
    return;
  }
  g.remainingMs -= dt;
  if (g.remainingMs <= 0) {
    if (g.roundsWon[0] >= TAP_ROUNDS_TO_WIN || g.roundsWon[1] >= TAP_ROUNDS_TO_WIN) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.totalTaps[0]} taps`, `${g.totalTaps[1]} taps`],
      );
    } else {
      g.phase = 'ready';
      g.remainingMs = TAP_READY_MS;
      g.taps = [0, 0];
      g.result = null;
      g.roundIndex = Math.min(3, g.roundsWon[0] + g.roundsWon[1] + 1);
      room.dirty = true;
    }
  }
}

function buildTapPublic(g: TapInternal): PublicTapState {
  const result =
    g.phase === 'result' && g.result
      ? {
          winnerSlot: g.result.winnerSlot,
          tie: g.result.tie,
          taps: [g.result.taps[0], g.result.taps[1]] as [number, number],
        }
      : null;
  return {
    gameId: 'tap',
    roundIndex: g.roundIndex,
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    taps: [g.taps[0], g.taps[1]],
    totalTaps: [g.totalTaps[0], g.totalTaps[1]],
    result,
  };
}

/* ------------------------------------------------------------------ */
/* Quick Draw                                                          */
/* ------------------------------------------------------------------ */

function createQuickDrawGame(): QuickDrawInternal {
  return {
    gameId: 'quickdraw',
    phase: 'wait',
    waitMs: randomQdWaitMs(),
    goElapsedMs: 0,
    resultMs: 0,
    points: [0, 0],
    roundNumber: 1,
    result: null,
    reactions: [[], []],
  };
}

function startQdRound(g: QuickDrawInternal): void {
  g.phase = 'wait';
  g.waitMs = randomQdWaitMs();
  g.goElapsedMs = 0;
  g.resultMs = 0;
  g.result = null;
  g.roundNumber += 1;
}

function qdTap(room: Room, g: QuickDrawInternal, slot: Slot): void {
  if (g.phase === 'wait') {
    const winner = otherSlot(slot);
    g.points[slotIndex(winner)] += 1;
    g.result = { winnerSlot: winner, reason: 'falseStart', reactionMs: null };
    g.phase = 'result';
    g.resultMs = QD_RESULT_MS;
    room.dirty = true;
  } else if (g.phase === 'go') {
    const reaction = Math.max(1, Math.round(g.goElapsedMs));
    g.points[slotIndex(slot)] += 1;
    g.reactions[slotIndex(slot)].push(reaction);
    g.result = { winnerSlot: slot, reason: 'reaction', reactionMs: reaction };
    g.phase = 'result';
    g.resultMs = QD_RESULT_MS;
    room.dirty = true;
  }
}

function tickQuickDraw(room: Room, g: QuickDrawInternal, dt: number): void {
  if (g.phase === 'wait') {
    g.waitMs -= dt;
    if (g.waitMs <= 0) {
      g.phase = 'go';
      g.goElapsedMs = 0;
      g.result = null;
      room.dirty = true;
    }
    return;
  }
  if (g.phase === 'go') {
    g.goElapsedMs += dt;
    if (g.goElapsedMs >= QD_TIMEOUT_MS) {
      g.result = { winnerSlot: null, reason: 'timeout', reactionMs: null };
      g.phase = 'result';
      g.resultMs = QD_RESULT_MS;
      room.dirty = true;
    }
    return;
  }
  g.resultMs -= dt;
  if (g.resultMs <= 0) {
    if (g.points[0] >= QD_TARGET_POINTS || g.points[1] >= QD_TARGET_POINTS) {
      const winner: Slot = g.points[0] > g.points[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.points[0], g.points[1]],
        [avgReaction(g.reactions[0]), avgReaction(g.reactions[1])],
      );
    } else {
      startQdRound(g);
      room.dirty = true;
    }
  }
}

function buildQuickDrawPublic(g: QuickDrawInternal): PublicQuickDrawState {
  return {
    gameId: 'quickdraw',
    phase: g.phase,
    remainingMs: g.phase === 'result' ? Math.max(0, Math.round(g.resultMs)) : 0,
    points: [g.points[0], g.points[1]],
    targetPoints: QD_TARGET_POINTS,
    result: g.phase === 'result' && g.result ? { ...g.result } : null,
    roundNumber: g.roundNumber,
  };
}

/* ------------------------------------------------------------------ */
/* GameHub                                                             */
/* ------------------------------------------------------------------ */

export class GameHub {
  readonly rooms = new Map<string, Room>();
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly io: IO) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 500; attempt++) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
        code += ROOM_CODE_ALPHABET[secureRandomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return 'P' + ROOM_CODE_ALPHABET[secureRandomInt(ROOM_CODE_ALPHABET.length)].repeat(ROOM_CODE_LENGTH - 1);
  }

  private newPlayer(slot: Slot, profile: Partial<ProfilePayload>, fallbackName: string): ServerPlayer {
    return {
      slot,
      secret: secureRandomString(18),
      socketId: null,
      connected: true,
      name: sanitizeName(profile?.name, fallbackName),
      icon: sanitizeIcon(profile?.icon),
      ready: false,
      disconnectedAt: null,
    };
  }

  createRoom(profile: Partial<ProfilePayload>): { room: Room; player: ServerPlayer } | { error: string } {
    if (this.rooms.size >= ROOM_CAP) return { error: 'Server is packed right now. Try again in a minute.' };
    const code = this.generateCode();
    const room: Room = {
      code,
      hostSlot: 1,
      players: [null, null],
      gameId: null,
      phase: 'lobby',
      countdownMs: 0,
      series: [0, 0],
      game: null,
      gameover: null,
      rematchVotes: [false, false],
      dirty: false,
      lastBroadcast: 0,
      createdAt: Date.now(),
    };
    const player = this.newPlayer(1, profile, 'Player 1');
    room.players[0] = player;
    this.rooms.set(code, room);
    return { room, player };
  }

  joinRoom(rawCode: unknown, profile: Partial<ProfilePayload>): { room: Room; player: ServerPlayer } | { error: string } {
    const code = normalizeCode(rawCode);
    if (!code) return { error: 'Enter a room code first.' };
    const room = this.rooms.get(code);
    if (!room) return { error: 'No room with that code. Double-check the letters.' };
    const first = room.players[0];
    const second = room.players[1];
    if (first && second) return { error: 'That room already has two players.' };
    const slot: Slot = first ? 2 : 1;
    const player = this.newPlayer(slot, profile, slot === 1 ? 'Player 1' : 'Player 2');
    room.players[slotIndex(slot)] = player;
    room.series = [0, 0];
    room.phase = 'lobby';
    room.game = null;
    room.gameover = null;
    room.countdownMs = 0;
    room.rematchVotes = [false, false];
    for (const p of room.players) if (p) p.ready = false;
    const other = room.players[slotIndex(otherSlot(slot))];
    if (!other) room.hostSlot = slot;
    room.dirty = true;
    return { room, player };
  }

  rejoinRoom(
    rawCode: unknown,
    slot: unknown,
    secret: unknown,
  ): { room: Room; player: ServerPlayer } | { error: string } {
    const code = normalizeCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) return { error: 'Room not found.' };
    if (slot !== 1 && slot !== 2) return { error: 'Room not found.' };
    const player = room.players[slotIndex(slot)];
    if (!player || typeof secret !== 'string' || player.secret !== secret) return { error: 'Room not found.' };
    return { room, player };
  }

  bothConnected(room: Room): boolean {
    const [a, b] = room.players;
    return !!(a && b && a.connected && a.socketId && b.connected && b.socketId);
  }

  /** Called after a socket is bound to a player (create, join, rejoin). */
  playerAttached(room: Room, _player: ServerPlayer): void {
    room.dirty = true;
    this.maybeAutoStart(room);
    this.broadcast(room);
  }

  playerDisconnected(room: Room, slot: Slot): void {
    const player = room.players[slotIndex(slot)];
    if (!player) return;
    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = Date.now();
    room.dirty = true;
    this.broadcast(room);
  }

  private maybeAutoStart(room: Room): void {
    const [a, b] = room.players;
    if (!a || !b || !a.connected || !b.connected || !a.socketId || !b.socketId) return;
    if (room.phase === 'lobby' && room.gameId && a.ready && b.ready) {
      this.startCountdown(room);
    } else if (room.phase === 'gameover' && room.rematchVotes[0] && room.rematchVotes[1]) {
      this.startCountdown(room);
    }
  }

  private startCountdown(room: Room): void {
    room.phase = 'countdown';
    room.countdownMs = COUNTDOWN_MS;
    room.game = null;
    room.gameover = null;
    room.rematchVotes = [false, false];
    for (const p of room.players) if (p) p.ready = false;
    room.dirty = true;
  }

  private startGame(room: Room): void {
    if (!room.gameId) return;
    room.phase = 'playing';
    room.gameover = null;
    room.rematchVotes = [false, false];
    room.countdownMs = 0;
    for (const p of room.players) if (p) p.ready = false;
    switch (room.gameId) {
      case 'quiz':
        room.game = createQuizGame();
        break;
      case 'doodle':
        room.game = createDoodleGame();
        break;
      case 'tap':
        room.game = createTapGame();
        break;
      case 'quickdraw':
        room.game = createQuickDrawGame();
        break;
    }
    room.dirty = true;
  }

  setGame(room: Room, slot: Slot, gameId: unknown): void {
    if (room.phase !== 'lobby' || slot !== room.hostSlot) return;
    if (typeof gameId !== 'string' || !GAMES.some((g) => g.id === gameId)) return;
    if (room.gameId === gameId) return;
    room.gameId = gameId as GameId;
    for (const p of room.players) if (p) p.ready = false;
    room.rematchVotes = [false, false];
    room.dirty = true;
    this.flush(room);
  }

  setReady(room: Room, slot: Slot, ready: boolean): void {
    if (room.phase !== 'lobby') return;
    const player = room.players[slotIndex(slot)];
    if (!player) return;
    player.ready = Boolean(ready);
    this.maybeAutoStart(room);
    room.dirty = true;
    this.flush(room);
  }

  requestRematch(room: Room, slot: Slot): void {
    if (room.phase !== 'gameover') return;
    room.rematchVotes[slotIndex(slot)] = true;
    this.maybeAutoStart(room);
    room.dirty = true;
    this.flush(room);
  }

  changeGame(room: Room): void {
    if (room.phase !== 'gameover') return;
    room.phase = 'lobby';
    room.game = null;
    room.gameover = null;
    room.countdownMs = 0;
    room.rematchVotes = [false, false];
    for (const p of room.players) if (p) p.ready = false;
    room.dirty = true;
    this.flush(room);
  }

  /** Removes a player explicitly or after the reconnect grace period expires. */
  leaveRoom(room: Room, slot: Slot): void {
    const player = room.players[slotIndex(slot)];
    if (!player) return;
    if (player.socketId) {
      const sock = this.io.sockets.sockets.get(player.socketId);
      if (sock) {
        sock.leave(room.code);
        delete sock.data.roomCode;
        delete sock.data.slot;
      }
    }
    room.players[slotIndex(slot)] = null;

    const other = room.players[slotIndex(otherSlot(slot))];
    if (!other) {
      this.rooms.delete(room.code);
      return;
    }
    room.hostSlot = other.slot;
    room.phase = 'lobby';
    room.game = null;
    room.gameover = null;
    room.countdownMs = 0;
    room.rematchVotes = [false, false];
    other.ready = false;
    room.dirty = true;
    this.flush(room);
  }

  handleAction(room: Room, slot: Slot, action: GameAction): void {
    if (room.phase !== 'playing' || !room.game || !action || typeof action !== 'object') return;
    const g = room.game;
    switch (action.type) {
      case 'quiz:answer':
        if (g.gameId === 'quiz') submitQuizAnswer(room, g, slot, action.option);
        break;
      case 'doodle:pick':
        if (g.gameId === 'doodle') submitDoodlePick(room, g, slot, action.index);
        break;
      case 'doodle:guess':
        if (g.gameId === 'doodle') submitDoodleGuess(room, g, slot, action.text);
        break;
      case 'tap:press':
        if (g.gameId === 'tap') {
          tapPress(room, g, slot);
          return; // streamed at 20 Hz by the tick loop
        }
        break;
      case 'quickdraw:tap':
        if (g.gameId === 'quickdraw') qdTap(room, g, slot);
        break;
      default:
        return;
    }
    this.flush(room);
  }

  /* ----------------------------- Doodle I/O ----------------------------- */

  handleDrawChunk(room: Room, slot: Slot, raw: unknown): void {
    const g = room.game;
    if (room.phase !== 'playing' || !g || g.gameId !== 'doodle') return;
    if (g.phase !== 'draw' || slot !== g.drawerSlot) return;
    const clean = sanitizeChunk(raw);
    if (!clean) return;
    let stroke = g.strokes.find((s) => s.id === clean.id);
    if (!stroke) {
      if (g.strokes.length > 400) return;
      stroke = { id: clean.id, color: clean.color, size: clean.size, points: [] };
      g.strokes.push(stroke);
    }
    if (stroke.points.length >= 4000) return;
    stroke.points.push(...clean.points);

    const other = room.players[slotIndex(otherSlot(slot))];
    if (other?.connected && other.socketId) {
      // Reliable relay — no `volatile`, so strokes survive polling fallback and slow links.
      this.io.to(other.socketId).emit('doodle:draw', clean);
    }
  }

  handleUndo(room: Room, slot: Slot): void {
    const g = room.game;
    if (room.phase !== 'playing' || !g || g.gameId !== 'doodle') return;
    if (g.phase !== 'draw' || slot !== g.drawerSlot) return;
    const last = g.strokes.pop();
    if (!last) return;
    this.io.to(room.code).emit('doodle:undo', { id: last.id });
  }

  handleClear(room: Room, slot: Slot): void {
    const g = room.game;
    if (room.phase !== 'playing' || !g || g.gameId !== 'doodle') return;
    if (g.phase !== 'draw' || slot !== g.drawerSlot) return;
    if (!g.strokes.length) return;
    g.strokes = [];
    this.io.to(room.code).emit('doodle:clear');
  }

  sendDoodleSync(room: Room, socketId: string): void {
    const g = room.game;
    if (room.phase !== 'playing' || !g || g.gameId !== 'doodle') return;
    const payload: DoodleSyncPayload = {
      round: g.round,
      phase: g.phase,
      strokes: g.strokes.map((s) => ({ id: s.id, color: s.color, size: s.size, points: [...s.points] })),
    };
    this.io.to(socketId).emit('doodle:sync', payload);
  }

  /* ------------------------------ Broadcast ----------------------------- */

  flush(room: Room): void {
    if (!room.dirty) return;
    if (!this.rooms.has(room.code)) return;
    this.broadcast(room);
  }

  broadcast(room: Room): void {
    room.dirty = false;
    room.lastBroadcast = Date.now();
    for (const p of room.players) {
      if (!p || !p.connected || !p.socketId) continue;
      this.io.to(p.socketId).emit('room:state', this.buildPublicRoom(room, p.slot));
    }
  }

  buildPublicRoom(room: Room, slot: Slot): PublicRoom {
    const players: PublicPlayer[] = [];
    for (const p of room.players) {
      if (!p) continue;
      players.push({
        slot: p.slot,
        name: p.name,
        icon: p.icon,
        connected: p.connected,
        ready: p.ready,
        isHost: room.hostSlot === p.slot,
      });
    }

    let game: PublicGameState | null = null;
    if (room.phase === 'playing' && room.game) {
      const g = room.game;
      switch (g.gameId) {
        case 'quiz':
          game = buildQuizPublic(g, slot);
          break;
        case 'doodle':
          game = buildDoodlePublic(g, slot);
          break;
        case 'tap':
          game = buildTapPublic(g);
          break;
        case 'quickdraw':
          game = buildQuickDrawPublic(g);
          break;
      }
    }

    let gameover: PublicGameOver | null = null;
    if (room.phase === 'gameover' && room.gameover) {
      gameover = {
        ...room.gameover,
        series: [room.series[0], room.series[1]],
        rematchVotes: [room.rematchVotes[0], room.rematchVotes[1]],
      };
    }

    return {
      code: room.code,
      phase: room.phase,
      hostSlot: room.hostSlot,
      gameId: room.gameId,
      youSlot: slot,
      players,
      series: [room.series[0], room.series[1]],
      countdownMs: room.phase === 'countdown' ? Math.max(0, room.countdownMs) : 0,
      game,
      gameover,
      serverNow: Date.now(),
    };
  }

  /* -------------------------------- Tick -------------------------------- */

  private tickGame(room: Room, dt: number): void {
    const g = room.game;
    if (!g) return;
    switch (g.gameId) {
      case 'quiz':
        tickQuiz(room, g, dt);
        break;
      case 'doodle':
        tickDoodle(room, g, dt);
        break;
      case 'tap':
        tickTap(room, g, dt);
        break;
      case 'quickdraw':
        tickQuickDraw(room, g, dt);
        break;
    }
  }

  private tick(): void {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      // Reconnect grace expiry
      for (const p of [...room.players]) {
        if (p && !p.connected && p.disconnectedAt && now - p.disconnectedAt >= RECONNECT_GRACE_MS) {
          this.leaveRoom(room, p.slot);
          if (!this.rooms.has(room.code)) break;
        }
      }
      if (!this.rooms.has(room.code)) continue;

      if (room.phase === 'countdown') {
        if (!this.bothConnected(room)) continue;
        room.countdownMs -= TICK_MS;
        room.dirty = true;
        if (room.countdownMs <= 0) this.startGame(room);
        if (room.dirty) this.broadcast(room);
        continue;
      }

      if (room.phase === 'playing' && room.game) {
        if (!this.bothConnected(room)) continue;
        this.tickGame(room, TICK_MS);
        const g = room.game;
        const fastStream = g !== null && g.gameId === 'tap' && g.phase === 'tap';
        if (g === null || room.dirty || fastStream || now - room.lastBroadcast >= PERIODIC_BROADCAST_MS) {
          this.broadcast(room);
        }
      }
    }
  }
}
