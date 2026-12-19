import type { Server } from 'socket.io';
import {
  BUBBLE_COLS,
  BUBBLE_ROWS,
  BUBBLE_ROUND_MS,
  COUNTDOWN_MS,
  DOODLE_CHOOSE_MS,
  DROP4_COLS,
  DROP4_RESULT_MS,
  DROP4_ROUND_MS,
  DROP4_ROWS,
  DROP4_TARGET_WINS,
  DROP4_TURN_MS,
  MEMORY_MATCH_MS,
  MEMORY_MISS_MS,
  MEMORY_PAIRS,
  MERGE_ROUND_MS,
  MERGE_SIZE,
  SOLO_GAMES,
  DOODLE_DRAW_MS,
  DOODLE_REVEAL_MS,
  DOODLE_TOTAL_ROUNDS,
  ECHO_GAP_MS,
  ECHO_MAX_LEVEL,
  ECHO_ON_MS,
  ECHO_PADS,
  ECHO_RESULT_MS,
  ECHO_START_LEVEL,
  ECHO_TARGET_WINS,
  GAMES,
  GRID_RESULT_MS,
  GRID_ROUND_MS,
  GRID_SIZE,
  GRID_TARGET_WINS,
  GRID_TURN_MS,
  GRID_WIN_LENGTH,
  MIND_FOOL_POINTS,
  MIND_READ_POINTS,
  MIND_REVEAL_MS,
  MIND_ROUND_MS,
  MIND_TOTAL_ROUNDS,
  QD_RESULT_MS,
  QD_TARGET_POINTS,
  QD_TIMEOUT_MS,
  QUIZ_QUESTION_MS,
  QUIZ_REVEAL_MS,
  QUIZ_TOTAL_ROUNDS,
  RECONNECT_GRACE_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  RPS_CHOICES,
  RPS_REVEAL_MS,
  RPS_ROUND_MS,
  RPS_TARGET_WINS,
  SLING_BIRDS,
  SLING_LAYOUTS,
  SLING_RESULT_MS,
  SLING_ROUND_MS,
  SLING_SOLO_RESULT_MS,
  SLING_TARGET_WINS,
  TANK_MAX_HP,
  TANK_RESULT_MS,
  TANK_ROUND_MS,
  TANK_TANKS_X,
  TANK_TARGET_WINS,
  TANK_TURN_MS,
  TAP_READY_MS,
  TAP_RESULT_MS,
  TAP_ROUND_MS,
  TAP_ROUNDS_TO_WIN,
  bubbleHasMoves,
  clamp,
  createBubbleGrid,
  createMemoryDeck,
  createTankTerrain,
  drop4ColumnFull,
  drop4Counts,
  drop4Drop,
  drop4FindLine,
  drop4IsFull,
  formatRoomCode,
  getDoodleHintLevel,
  hintPattern,
  isCpuSoloGame,
  isGuessCorrect,
  mergeBestTile,
  mergeCanMove,
  mergeEmptyCells,
  mergeMove,
  otherSlot,
  pickDoodleOptions,
  pickMindPrompts,
  pickQuizQuestions,
  popBubbleGroup,
  sanitizeIcon,
  sanitizeName,
  secureRandomInt,
  secureRandomString,
  simulateSlingShot,
  simulateTankShot,
  slotIndex,
  terrainHeightAt,
  type CreateRoomPayload,
  type ClientToServerEvents,
  type DoodleOption,
  type DoodleRoundResult,
  type DoodleSyncPayload,
  type DrawChunk,
  type DrawStroke,
  type EchoReason,
  type GameAction,
  type GameId,
  type GuessBubble,
  type MergeDir,
  type MindPromptOption,
  type ProfilePayload,
  type PublicBubbleState,
  type PublicDoodleState,
  type PublicDrop4Result,
  type PublicDrop4State,
  type PublicMemoryState,
  type PublicMergeState,
  type PublicSlingResult,
  type PublicSlingState,
  type PublicEchoResult,
  type PublicEchoState,
  type PublicGameOver,
  type PublicGameState,
  type PublicGridResult,
  type PublicGridState,
  type PublicMindReveal,
  type PublicMindState,
  type PublicPlayer,
  type PublicQuickDrawState,
  type PublicQuizState,
  type PublicRoom,
  type PublicRpsResult,
  type PublicRpsState,
  type PublicTankState,
  type PublicTapState,
  type QuickDrawReason,
  type QuizReveal,
  type QuizRevealResult,
  type RoomPhase,
  type RpsChoice,
  type ServerToClientEvents,
  type SlingObject,
  type SlingResultReason,
  type SlingShotInfo,
  type Slot,
  type TankShotOutcome,
} from '../../shared/src/index.ts';
import type { MindPrompt, QuizQuestion } from '../../shared/src/logic.ts';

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

interface MindInternal {
  gameId: 'mind';
  round: number;
  phase: 'question' | 'reveal';
  remainingMs: number;
  prompts: MindPrompt[];
  pickerSlot: Slot;
  readerSlot: Slot;
  pickerChoice: number | null;
  readerGuess: number | null;
  reveal: PublicMindReveal | null;
  scores: [number, number];
  reads: [number, number];
}

interface EchoInternal {
  gameId: 'echo';
  phase: 'show' | 'input' | 'result';
  level: number;
  remainingMs: number;
  sequence: number[];
  shown: number;
  litPad: number | null;
  entered: [number, number];
  failed: [boolean, boolean];
  roundsWon: [number, number];
  clears: [number, number];
  result: PublicEchoResult | null;
}

interface GridInternal {
  gameId: 'grid';
  phase: 'play' | 'result';
  cells: number[];
  counts: [number, number];
  totals: [number, number];
  roundsWon: [number, number];
  roundIndex: number;
  turnSlot: Slot;
  turnRemainingMs: number;
  roundRemainingMs: number;
  resultRemainingMs: number;
  result: PublicGridResult | null;
}

interface RpsInternal {
  gameId: 'rps';
  phase: 'choose' | 'reveal';
  remainingMs: number;
  roundNumber: number;
  choices: [RpsChoice | null, RpsChoice | null];
  roundsWon: [number, number];
  result: PublicRpsResult | null;
}

interface TankInternal {
  gameId: 'tank';
  phase: 'aim' | 'flying' | 'result';
  roundIndex: number;
  solo: boolean;
  aiDelayMs: number | null;
  turnSlot: Slot;
  hp: [number, number];
  roundsWon: [number, number];
  terrain: number[];
  wind: number;
  tanksX: [number, number];
  turnRemainingMs: number;
  roundRemainingMs: number;
  phaseRemainingMs: number;
  shot: { slot: Slot; angle: number; power: number; flightMs: number; outcome: TankShotOutcome } | null;
  impact: { x: number; y: number; damage: number; hitSlot: Slot | null; direct: boolean } | null;
  roundOver: boolean;
  roundWinner: Slot | null;
}

interface SlingPlayerInternal {
  alive: Set<string>;
  birdsLeft: number;
  pigsKnocked: number;
  done: boolean;
  lastShot: SlingShotInfo | null;
}

interface SlingInternal {
  gameId: 'sling';
  phase: 'play' | 'result';
  roundIndex: number;
  solo: boolean;
  soloScore: number;
  soloMapsCleared: number;
  layout: SlingObject[];
  players: [SlingPlayerInternal, SlingPlayerInternal];
  roundsWon: [number, number];
  roundRemainingMs: number;
  resultRemainingMs: number;
  pendingResolveMs: number | null;
  pendingReason: SlingResultReason | null;
  result: { winnerSlot: Slot | null; tie: boolean; reason: SlingResultReason } | null;
  shotSeq: number;
}

interface BubblePlayerInternal {
  grid: number[];
  score: number;
  popped: number;
  done: boolean;
}

interface BubbleInternal {
  gameId: 'bubble';
  remainingMs: number;
  cols: number;
  rows: number;
  solo: boolean;
  players: [BubblePlayerInternal, BubblePlayerInternal];
}

interface MergePlayerInternal {
  grid: number[];
  score: number;
  best: number;
  moves: number;
  done: boolean;
}

interface MergeInternal {
  gameId: 'merge';
  remainingMs: number;
  solo: boolean;
  players: [MergePlayerInternal, MergePlayerInternal];
}

interface MemoryInternal {
  gameId: 'memory';
  solo: boolean;
  deck: number[];
  matched: boolean[];
  first: number | null;
  second: number | null;
  phase: 'play' | 'reveal';
  revealMs: number;
  turnSlot: Slot;
  pairs: [number, number];
  flips: [number, number];
}

interface Drop4Internal {
  gameId: 'drop4';
  phase: 'play' | 'result';
  cells: number[];
  roundsWon: [number, number];
  roundIndex: number;
  turnSlot: Slot;
  turnRemainingMs: number;
  roundRemainingMs: number;
  remainingMs: number;
  result: PublicDrop4Result | null;
}

type InternalGame =
  | QuizInternal
  | DoodleInternal
  | TapInternal
  | QuickDrawInternal
  | MindInternal
  | EchoInternal
  | GridInternal
  | RpsInternal
  | TankInternal
  | SlingInternal
  | BubbleInternal
  | MergeInternal
  | MemoryInternal
  | Drop4Internal;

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
  /** Single-player room: no slot 2, starts immediately, solo-capable games only. */
  solo: boolean;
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
  // Solo CPU games feed the room series (You vs CPU); solo score runs keep their own local bests.
  const soloScoreRun = room.solo && !isCpuSoloGame(gameId);
  if (winnerSlot && !soloScoreRun) room.series[slotIndex(winnerSlot)] += 1;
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
/* Mind Match                                                           */
/* ------------------------------------------------------------------ */

function mindPickerForRound(round: number): Slot {
  return round % 2 === 0 ? 1 : 2;
}

function createMindGame(): MindInternal {
  const prompts = pickMindPrompts(MIND_TOTAL_ROUNDS);
  const pickerSlot = mindPickerForRound(0);
  return {
    gameId: 'mind',
    round: 0,
    phase: 'question',
    remainingMs: MIND_ROUND_MS,
    prompts,
    pickerSlot,
    readerSlot: otherSlot(pickerSlot),
    pickerChoice: null,
    readerGuess: null,
    reveal: null,
    scores: [0, 0],
    reads: [0, 0],
  };
}

function finishMindRound(room: Room, g: MindInternal): void {
  const pickerChoice = g.pickerChoice;
  const readerGuess = g.readerGuess;
  const correct = pickerChoice !== null && readerGuess !== null && pickerChoice === readerGuess;
  let winnerSlot: Slot | null = null;
  let earned = 0;
  if (pickerChoice !== null) {
    if (correct) {
      winnerSlot = g.readerSlot;
      earned = MIND_READ_POINTS;
      g.scores[slotIndex(g.readerSlot)] += earned;
      g.reads[slotIndex(g.readerSlot)] += 1;
    } else {
      winnerSlot = g.pickerSlot;
      earned = MIND_FOOL_POINTS;
      g.scores[slotIndex(g.pickerSlot)] += earned;
    }
  }
  g.reveal = {
    pickerSlot: g.pickerSlot,
    readerSlot: g.readerSlot,
    pickerChoice,
    readerGuess,
    correct,
    winnerSlot,
    earned,
  };
  g.phase = 'reveal';
  g.remainingMs = MIND_REVEAL_MS;
  room.dirty = true;
}

function submitMindAnswer(room: Room, g: MindInternal, slot: Slot, option: number): void {
  if (g.phase !== 'question') return;
  const prompt = g.prompts[g.round];
  if (!Number.isInteger(option) || option < 0 || option >= prompt.options.length) return;
  if (slot === g.pickerSlot) {
    if (g.pickerChoice !== null) return;
    g.pickerChoice = option;
  } else if (slot === g.readerSlot) {
    if (g.readerGuess !== null) return;
    g.readerGuess = option;
  } else {
    return;
  }
  if (g.pickerChoice !== null && g.readerGuess !== null) finishMindRound(room, g);
  room.dirty = true;
}

function tickMind(room: Room, g: MindInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.phase === 'question') {
    if (g.remainingMs <= 0) finishMindRound(room, g);
    return;
  }
  if (g.remainingMs <= 0) {
    if (g.round + 1 >= MIND_TOTAL_ROUNDS) {
      const roundsPlayed = MIND_TOTAL_ROUNDS / 2;
      finishGame(
        room,
        winnerFromScores(g.scores),
        [g.scores[0], g.scores[1]],
        [`${g.reads[0]}/${roundsPlayed} reads`, `${g.reads[1]}/${roundsPlayed} reads`],
      );
    } else {
      g.round += 1;
      const pickerSlot = mindPickerForRound(g.round);
      g.pickerSlot = pickerSlot;
      g.readerSlot = otherSlot(pickerSlot);
      g.phase = 'question';
      g.remainingMs = MIND_ROUND_MS;
      g.pickerChoice = null;
      g.readerGuess = null;
      g.reveal = null;
      room.dirty = true;
    }
  }
}

function buildMindPublic(g: MindInternal, slot: Slot): PublicMindState {
  const prompt = g.prompts[g.round];
  const pickerAnswered = g.pickerChoice !== null;
  const readerAnswered = g.readerGuess !== null;
  return {
    gameId: 'mind',
    round: g.round,
    totalRounds: MIND_TOTAL_ROUNDS,
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    pickerSlot: g.pickerSlot,
    readerSlot: g.readerSlot,
    prompt: { tag: prompt.tag, prompt: prompt.prompt, options: prompt.options },
    answered: g.pickerSlot === 1 ? [pickerAnswered, readerAnswered] : [readerAnswered, pickerAnswered],
    yourChoice: slot === g.pickerSlot ? g.pickerChoice : g.readerGuess,
    reveal: g.phase === 'reveal' ? g.reveal : null,
    scores: [g.scores[0], g.scores[1]],
  };
}

/* ------------------------------------------------------------------ */
/* Color Echo                                                           */
/* ------------------------------------------------------------------ */

function echoInputMs(level: number): number {
  return 6000 + 900 * level;
}

function createEchoSequence(level: number): number[] {
  const seq: number[] = [];
  for (let i = 0; i < level; i++) {
    let pad = secureRandomInt(ECHO_PADS);
    if (i >= 2 && seq[i - 1] === pad && seq[i - 2] === pad) {
      pad = (pad + 1 + secureRandomInt(ECHO_PADS - 1)) % ECHO_PADS;
    }
    seq.push(pad);
  }
  return seq;
}

function createEchoGame(): EchoInternal {
  const sequence = createEchoSequence(ECHO_START_LEVEL);
  return {
    gameId: 'echo',
    phase: 'show',
    level: ECHO_START_LEVEL,
    remainingMs: ECHO_ON_MS,
    sequence,
    shown: 1,
    litPad: sequence[0],
    entered: [0, 0],
    failed: [false, false],
    roundsWon: [0, 0],
    clears: [0, 0],
    result: null,
  };
}

function beginEchoRound(room: Room, g: EchoInternal, level: number): void {
  const sequence = createEchoSequence(level);
  g.level = level;
  g.sequence = sequence;
  g.phase = 'show';
  g.shown = 1;
  g.litPad = sequence[0];
  g.remainingMs = ECHO_ON_MS;
  g.entered = [0, 0];
  g.failed = [false, false];
  g.result = null;
  room.dirty = true;
}

function echoFinishRound(room: Room, g: EchoInternal, winnerSlot: Slot | null, reason: EchoReason): void {
  if (winnerSlot) g.roundsWon[slotIndex(winnerSlot)] += 1;
  g.result = { winnerSlot, tie: winnerSlot === null, reason, level: g.level };
  g.phase = 'result';
  g.remainingMs = ECHO_RESULT_MS;
  g.litPad = null;
  room.dirty = true;
}

function resolveEchoInput(room: Room, g: EchoInternal): void {
  if (g.phase !== 'input') return;
  const a = g.entered[0];
  const b = g.entered[1];
  if (a === b) echoFinishRound(room, g, null, 'tie');
  else echoFinishRound(room, g, a > b ? 1 : 2, 'timeout');
}

function echoTap(room: Room, g: EchoInternal, slot: Slot, pad: number): void {
  if (g.phase !== 'input' || g.result) return;
  const i = slotIndex(slot);
  if (g.failed[i]) return;
  if (!Number.isInteger(pad) || pad < 0 || pad >= ECHO_PADS) return;
  const expected = g.sequence[g.entered[i]];
  if (pad !== expected) {
    g.failed[i] = true;
    room.dirty = true;
    if (g.failed[0] && g.failed[1]) resolveEchoInput(room, g);
    return;
  }
  g.entered[i] += 1;
  if (g.entered[i] >= g.sequence.length) {
    g.clears[i] += 1;
    echoFinishRound(room, g, slot, 'cleared');
    return;
  }
  room.dirty = true;
}

function tickEcho(room: Room, g: EchoInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.phase === 'show') {
    if (g.remainingMs > 0) return;
    if (g.litPad !== null) {
      g.litPad = null;
      g.remainingMs = ECHO_GAP_MS;
      room.dirty = true;
      return;
    }
    if (g.shown < g.sequence.length) {
      g.litPad = g.sequence[g.shown];
      g.shown += 1;
      g.remainingMs = ECHO_ON_MS;
      room.dirty = true;
      return;
    }
    g.phase = 'input';
    g.remainingMs = echoInputMs(g.level);
    room.dirty = true;
    return;
  }
  if (g.phase === 'input') {
    if (g.remainingMs <= 0) resolveEchoInput(room, g);
    return;
  }
  if (g.remainingMs <= 0) {
    if (g.roundsWon[0] >= ECHO_TARGET_WINS || g.roundsWon[1] >= ECHO_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.clears[0]} patterns`, `${g.clears[1]} patterns`],
      );
    } else {
      const replay = g.result?.tie ?? false;
      const nextLevel = replay ? g.level : Math.min(ECHO_MAX_LEVEL, g.level + 1);
      beginEchoRound(room, g, nextLevel);
    }
  }
}

function buildEchoPublic(g: EchoInternal): PublicEchoState {
  return {
    gameId: 'echo',
    phase: g.phase,
    level: g.level,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    litPad: g.phase === 'show' ? g.litPad : null,
    showProgress: g.shown,
    entered: [g.entered[0], g.entered[1]],
    failed: [g.failed[0], g.failed[1]],
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    result: g.phase === 'result' && g.result ? { ...g.result } : null,
  };
}

/* ------------------------------------------------------------------ */
/* Grid Grab                                                            */
/* ------------------------------------------------------------------ */

const GRID_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

function createGridGame(): GridInternal {
  return {
    gameId: 'grid',
    phase: 'play',
    cells: new Array<number>(GRID_SIZE * GRID_SIZE).fill(0),
    counts: [0, 0],
    totals: [0, 0],
    roundsWon: [0, 0],
    roundIndex: 1,
    turnSlot: 1,
    turnRemainingMs: GRID_TURN_MS,
    roundRemainingMs: GRID_ROUND_MS,
    resultRemainingMs: 0,
    result: null,
  };
}

function startGridRound(room: Room, g: GridInternal): void {
  const played = g.roundsWon[0] + g.roundsWon[1];
  g.roundIndex = Math.min(3, played + 1);
  g.turnSlot = played % 2 === 0 ? 1 : 2;
  g.cells = new Array<number>(GRID_SIZE * GRID_SIZE).fill(0);
  g.counts = [0, 0];
  g.phase = 'play';
  g.turnRemainingMs = GRID_TURN_MS;
  g.roundRemainingMs = GRID_ROUND_MS;
  g.resultRemainingMs = 0;
  g.result = null;
  room.dirty = true;
}

function findGridLine(cells: number[], index: number, slot: Slot): number[] | null {
  const row = Math.floor(index / GRID_SIZE);
  const col = index % GRID_SIZE;
  for (const [dr, dc] of GRID_DIRS) {
    const line: number[] = [index];
    for (const dir of [1, -1] as const) {
      let r = row + dr * dir;
      let c = col + dc * dir;
      while (r >= 0 && r < GRID_SIZE && c >= 0 && c < GRID_SIZE) {
        const idx = r * GRID_SIZE + c;
        if (cells[idx] !== slot) break;
        line.push(idx);
        r += dr * dir;
        c += dc * dir;
      }
    }
    if (line.length >= GRID_WIN_LENGTH) {
      line.sort((a, b) => a - b);
      return line;
    }
  }
  return null;
}

function gridFinishByCounts(room: Room, g: GridInternal, reason: 'full' | 'timeout'): void {
  const a = g.counts[0];
  const b = g.counts[1];
  const tie = a === b;
  const winnerSlot: Slot | null = tie ? null : a > b ? 1 : 2;
  if (winnerSlot) g.roundsWon[slotIndex(winnerSlot)] += 1;
  g.result = { winnerSlot, tie, reason, line: null, counts: [a, b] };
  g.phase = 'result';
  g.resultRemainingMs = GRID_RESULT_MS;
  g.turnRemainingMs = 0;
  g.roundRemainingMs = 0;
  room.dirty = true;
}

function gridClaim(room: Room, g: GridInternal, slot: Slot, index: number): void {
  if (g.phase !== 'play' || slot !== g.turnSlot) return;
  if (!Number.isInteger(index) || index < 0 || index >= g.cells.length) return;
  if (g.cells[index] !== 0) return;
  g.cells[index] = slot;
  g.counts[slotIndex(slot)] += 1;
  g.totals[slotIndex(slot)] += 1;
  const line = findGridLine(g.cells, index, slot);
  if (line) {
    g.roundsWon[slotIndex(slot)] += 1;
    g.result = { winnerSlot: slot, tie: false, reason: 'line', line, counts: [g.counts[0], g.counts[1]] };
    g.phase = 'result';
    g.resultRemainingMs = GRID_RESULT_MS;
    g.turnRemainingMs = 0;
    g.roundRemainingMs = 0;
    room.dirty = true;
    return;
  }
  if (g.counts[0] + g.counts[1] >= g.cells.length) {
    gridFinishByCounts(room, g, 'full');
    return;
  }
  g.turnSlot = otherSlot(slot);
  g.turnRemainingMs = GRID_TURN_MS;
  room.dirty = true;
}

function tickGrid(room: Room, g: GridInternal, dt: number): void {
  if (g.phase === 'play') {
    g.turnRemainingMs -= dt;
    g.roundRemainingMs -= dt;
    if (g.roundRemainingMs <= 0) {
      gridFinishByCounts(room, g, 'timeout');
      return;
    }
    if (g.turnRemainingMs <= 0) {
      g.turnSlot = otherSlot(g.turnSlot);
      g.turnRemainingMs = GRID_TURN_MS;
      room.dirty = true;
    }
    return;
  }
  g.resultRemainingMs -= dt;
  if (g.resultRemainingMs <= 0) {
    if (g.roundsWon[0] >= GRID_TARGET_WINS || g.roundsWon[1] >= GRID_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.totals[0]} tiles`, `${g.totals[1]} tiles`],
      );
    } else {
      startGridRound(room, g);
    }
  }
}

function buildGridPublic(g: GridInternal): PublicGridState {
  return {
    gameId: 'grid',
    phase: g.phase,
    remainingMs: g.phase === 'result' ? Math.max(0, Math.round(g.resultRemainingMs)) : 0,
    turnRemainingMs: g.phase === 'play' ? Math.max(0, Math.round(g.turnRemainingMs)) : 0,
    roundRemainingMs: g.phase === 'play' ? Math.max(0, Math.round(g.roundRemainingMs)) : 0,
    turnSlot: g.turnSlot,
    cells: [...g.cells],
    counts: [g.counts[0], g.counts[1]],
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    roundIndex: g.roundIndex,
    result:
      g.phase === 'result' && g.result
        ? {
            ...g.result,
            line: g.result.line ? [...g.result.line] : null,
            counts: [g.result.counts[0], g.result.counts[1]],
          }
        : null,
  };
}

/* ------------------------------------------------------------------ */
/* Showdown (rock-paper-scissors)                                       */
/* ------------------------------------------------------------------ */

function createRpsGame(): RpsInternal {
  return {
    gameId: 'rps',
    phase: 'choose',
    remainingMs: RPS_ROUND_MS,
    roundNumber: 1,
    choices: [null, null],
    roundsWon: [0, 0],
    result: null,
  };
}

function rpsBeats(a: RpsChoice, b: RpsChoice): boolean {
  return (
    (a === 'rock' && b === 'scissors') ||
    (a === 'paper' && b === 'rock') ||
    (a === 'scissors' && b === 'paper')
  );
}

function finishRpsRound(room: Room, g: RpsInternal): void {
  const [a, b] = g.choices;
  let winnerSlot: Slot | null = null;
  if (a && b) {
    if (rpsBeats(a, b)) winnerSlot = 1;
    else if (rpsBeats(b, a)) winnerSlot = 2;
  } else if (a && !b) {
    winnerSlot = 1;
  } else if (!a && b) {
    winnerSlot = 2;
  }
  if (winnerSlot) g.roundsWon[slotIndex(winnerSlot)] += 1;
  g.result = { winnerSlot, tie: winnerSlot === null, choices: [a, b] };
  g.phase = 'reveal';
  g.remainingMs = RPS_REVEAL_MS;
  room.dirty = true;
}

function rpsPick(room: Room, g: RpsInternal, slot: Slot, choice: unknown): void {
  if (g.phase !== 'choose') return;
  if (typeof choice !== 'string' || !(RPS_CHOICES as readonly string[]).includes(choice)) return;
  const i = slotIndex(slot);
  if (g.choices[i] !== null) return;
  g.choices[i] = choice as RpsChoice;
  if (g.choices[0] !== null && g.choices[1] !== null) finishRpsRound(room, g);
  room.dirty = true;
}

function tickRps(room: Room, g: RpsInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.phase === 'choose') {
    if (g.remainingMs <= 0) finishRpsRound(room, g);
    return;
  }
  if (g.remainingMs <= 0) {
    if (g.roundsWon[0] >= RPS_TARGET_WINS || g.roundsWon[1] >= RPS_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.roundsWon[0]} rounds won`, `${g.roundsWon[1]} rounds won`],
      );
    } else {
      g.roundNumber = Math.min(5, g.roundsWon[0] + g.roundsWon[1] + 1);
      g.phase = 'choose';
      g.remainingMs = RPS_ROUND_MS;
      g.choices = [null, null];
      g.result = null;
      room.dirty = true;
    }
  }
}

function buildRpsPublic(g: RpsInternal, slot: Slot): PublicRpsState {
  return {
    gameId: 'rps',
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    roundNumber: g.roundNumber,
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    answered: [g.choices[0] !== null, g.choices[1] !== null],
    yourChoice: g.choices[slotIndex(slot)],
    result:
      g.phase === 'reveal' && g.result
        ? { ...g.result, choices: [g.result.choices[0], g.result.choices[1]] }
        : null,
  };
}

/* ------------------------------------------------------------------ */
/* Tank Tussle                                                          */
/* ------------------------------------------------------------------ */

function tankFreshRound(g: TankInternal): void {
  const played = g.roundsWon[0] + g.roundsWon[1];
  g.roundIndex = Math.min(3, played + 1);
  g.turnSlot = played % 2 === 0 ? 1 : 2;
  g.hp = [TANK_MAX_HP, TANK_MAX_HP];
  g.terrain = createTankTerrain(secureRandomInt(1_000_000_000));
  g.wind = secureRandomInt(7) - 3;
  g.tanksX = [TANK_TANKS_X[0], TANK_TANKS_X[1]];
  g.phase = 'aim';
  g.turnRemainingMs = TANK_TURN_MS;
  g.roundRemainingMs = TANK_ROUND_MS;
  g.phaseRemainingMs = 0;
  g.shot = null;
  g.impact = null;
  g.roundOver = false;
  g.roundWinner = null;
  g.aiDelayMs = g.solo && g.turnSlot === 2 ? 1000 + secureRandomInt(600) : null;
}

function createTankGame(solo = false): TankInternal {
  const g: TankInternal = {
    gameId: 'tank',
    phase: 'aim',
    roundIndex: 1,
    solo,
    aiDelayMs: null,
    turnSlot: 1,
    hp: [TANK_MAX_HP, TANK_MAX_HP],
    roundsWon: [0, 0],
    terrain: [],
    wind: 0,
    tanksX: [TANK_TANKS_X[0], TANK_TANKS_X[1]],
    turnRemainingMs: TANK_TURN_MS,
    roundRemainingMs: TANK_ROUND_MS,
    phaseRemainingMs: 0,
    shot: null,
    impact: null,
    roundOver: false,
    roundWinner: null,
  };
  tankFreshRound(g);
  return g;
}

function tankFire(room: Room, g: TankInternal, slot: Slot, rawAngle: unknown, rawPower: unknown): void {
  if (g.phase !== 'aim' || slot !== g.turnSlot) return;
  const angle = Number(rawAngle);
  const power = Number(rawPower);
  if (!Number.isFinite(angle) || !Number.isFinite(power)) return;
  const a = clamp(angle, 0, 85);
  const p = clamp(power, 0, 1);
  const outcome = simulateTankShot({
    slot,
    angle: a,
    power: p,
    terrain: g.terrain,
    tanksX: g.tanksX,
    wind: g.wind,
  });
  g.shot = { slot, angle: a, power: p, flightMs: outcome.flightMs, outcome };
  g.phase = 'flying';
  g.phaseRemainingMs = outcome.flightMs;
  g.turnRemainingMs = 0;
  g.impact = null;
  g.roundOver = false;
  g.roundWinner = null;
  g.aiDelayMs = null;
  room.dirty = true;
}

/** CPU artillery brain: scans legal arcs for a hit, takes it ~52% of the time, otherwise lands close. */
function tankCpuChooseShot(g: TankInternal): { angle: number; power: number } {
  const targetX = g.tanksX[0];
  const targetY = terrainHeightAt(g.terrain, targetX) - 22;
  let bestDmg = 0;
  const goodShots: { angle: number; power: number }[] = [];
  let softBest: { angle: number; power: number; dist: number } | null = null;
  for (let angle = 10; angle <= 80; angle += 2) {
    for (let pi = 30; pi <= 98; pi += 3) {
      const power = pi / 100;
      const out = simulateTankShot({
        slot: 2,
        angle,
        power,
        terrain: g.terrain,
        tanksX: g.tanksX,
        wind: g.wind,
      });
      const dmg = out.damage[0];
      if (dmg > bestDmg) {
        bestDmg = dmg;
        goodShots.length = 0;
        goodShots.push({ angle, power });
      } else if (dmg === bestDmg && dmg > 0) {
        goodShots.push({ angle, power });
      }
      if (dmg <= 18) {
        const dist = Math.hypot(out.impactX - targetX, out.impactY - targetY);
        if (!softBest || dist < softBest.dist) softBest = { angle, power, dist };
      }
    }
  }
  if (bestDmg >= 25 && goodShots.length && secureRandomInt(100) < 52) {
    const pick = goodShots[secureRandomInt(goodShots.length)];
    return {
      angle: clamp(pick.angle + (secureRandomInt(5) - 2), 0, 85),
      power: clamp(pick.power + (secureRandomInt(5) - 2) * 0.005, 0.05, 1),
    };
  }
  if (softBest) return { angle: softBest.angle, power: softBest.power };
  return { angle: 45, power: 0.65 };
}

function tickTank(room: Room, g: TankInternal, dt: number): void {
  if (g.phase === 'aim') {
    g.roundRemainingMs -= dt;
    g.turnRemainingMs -= dt;
    if (g.roundRemainingMs <= 0) {
      g.roundRemainingMs = 0;
      const winner: Slot | null = g.hp[0] === g.hp[1] ? null : g.hp[0] > g.hp[1] ? 1 : 2;
      if (winner) g.roundsWon[slotIndex(winner)] += 1;
      g.roundOver = true;
      g.roundWinner = winner;
      g.phase = 'result';
      g.phaseRemainingMs = TANK_RESULT_MS;
      g.turnRemainingMs = 0;
      g.shot = null;
      g.impact = null;
      g.aiDelayMs = null;
      room.dirty = true;
      return;
    }
    if (g.solo && g.turnSlot === 2) {
      if (g.aiDelayMs !== null) {
        g.aiDelayMs -= dt;
        if (g.aiDelayMs <= 0) {
          g.aiDelayMs = null;
          const pick = tankCpuChooseShot(g);
          tankFire(room, g, 2, pick.angle, pick.power);
        }
      }
      return;
    }
    if (g.turnRemainingMs <= 0) {
      g.turnSlot = otherSlot(g.turnSlot);
      g.turnRemainingMs = TANK_TURN_MS;
      g.aiDelayMs = g.solo && g.turnSlot === 2 ? 1000 + secureRandomInt(600) : null;
      room.dirty = true;
    }
    return;
  }

  if (g.phase === 'flying') {
    g.phaseRemainingMs -= dt;
    if (g.phaseRemainingMs > 0) return;
    const shot = g.shot;
    g.phase = 'result';
    g.phaseRemainingMs = TANK_RESULT_MS;
    g.turnRemainingMs = 0;
    if (!shot) {
      room.dirty = true;
      return;
    }
    const out = shot.outcome;
    for (let k = 0; k < 2; k++) g.hp[k] = Math.max(0, g.hp[k] - out.damage[k]);
    g.impact = {
      x: out.impactX,
      y: out.impactY,
      damage: out.hitSlot ? out.damage[slotIndex(out.hitSlot)] : 0,
      hitSlot: out.hitSlot,
      direct: out.direct,
    };
    if (g.hp[0] <= 0 || g.hp[1] <= 0) {
      const winner: Slot | null = g.hp[0] <= 0 && g.hp[1] <= 0 ? null : g.hp[0] <= 0 ? 2 : 1;
      if (winner) g.roundsWon[slotIndex(winner)] += 1;
      g.roundOver = true;
      g.roundWinner = winner;
    } else {
      g.roundOver = false;
      g.roundWinner = null;
    }
    room.dirty = true;
    return;
  }

  // result pause
  g.phaseRemainingMs -= dt;
  if (g.phaseRemainingMs > 0) return;
  if (g.roundOver) {
    if (g.roundsWon[0] >= TANK_TARGET_WINS || g.roundsWon[1] >= TANK_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.roundsWon[0]} rounds won`, `${g.roundsWon[1]} rounds won`],
      );
    } else {
      tankFreshRound(g);
      room.dirty = true;
    }
  } else {
    g.turnSlot = otherSlot(g.turnSlot);
    g.phase = 'aim';
    g.turnRemainingMs = TANK_TURN_MS;
    g.shot = null;
    g.impact = null;
    g.aiDelayMs = g.solo && g.turnSlot === 2 ? 1000 + secureRandomInt(600) : null;
    room.dirty = true;
  }
}

function buildTankPublic(g: TankInternal): PublicTankState {
  const showShot = (g.phase === 'flying' || g.phase === 'result') && g.shot ? g.shot : null;
  return {
    gameId: 'tank',
    phase: g.phase,
    roundIndex: g.roundIndex,
    turnSlot: g.turnSlot,
    hp: [g.hp[0], g.hp[1]],
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    turnRemainingMs: g.phase === 'aim' ? Math.max(0, Math.round(g.turnRemainingMs)) : 0,
    roundRemainingMs: Math.max(0, Math.round(g.roundRemainingMs)),
    phaseRemainingMs: Math.max(0, Math.round(g.phaseRemainingMs)),
    terrain: [...g.terrain],
    wind: g.wind,
    tanksX: [g.tanksX[0], g.tanksX[1]],
    shot: showShot
      ? { slot: showShot.slot, angle: showShot.angle, power: showShot.power, flightMs: showShot.flightMs }
      : null,
    impact:
      g.phase === 'result' && g.impact
        ? {
            x: g.impact.x,
            y: g.impact.y,
            damage: g.impact.damage,
            hitSlot: g.impact.hitSlot,
            direct: g.impact.direct,
          }
        : null,
    roundOver: g.roundOver,
    roundWinner: g.roundWinner,
  };
}

/* ------------------------------------------------------------------ */
/* Fowl Play                                                            */
/* ------------------------------------------------------------------ */

function slingCloneLayout(layout: SlingObject[]): SlingObject[] {
  return layout.map((o) => ({ ...o, held: [...o.held] }));
}

function slingTotalPigs(layout: SlingObject[]): number {
  let n = 0;
  for (const o of layout) if (o.kind === 'pig') n += 1;
  return n;
}

function makeSlingPlayer(layout: SlingObject[]): SlingPlayerInternal {
  return {
    alive: new Set(layout.map((o) => o.id)),
    birdsLeft: SLING_BIRDS,
    pigsKnocked: 0,
    done: false,
    lastShot: null,
  };
}

function createSlingGame(solo = false): SlingInternal {
  const layout = slingCloneLayout(SLING_LAYOUTS[0]);
  return {
    gameId: 'sling',
    phase: 'play',
    roundIndex: 1,
    solo,
    soloScore: 0,
    soloMapsCleared: 0,
    layout,
    players: [makeSlingPlayer(layout), makeSlingPlayer(layout)],
    roundsWon: [0, 0],
    roundRemainingMs: SLING_ROUND_MS,
    resultRemainingMs: 0,
    pendingResolveMs: null,
    pendingReason: null,
    result: null,
    shotSeq: 0,
  };
}

function slingFreshRound(room: Room, g: SlingInternal): void {
  const played = g.roundsWon[0] + g.roundsWon[1];
  g.roundIndex = Math.min(3, played + 1);
  const template = SLING_LAYOUTS[Math.min(SLING_LAYOUTS.length - 1, g.roundIndex - 1)];
  g.layout = slingCloneLayout(template);
  g.players = [makeSlingPlayer(g.layout), makeSlingPlayer(g.layout)];
  g.phase = 'play';
  g.roundRemainingMs = SLING_ROUND_MS;
  g.resultRemainingMs = 0;
  g.pendingResolveMs = null;
  g.pendingReason = null;
  g.result = null;
  room.dirty = true;
}

/* --------------------------- Fowl Play solo run --------------------------- */

function finishSoloSling(room: Room, g: SlingInternal, mapsCleared: number): void {
  finishGame(
    room,
    1,
    [g.soloScore, 0],
    [`${mapsCleared} of ${SLING_LAYOUTS.length} maps · ${g.soloScore} pts`, 'solo run'],
  );
}

function slingSoloNextMap(room: Room, g: SlingInternal): void {
  g.roundIndex = Math.min(SLING_LAYOUTS.length, g.roundIndex + 1);
  g.layout = slingCloneLayout(SLING_LAYOUTS[g.roundIndex - 1]);
  g.players = [makeSlingPlayer(g.layout), makeSlingPlayer(g.layout)];
  g.phase = 'play';
  g.roundRemainingMs = SLING_ROUND_MS;
  g.resultRemainingMs = 0;
  g.pendingResolveMs = null;
  g.pendingReason = null;
  g.result = null;
  room.dirty = true;
}

function slingCheckDone(g: SlingInternal): void {
  const total = slingTotalPigs(g.layout);
  for (const p of g.players) {
    if (p.pigsKnocked >= total || p.birdsLeft <= 0) p.done = true;
  }
}

function slingScheduleResolve(
  room: Room,
  g: SlingInternal,
  flightMs: number,
  reason: SlingResultReason,
): void {
  const delay = Math.max(140, flightMs + 140);
  g.pendingResolveMs = g.pendingResolveMs === null ? delay : Math.max(g.pendingResolveMs, delay);
  if (!g.pendingReason) g.pendingReason = reason;
  room.dirty = true;
}

function slingFire(room: Room, g: SlingInternal, slot: Slot, rawAngle: unknown, rawPower: unknown): void {
  if (g.phase !== 'play' || g.pendingResolveMs !== null) return;
  if (g.solo && slot !== 1) return;
  const p = g.players[slotIndex(slot)];
  if (!p || p.done || p.birdsLeft <= 0) return;
  const angle = Number(rawAngle);
  const power = Number(rawPower);
  if (!Number.isFinite(angle) || !Number.isFinite(power)) return;
  const a = clamp(angle, 0, 85);
  const pw = clamp(power, 0, 1);

  const out = simulateSlingShot({ layout: g.layout, alive: [...p.alive], angle: a, power: pw });
  const kindById = new Map(g.layout.map((o) => [o.id, o.kind]));
  let knockedPigs = 0;
  for (const id of out.knockedIds) {
    if (p.alive.delete(id) && kindById.get(id) === 'pig') knockedPigs += 1;
  }
  p.pigsKnocked += knockedPigs;
  p.birdsLeft = Math.max(0, p.birdsLeft - 1);
  p.lastShot = {
    id: ++g.shotSeq,
    angle: a,
    power: pw,
    path: out.path,
    flightMs: out.flightMs,
    impactX: out.impactX,
    impactY: out.impactY,
    hitId: out.hitId,
    knockedIds: [...out.knockedIds],
  };

  if (g.solo) {
    // Solo 3-map score chase: 100/pig, 500 clear bonus + 150 per unused bird.
    g.soloScore += knockedPigs * 100;
    const total = slingTotalPigs(g.layout);
    if (p.pigsKnocked >= total) {
      g.soloScore += 500 + p.birdsLeft * 150;
      g.soloMapsCleared += 1;
      p.done = true;
      slingScheduleResolve(room, g, out.flightMs, 'cleared');
    } else if (p.birdsLeft <= 0) {
      p.done = true;
      slingScheduleResolve(room, g, out.flightMs + 700, 'more');
    } else {
      room.dirty = true;
    }
    return;
  }

  slingCheckDone(g);

  const total = slingTotalPigs(g.layout);
  const cleared = p.pigsKnocked >= total;
  if (cleared) {
    slingScheduleResolve(room, g, out.flightMs, 'cleared');
  } else if (g.players[0].done && g.players[1].done) {
    slingScheduleResolve(room, g, out.flightMs, g.roundRemainingMs <= 0 ? 'time' : 'more');
  }
  room.dirty = true;
}

function resolveSlingRound(room: Room, g: SlingInternal, reason: SlingResultReason): void {
  const total = slingTotalPigs(g.layout);
  const [a, b] = g.players;
  const aAll = a.pigsKnocked >= total;
  const bAll = b.pigsKnocked >= total;

  let winner: Slot | null = null;
  if (a.pigsKnocked !== b.pigsKnocked) winner = a.pigsKnocked > b.pigsKnocked ? 1 : 2;
  else if (aAll !== bAll) winner = aAll ? 1 : 2;
  else if (a.birdsLeft !== b.birdsLeft) winner = a.birdsLeft > b.birdsLeft ? 1 : 2;

  let finalReason: SlingResultReason;
  if (winner && (aAll || bAll)) finalReason = 'cleared';
  else if (winner) finalReason = reason === 'time' ? 'time' : 'more';
  else finalReason = 'tie';

  if (winner) g.roundsWon[slotIndex(winner)] += 1;
  g.phase = 'result';
  g.resultRemainingMs = SLING_RESULT_MS;
  g.pendingResolveMs = null;
  g.pendingReason = null;
  g.result = { winnerSlot: winner, tie: winner === null, reason: finalReason };
  room.dirty = true;
}

function tickSling(room: Room, g: SlingInternal, dt: number): void {
  if (g.phase === 'result') {
    g.resultRemainingMs -= dt;
    if (g.resultRemainingMs > 0) return;
    if (g.solo) {
      slingSoloNextMap(room, g);
      return;
    }
    if (g.roundsWon[0] >= SLING_TARGET_WINS || g.roundsWon[1] >= SLING_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.roundsWon[0]} rounds won`, `${g.roundsWon[1]} rounds won`],
      );
    } else {
      slingFreshRound(room, g);
    }
    return;
  }

  if (g.pendingResolveMs !== null) {
    g.pendingResolveMs -= dt;
    if (g.pendingResolveMs > 0) return;
    if (g.solo) {
      if (g.pendingReason === 'cleared' && g.roundIndex < SLING_LAYOUTS.length) {
        g.phase = 'result';
        g.resultRemainingMs = SLING_SOLO_RESULT_MS;
        g.pendingResolveMs = null;
        g.pendingReason = null;
        g.result = { winnerSlot: 1, tie: false, reason: 'cleared' };
        room.dirty = true;
      } else {
        finishSoloSling(room, g, g.soloMapsCleared);
      }
      return;
    }
    resolveSlingRound(room, g, g.pendingReason ?? 'more');
    return;
  }

  g.roundRemainingMs -= dt;
  if (g.roundRemainingMs <= 0) {
    g.roundRemainingMs = 0;
    if (g.solo) finishSoloSling(room, g, g.soloMapsCleared);
    else resolveSlingRound(room, g, 'time');
  }
}

function buildSlingPublic(g: SlingInternal, slot: Slot): PublicSlingState {
  const you = g.players[slotIndex(slot)];
  const opp = g.players[slotIndex(otherSlot(slot))];
  const result: PublicSlingResult | null =
    g.phase === 'result' && g.result
      ? {
          winnerSlot: g.result.winnerSlot,
          tie: g.result.tie,
          reason: g.result.reason,
          myPigs: you.pigsKnocked,
          oppPigs: opp.pigsKnocked,
        }
      : null;
  const last = g.phase === 'play' ? you.lastShot : null;
  return {
    gameId: 'sling',
    phase: g.phase,
    roundIndex: g.roundIndex,
    layout: slingCloneLayout(g.layout),
    alive: g.layout.filter((o) => you.alive.has(o.id)).map((o) => o.id),
    birdsLeft: you.birdsLeft,
    oppBirdsLeft: g.solo ? 0 : opp.birdsLeft,
    pigsKnocked: you.pigsKnocked,
    oppPigsKnocked: g.solo ? 0 : opp.pigsKnocked,
    totalPigs: slingTotalPigs(g.layout),
    done: you.done,
    oppDone: g.solo ? false : opp.done,
    lastShot: last
      ? {
          id: last.id,
          angle: last.angle,
          power: last.power,
          path: [...last.path],
          flightMs: last.flightMs,
          impactX: last.impactX,
          impactY: last.impactY,
          hitId: last.hitId,
          knockedIds: [...last.knockedIds],
        }
      : null,
    roundRemainingMs: Math.max(0, Math.round(g.roundRemainingMs)),
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    result,
    solo: g.solo ? true : undefined,
    score: g.solo ? g.soloScore : undefined,
    mapsCleared: g.solo ? g.soloMapsCleared : undefined,
    totalMaps: g.solo ? SLING_LAYOUTS.length : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Bubble Breaker                                                       */
/* ------------------------------------------------------------------ */

function bubbleFreshPlayer(grid: number[]): BubblePlayerInternal {
  return { grid: [...grid], score: 0, popped: 0, done: false };
}

function createBubbleGame(solo = false): BubbleInternal {
  const grid = createBubbleGrid(secureRandomInt(1_000_000_000), BUBBLE_COLS, BUBBLE_ROWS);
  return {
    gameId: 'bubble',
    remainingMs: BUBBLE_ROUND_MS,
    cols: BUBBLE_COLS,
    rows: BUBBLE_ROWS,
    solo,
    players: [bubbleFreshPlayer(grid), bubbleFreshPlayer(grid)],
  };
}

function finishBubble(room: Room, g: BubbleInternal): void {
  const a = g.players[0];
  const b = g.players[1];
  if (g.solo) {
    finishGame(room, 1, [a.score, 0], [`${a.popped} bubbles popped`, `best run ${a.score}`]);
    return;
  }
  let winner: Slot | null = null;
  if (a.score !== b.score) winner = a.score > b.score ? 1 : 2;
  else if (a.popped !== b.popped) winner = a.popped > b.popped ? 1 : 2;
  finishGame(
    room,
    winner,
    [a.score, b.score],
    [`${a.popped} bubbles popped`, `${b.popped} bubbles popped`],
  );
}

function bubblePop(room: Room, g: BubbleInternal, slot: Slot, rawIndex: unknown): void {
  if (g.solo && slot !== 1) return;
  const p = g.players[slotIndex(slot)];
  if (!p || p.done) return;
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index >= g.cols * g.rows) return;
  const res = popBubbleGroup(p.grid, index, g.cols, g.rows);
  if (!res) return;
  p.grid = res.grid;
  p.popped += res.popped;
  p.score += res.points;
  if (!bubbleHasMoves(p.grid, g.cols, g.rows)) {
    p.done = true;
    if (g.solo) {
      finishBubble(room, g);
      return;
    }
  }
  if (g.players[0].done && g.players[1].done) {
    finishBubble(room, g);
    return;
  }
  room.dirty = true;
}

function tickBubble(room: Room, g: BubbleInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.remainingMs <= 0) {
    g.remainingMs = 0;
    finishBubble(room, g);
  }
}

function buildBubblePublic(g: BubbleInternal, slot: Slot): PublicBubbleState {
  const you = g.players[slotIndex(slot)];
  const opp = g.players[slotIndex(otherSlot(slot))];
  return {
    gameId: 'bubble',
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    cols: g.cols,
    rows: g.rows,
    board: [...you.grid],
    score: you.score,
    oppScore: g.solo ? 0 : opp.score,
    popped: you.popped,
    oppPopped: g.solo ? 0 : opp.popped,
    done: you.done,
    oppDone: g.solo ? false : opp.done,
  };
}

/* ------------------------------------------------------------------ */
/* Merge Up                                                             */
/* ------------------------------------------------------------------ */

function mergeSpawnTile(grid: number[]): void {
  const empty = mergeEmptyCells(grid);
  if (!empty.length) return;
  const cell = empty[secureRandomInt(empty.length)];
  grid[cell] = secureRandomInt(10) === 0 ? 4 : 2;
}

function makeMergePlayer(): MergePlayerInternal {
  const grid = new Array<number>(MERGE_SIZE * MERGE_SIZE).fill(0);
  mergeSpawnTile(grid);
  mergeSpawnTile(grid);
  return { grid, score: 0, best: mergeBestTile(grid), moves: 0, done: false };
}

function createMergeGame(solo = false): MergeInternal {
  return {
    gameId: 'merge',
    remainingMs: MERGE_ROUND_MS,
    solo,
    players: [makeMergePlayer(), makeMergePlayer()],
  };
}

function finishMerge(room: Room, g: MergeInternal): void {
  const a = g.players[0];
  const b = g.players[1];
  if (g.solo) {
    finishGame(room, 1, [a.score, 0], [`best tile ${a.best}`, `${a.moves} moves`]);
    return;
  }
  let winner: Slot | null = null;
  if (a.score !== b.score) winner = a.score > b.score ? 1 : 2;
  else if (a.best !== b.best) winner = a.best > b.best ? 1 : 2;
  finishGame(
    room,
    winner,
    [a.score, b.score],
    [`best tile ${a.best}`, `best tile ${b.best}`],
  );
}

function mergeAction(room: Room, g: MergeInternal, slot: Slot, rawDir: unknown): void {
  if (g.solo && slot !== 1) return;
  const p = g.players[slotIndex(slot)];
  if (!p || p.done) return;
  if (rawDir !== 'left' && rawDir !== 'right' && rawDir !== 'up' && rawDir !== 'down') return;
  const res = mergeMove(p.grid, rawDir as MergeDir, MERGE_SIZE);
  if (!res.moved) return;
  p.grid = res.grid;
  p.score += res.gained;
  p.moves += 1;
  mergeSpawnTile(p.grid);
  p.best = Math.max(p.best, mergeBestTile(p.grid));
  if (!mergeCanMove(p.grid, MERGE_SIZE)) p.done = true;
  if (g.solo) {
    if (p.done) {
      finishMerge(room, g);
      return;
    }
    room.dirty = true;
    return;
  }
  if (g.players[0].done && g.players[1].done) {
    finishMerge(room, g);
    return;
  }
  room.dirty = true;
}

function mergeStop(room: Room, g: MergeInternal, slot: Slot): void {
  if (g.solo && slot !== 1) return;
  const p = g.players[slotIndex(slot)];
  if (!p || p.done) return;
  p.done = true;
  if (g.solo || (g.players[0].done && g.players[1].done)) {
    finishMerge(room, g);
    return;
  }
  room.dirty = true;
}

function tickMerge(room: Room, g: MergeInternal, dt: number): void {
  g.remainingMs -= dt;
  if (g.remainingMs <= 0) {
    g.remainingMs = 0;
    finishMerge(room, g);
  }
}

function buildMergePublic(g: MergeInternal, slot: Slot): PublicMergeState {
  const you = g.players[slotIndex(slot)];
  const opp = g.players[slotIndex(otherSlot(slot))];
  return {
    gameId: 'merge',
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    grid: [...you.grid],
    score: you.score,
    best: you.best,
    moves: you.moves,
    done: you.done,
    oppScore: g.solo ? 0 : opp.score,
    oppBest: g.solo ? 0 : opp.best,
    oppDone: g.solo ? false : opp.done,
  };
}

/* ------------------------------------------------------------------ */
/* Memory Match                                                         */
/* ------------------------------------------------------------------ */

function createMemoryGame(solo = false): MemoryInternal {
  const deck = createMemoryDeck(MEMORY_PAIRS, (n) => secureRandomInt(n));
  return {
    gameId: 'memory',
    solo,
    deck,
    matched: new Array<boolean>(MEMORY_PAIRS * 2).fill(false),
    first: null,
    second: null,
    phase: 'play',
    revealMs: 0,
    turnSlot: 1,
    pairs: [0, 0],
    flips: [0, 0],
  };
}

function memoryFlip(room: Room, g: MemoryInternal, slot: Slot, rawIndex: unknown): void {
  if (g.phase !== 'play') return;
  if (g.solo && slot !== 1) return;
  if (!g.solo && slot !== g.turnSlot) return;
  const index = Number(rawIndex);
  if (!Number.isInteger(index) || index < 0 || index >= g.deck.length) return;
  if (g.matched[index] || g.first === index) return;
  if (g.first === null) {
    g.first = index;
    g.flips[slotIndex(slot)] += 1;
    room.dirty = true;
    return;
  }
  if (g.second !== null) return;
  g.second = index;
  g.flips[slotIndex(slot)] += 1;
  const match = g.deck[g.first] === g.deck[index];
  g.phase = 'reveal';
  g.revealMs = match ? MEMORY_MATCH_MS : MEMORY_MISS_MS;
  room.dirty = true;
}

function finishMemory(room: Room, g: MemoryInternal): void {
  if (g.solo) {
    const score = Math.max(0, 1000 + g.pairs[0] * 100 - g.flips[0] * 5);
    finishGame(room, 1, [score, 0], [`${MEMORY_PAIRS} pairs · ${g.flips[0]} flips`, 'solo run']);
    return;
  }
  let winner: Slot | null = null;
  if (g.pairs[0] !== g.pairs[1]) winner = g.pairs[0] > g.pairs[1] ? 1 : 2;
  else if (g.flips[0] !== g.flips[1]) winner = g.flips[0] < g.flips[1] ? 1 : 2;
  finishGame(
    room,
    winner,
    [g.pairs[0], g.pairs[1]],
    [`${g.pairs[0]} pairs · ${g.flips[0]} flips`, `${g.pairs[1]} pairs · ${g.flips[1]} flips`],
  );
}

function tickMemory(room: Room, g: MemoryInternal, dt: number): void {
  if (g.phase !== 'reveal') return;
  g.revealMs -= dt;
  if (g.revealMs > 0) return;
  const a = g.first;
  const b = g.second;
  g.revealMs = 0;
  g.first = null;
  g.second = null;
  g.phase = 'play';
  if (a !== null && b !== null && g.deck[a] === g.deck[b]) {
    g.matched[a] = true;
    g.matched[b] = true;
    g.pairs[slotIndex(g.turnSlot)] += 1;
    room.dirty = true;
    if (g.matched.every(Boolean)) finishMemory(room, g);
    return;
  }
  if (!g.solo) g.turnSlot = otherSlot(g.turnSlot);
  room.dirty = true;
}

function buildMemoryPublic(g: MemoryInternal, _slot: Slot): PublicMemoryState {
  const cards = g.deck.map((icon, i) => (g.matched[i] || i === g.first || i === g.second ? icon : -1));
  const revealed: number[] = [];
  if (g.first !== null) revealed.push(g.first);
  if (g.second !== null) revealed.push(g.second);
  return {
    gameId: 'memory',
    phase: g.phase,
    remainingMs: Math.max(0, Math.round(g.revealMs)),
    cards,
    matched: [...g.matched],
    revealed,
    turnSlot: g.turnSlot,
    pairs: [g.pairs[0], g.pairs[1]],
    flips: [g.flips[0], g.flips[1]],
    totalPairs: MEMORY_PAIRS,
  };
}

/* ------------------------------------------------------------------ */
/* Drop Four                                                            */
/* ------------------------------------------------------------------ */

function drop4FreshRound(g: Drop4Internal): void {
  const played = g.roundsWon[0] + g.roundsWon[1];
  g.roundIndex = Math.min(3, played + 1);
  g.turnSlot = played % 2 === 0 ? 1 : 2;
  g.cells = new Array<number>(DROP4_COLS * DROP4_ROWS).fill(0);
  g.phase = 'play';
  g.turnRemainingMs = DROP4_TURN_MS;
  g.roundRemainingMs = DROP4_ROUND_MS;
  g.remainingMs = 0;
  g.result = null;
}

function createDrop4Game(): Drop4Internal {
  const g: Drop4Internal = {
    gameId: 'drop4',
    phase: 'play',
    cells: [],
    roundsWon: [0, 0],
    roundIndex: 1,
    turnSlot: 1,
    turnRemainingMs: DROP4_TURN_MS,
    roundRemainingMs: DROP4_ROUND_MS,
    remainingMs: 0,
    result: null,
  };
  drop4FreshRound(g);
  return g;
}

function drop4Action(room: Room, g: Drop4Internal, slot: Slot, rawCol: unknown): void {
  if (g.phase !== 'play' || slot !== g.turnSlot) return;
  const col = Number(rawCol);
  if (!Number.isInteger(col) || col < 0 || col >= DROP4_COLS) return;
  if (drop4ColumnFull(g.cells, col, DROP4_COLS, DROP4_ROWS)) return;
  const drop = drop4Drop(g.cells, col, DROP4_COLS, DROP4_ROWS);
  if (!drop) return;
  const cells = [...g.cells];
  cells[drop.row * DROP4_COLS + col] = slot;
  g.cells = cells;
  const line = drop4FindLine(cells, drop.row, col, slot, DROP4_COLS, DROP4_ROWS);
  if (line) {
    g.roundsWon[slotIndex(slot)] += 1;
    g.phase = 'result';
    g.result = {
      winnerSlot: slot,
      tie: false,
      reason: 'connect',
      line,
      counts: drop4Counts(cells),
    };
    g.remainingMs = DROP4_RESULT_MS;
    g.turnRemainingMs = 0;
    g.roundRemainingMs = 0;
    room.dirty = true;
    return;
  }
  if (drop4IsFull(cells)) {
    g.phase = 'result';
    g.result = {
      winnerSlot: null,
      tie: true,
      reason: 'full',
      line: null,
      counts: drop4Counts(cells),
    };
    g.remainingMs = DROP4_RESULT_MS;
    g.turnRemainingMs = 0;
    g.roundRemainingMs = 0;
    room.dirty = true;
    return;
  }
  g.turnSlot = otherSlot(g.turnSlot);
  g.turnRemainingMs = DROP4_TURN_MS;
  room.dirty = true;
}

function tickDrop4(room: Room, g: Drop4Internal, dt: number): void {
  if (g.phase === 'result') {
    g.remainingMs -= dt;
    if (g.remainingMs > 0) return;
    g.remainingMs = 0;
    if (g.roundsWon[0] >= DROP4_TARGET_WINS || g.roundsWon[1] >= DROP4_TARGET_WINS) {
      const winner: Slot = g.roundsWon[0] > g.roundsWon[1] ? 1 : 2;
      finishGame(
        room,
        winner,
        [g.roundsWon[0], g.roundsWon[1]],
        [`${g.roundsWon[0]} rounds won`, `${g.roundsWon[1]} rounds won`],
      );
    } else {
      drop4FreshRound(g);
      room.dirty = true;
    }
    return;
  }

  g.turnRemainingMs -= dt;
  g.roundRemainingMs -= dt;
  if (g.roundRemainingMs <= 0) {
    const counts = drop4Counts(g.cells);
    const winner: Slot | null = counts[0] === counts[1] ? null : counts[0] > counts[1] ? 1 : 2;
    if (winner) g.roundsWon[slotIndex(winner)] += 1;
    g.phase = 'result';
    g.result = {
      winnerSlot: winner,
      tie: winner === null,
      reason: 'timeout',
      line: null,
      counts,
    };
    g.remainingMs = DROP4_RESULT_MS;
    g.turnRemainingMs = 0;
    g.roundRemainingMs = 0;
    room.dirty = true;
    return;
  }
  if (g.turnRemainingMs <= 0) {
    g.turnSlot = otherSlot(g.turnSlot);
    g.turnRemainingMs = DROP4_TURN_MS;
    room.dirty = true;
  }
}

function buildDrop4Public(g: Drop4Internal): PublicDrop4State {
  return {
    gameId: 'drop4',
    phase: g.phase,
    cells: [...g.cells],
    roundsWon: [g.roundsWon[0], g.roundsWon[1]],
    roundIndex: g.roundIndex,
    turnSlot: g.turnSlot,
    turnRemainingMs: Math.max(0, Math.round(g.turnRemainingMs)),
    roundRemainingMs: Math.max(0, Math.round(g.roundRemainingMs)),
    remainingMs: Math.max(0, Math.round(g.remainingMs)),
    result: g.result
      ? {
          ...g.result,
          line: g.result.line ? [...g.result.line] : null,
          counts: [g.result.counts[0], g.result.counts[1]],
        }
      : null,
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

  createRoom(profile: Partial<CreateRoomPayload>): { room: Room; player: ServerPlayer } | { error: string } {
    if (this.rooms.size >= ROOM_CAP) return { error: 'Server is packed right now. Try again in a minute.' };
    const code = this.generateCode();
    const solo = profile?.solo === true;
    const room: Room = {
      code,
      hostSlot: 1,
      players: [null, null],
      solo,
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
    if (room.solo) return { error: 'That room is a solo run — start your own from the home screen.' };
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

  /** Solo rooms only need the one player; duo rooms need both seats bound. */
  canRunRoom(room: Room): boolean {
    if (room.solo) {
      const p = room.players[0];
      return !!(p && p.connected && p.socketId);
    }
    return this.bothConnected(room);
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
    if (room.solo) {
      const p = room.players[0];
      if (!p || !p.connected || !p.socketId) return;
      if (room.phase === 'lobby' && room.gameId && p.ready) this.startGame(room);
      else if (room.phase === 'gameover' && room.rematchVotes[0]) this.startGame(room);
      return;
    }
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
      case 'mind':
        room.game = createMindGame();
        break;
      case 'echo':
        room.game = createEchoGame();
        break;
      case 'grid':
        room.game = createGridGame();
        break;
      case 'rps':
        room.game = createRpsGame();
        break;
      case 'tank':
        room.game = createTankGame(room.solo);
        break;
      case 'sling':
        room.game = createSlingGame(room.solo);
        break;
      case 'bubble':
        room.game = createBubbleGame(room.solo);
        break;
      case 'merge':
        room.game = createMergeGame(room.solo);
        break;
      case 'memory':
        room.game = createMemoryGame(room.solo);
        break;
      case 'drop4':
        room.game = createDrop4Game();
        break;
    }
    room.dirty = true;
  }

  setGame(room: Room, slot: Slot, gameId: unknown): void {
    if (room.phase !== 'lobby' || slot !== room.hostSlot) return;
    if (typeof gameId !== 'string' || !GAMES.some((g) => g.id === gameId)) return;
    if (room.solo && !SOLO_GAMES.some((g) => g.id === gameId)) return;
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
    if (room.solo) room.series = [0, 0];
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
      case 'mind:answer':
        if (g.gameId === 'mind') submitMindAnswer(room, g, slot, action.option);
        break;
      case 'echo:tap':
        if (g.gameId === 'echo') echoTap(room, g, slot, action.pad);
        break;
      case 'grid:claim':
        if (g.gameId === 'grid') gridClaim(room, g, slot, action.index);
        break;
      case 'rps:pick':
        if (g.gameId === 'rps') rpsPick(room, g, slot, action.choice);
        break;
      case 'tank:fire':
        if (g.gameId === 'tank') tankFire(room, g, slot, action.angle, action.power);
        break;
      case 'sling:fire':
        if (g.gameId === 'sling') slingFire(room, g, slot, action.angle, action.power);
        break;
      case 'bubble:pop':
        if (g.gameId === 'bubble') bubblePop(room, g, slot, action.index);
        break;
      case 'merge:move':
        if (g.gameId === 'merge') mergeAction(room, g, slot, action.dir);
        break;
      case 'merge:stop':
        if (g.gameId === 'merge') mergeStop(room, g, slot);
        break;
      case 'memory:flip':
        if (g.gameId === 'memory') memoryFlip(room, g, slot, action.index);
        break;
      case 'drop4:drop':
        if (g.gameId === 'drop4') drop4Action(room, g, slot, action.col);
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
    // Solo games against the CPU present a synthetic rival so the shared game UI can show it.
    if (room.solo && room.phase !== 'lobby' && isCpuSoloGame(room.gameId)) {
      players.push({
        slot: 2,
        name: 'CPU',
        icon: '🤖',
        connected: true,
        ready: false,
        isHost: false,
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
        case 'mind':
          game = buildMindPublic(g, slot);
          break;
        case 'echo':
          game = buildEchoPublic(g);
          break;
        case 'grid':
          game = buildGridPublic(g);
          break;
        case 'rps':
          game = buildRpsPublic(g, slot);
          break;
        case 'tank':
          game = buildTankPublic(g);
          break;
        case 'sling':
          game = buildSlingPublic(g, slot);
          break;
        case 'bubble':
          game = buildBubblePublic(g, slot);
          break;
        case 'merge':
          game = buildMergePublic(g, slot);
          break;
        case 'memory':
          game = buildMemoryPublic(g, slot);
          break;
        case 'drop4':
          game = buildDrop4Public(g);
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
      solo: room.solo,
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
      case 'mind':
        tickMind(room, g, dt);
        break;
      case 'echo':
        tickEcho(room, g, dt);
        break;
      case 'grid':
        tickGrid(room, g, dt);
        break;
      case 'rps':
        tickRps(room, g, dt);
        break;
      case 'tank':
        tickTank(room, g, dt);
        break;
      case 'sling':
        tickSling(room, g, dt);
        break;
      case 'bubble':
        tickBubble(room, g, dt);
        break;
      case 'merge':
        tickMerge(room, g, dt);
        break;
      case 'memory':
        tickMemory(room, g, dt);
        break;
      case 'drop4':
        tickDrop4(room, g, dt);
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
        if (!this.canRunRoom(room)) continue;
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
