export type GameId = 'quiz' | 'doodle' | 'tap' | 'quickdraw' | 'mind' | 'echo' | 'grid' | 'rps';
export type Slot = 1 | 2;

export const SLOTS: Slot[] = [1, 2];

export const ICON_CHOICES = ['👾', '⚡', '🔥', '👑', '🐸', '🚀', '🍕', '🌵', '🦄', '🐙'];

export const NAME_MAX_LENGTH = 14;
export const ROOM_CODE_LENGTH = 4;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECONNECT_GRACE_MS = 30_000;
export const COUNTDOWN_MS = 3_000;

export const QUIZ_TOTAL_ROUNDS = 8;
export const QUIZ_QUESTION_MS = 10_000;
export const QUIZ_REVEAL_MS = 3_200;

export const DOODLE_TOTAL_ROUNDS = 6;
export const DOODLE_CHOOSE_MS = 8_000;
export const DOODLE_DRAW_MS = 30_000;
export const DOODLE_REVEAL_MS = 2_800;
export const DOODLE_HINT_1_MS = 11_000;
export const DOODLE_HINT_2_MS = 20_000;

export const TAP_READY_MS = 2_000;
export const TAP_ROUND_MS = 8_000;
export const TAP_RESULT_MS = 2_600;
export const TAP_ROUNDS_TO_WIN = 2;

export const QD_TARGET_POINTS = 5;
export const QD_RESULT_MS = 2_500;
export const QD_TIMEOUT_MS = 3_000;

export const MIND_TOTAL_ROUNDS = 8;
export const MIND_ROUND_MS = 10_000;
export const MIND_REVEAL_MS = 3_200;
export const MIND_READ_POINTS = 120;
export const MIND_FOOL_POINTS = 80;

export const ECHO_TARGET_WINS = 3;
export const ECHO_START_LEVEL = 3;
export const ECHO_MAX_LEVEL = 8;
export const ECHO_PADS = 4;
export const ECHO_ON_MS = 540;
export const ECHO_GAP_MS = 180;
export const ECHO_RESULT_MS = 2_600;

export const GRID_SIZE = 4;
export const GRID_WIN_LENGTH = 3;
export const GRID_TARGET_WINS = 2;
export const GRID_TURN_MS = 9_000;
export const GRID_ROUND_MS = 40_000;
export const GRID_RESULT_MS = 2_600;

export const RPS_TARGET_WINS = 3;
export const RPS_ROUND_MS = 6_000;
export const RPS_REVEAL_MS = 2_600;
export const RPS_CHOICES = ['rock', 'paper', 'scissors'] as const;
export type RpsChoice = (typeof RPS_CHOICES)[number];

export interface GameMeta {
  id: GameId;
  title: string;
  tag: string;
  blurb: string;
  icon: string;
  accent: string;
  tint: string;
}

export const GAMES: GameMeta[] = [
  {
    id: 'quiz',
    title: 'Quiz Clash',
    tag: 'TRIVIA · 8 Qs',
    blurb: 'Same questions. Fastest fingers win. Streaks pay extra.',
    icon: '🧠',
    accent: 'var(--coral)',
    tint: '#FFDDD7',
  },
  {
    id: 'doodle',
    title: 'Doodle Dash',
    tag: 'DRAW · 6 ROUNDS',
    blurb: 'Draw it, guess it, swap phones, do it again.',
    icon: '✏️',
    accent: 'var(--tangerine)',
    tint: '#FFEFC2',
  },
  {
    id: 'tap',
    title: 'Tap Battle',
    tag: 'TAPS · BEST OF 3',
    blurb: 'Mash the orb. Pull the bar. Feel the buzz.',
    icon: '⚡',
    accent: 'var(--bubblegum)',
    tint: '#FFD8EF',
  },
  {
    id: 'quickdraw',
    title: 'Quick Draw',
    tag: 'REFLEX · FIRST TO 5',
    blurb: 'Wait for green. Tap first. Do not flinch.',
    icon: '💥',
    accent: 'var(--violet)',
    tint: '#E5DCFF',
  },
  {
    id: 'mind',
    title: 'Mind Match',
    tag: 'BLUFF · 8 ROUNDS',
    blurb: 'Read your rival. Pick, guess, and see who is predictable.',
    icon: '🔮',
    accent: 'var(--violet)',
    tint: '#E8DEFF',
  },
  {
    id: 'echo',
    title: 'Color Echo',
    tag: 'MEMORY · FIRST TO 3',
    blurb: 'Watch the pattern. Repeat it faster than your rival.',
    icon: '🌈',
    accent: 'var(--cyan)',
    tint: '#D6F5FF',
  },
  {
    id: 'grid',
    title: 'Grid Grab',
    tag: 'TACTICS · CONNECT 3',
    blurb: 'Take turns. Claim tiles. Line up three before they do.',
    icon: '🧩',
    accent: 'var(--acid)',
    tint: '#EDFFC2',
  },
  {
    id: 'rps',
    title: 'Showdown',
    tag: 'RPS · FIRST TO 3',
    blurb: 'Rock, paper, scissors at dawn. Best of five, no pressure.',
    icon: '✊',
    accent: 'var(--butter)',
    tint: '#FFF1BF',
  },
];

export const GAME_BY_ID: Record<GameId, GameMeta> = GAMES.reduce(
  (acc, g) => ({ ...acc, [g.id]: g }),
  {} as Record<GameId, GameMeta>,
);

/* ------------------------------------------------------------------ */
/* Room shapes                                                         */
/* ------------------------------------------------------------------ */

export type RoomPhase = 'lobby' | 'countdown' | 'playing' | 'gameover';

export interface PublicPlayer {
  slot: Slot;
  name: string;
  icon: string;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
}

export interface QuizRevealResult {
  choice: number | null;
  correct: boolean;
  earned: number;
  streak: number;
}

export interface QuizReveal {
  answer: number;
  results: [QuizRevealResult, QuizRevealResult];
}

export interface PublicQuizQuestion {
  category: string;
  q: string;
  options: string[];
}

export interface PublicQuizState {
  gameId: 'quiz';
  round: number;
  totalRounds: number;
  phase: 'question' | 'reveal';
  remainingMs: number;
  question: PublicQuizQuestion;
  answered: [boolean, boolean];
  yourChoice: number | null;
  reveal: QuizReveal | null;
  scores: [number, number];
  streaks: [number, number];
}

export type DoodleDifficulty = 1 | 2 | 3;

export interface DoodleOption {
  word: string;
  category: string;
  difficulty: DoodleDifficulty;
  points: number;
}

export interface GuessBubble {
  slot: Slot;
  text: string;
  correct: boolean;
}

export interface DoodleRoundResult {
  word: string;
  solved: boolean;
  guesserSlot: Slot;
  drawerSlot: Slot;
  guesserPoints: number;
  drawerPoints: number;
}

export interface PublicDoodleState {
  gameId: 'doodle';
  round: number;
  totalRounds: number;
  phase: 'choose' | 'draw' | 'reveal';
  remainingMs: number;
  roundDurationMs: number;
  drawerSlot: Slot;
  scores: [number, number];
  /** Drawer only, during the choose phase. */
  options?: DoodleOption[];
  /** Drawer only, during the draw phase. */
  word?: string;
  category?: string;
  /** Guesser only, during the draw phase. */
  wordLength?: number;
  hintPattern?: string;
  hintLevel?: number;
  guesses: GuessBubble[];
  result: DoodleRoundResult | null;
}

export interface DrawChunk {
  id: string;
  color: string;
  size: number;
  /** Flat normalized points: [x0, y0, x1, y1, ...] in 0..1. */
  points: number[];
}

export interface DrawStroke {
  id: string;
  color: string;
  size: number;
  points: number[];
}

export interface PublicTapResult {
  winnerSlot: Slot | null;
  tie: boolean;
  taps: [number, number];
}

export interface PublicTapState {
  gameId: 'tap';
  roundIndex: number;
  phase: 'ready' | 'tap' | 'result';
  remainingMs: number;
  roundsWon: [number, number];
  taps: [number, number];
  totalTaps: [number, number];
  result: PublicTapResult | null;
}

export type QuickDrawPhase = 'wait' | 'go' | 'result';
export type QuickDrawReason = 'reaction' | 'falseStart' | 'timeout';

export interface PublicQuickDrawResult {
  winnerSlot: Slot | null;
  reason: QuickDrawReason;
  reactionMs: number | null;
}

export interface PublicQuickDrawState {
  gameId: 'quickdraw';
  phase: QuickDrawPhase;
  /** Only meaningful in the result phase. Never leaks the hidden wait timer. */
  remainingMs: number;
  points: [number, number];
  targetPoints: number;
  result: PublicQuickDrawResult | null;
  roundNumber: number;
}

/* ------------------------------ Mind Match ------------------------------ */

export interface MindPromptOption {
  tag: string;
  prompt: string;
  options: string[];
}

export interface PublicMindReveal {
  pickerSlot: Slot;
  readerSlot: Slot;
  pickerChoice: number | null;
  readerGuess: number | null;
  correct: boolean;
  winnerSlot: Slot | null;
  earned: number;
}

export interface PublicMindState {
  gameId: 'mind';
  round: number;
  totalRounds: number;
  phase: 'question' | 'reveal';
  remainingMs: number;
  pickerSlot: Slot;
  readerSlot: Slot;
  prompt: MindPromptOption;
  answered: [boolean, boolean];
  yourChoice: number | null;
  reveal: PublicMindReveal | null;
  scores: [number, number];
}

/* ------------------------------ Color Echo ------------------------------ */

export type EchoReason = 'cleared' | 'timeout' | 'tie';

export interface PublicEchoResult {
  winnerSlot: Slot | null;
  tie: boolean;
  reason: EchoReason;
  level: number;
}

export interface PublicEchoState {
  gameId: 'echo';
  phase: 'show' | 'input' | 'result';
  level: number;
  remainingMs: number;
  litPad: number | null;
  showProgress: number;
  entered: [number, number];
  failed: [boolean, boolean];
  roundsWon: [number, number];
  result: PublicEchoResult | null;
}

/* ------------------------------- Grid Grab ------------------------------- */

export type GridReason = 'line' | 'full' | 'timeout';

export interface PublicGridResult {
  winnerSlot: Slot | null;
  tie: boolean;
  reason: GridReason;
  line: number[] | null;
  counts: [number, number];
}

export interface PublicGridState {
  gameId: 'grid';
  phase: 'play' | 'result';
  /** Result-phase countdown; 0 while playing. */
  remainingMs: number;
  turnRemainingMs: number;
  roundRemainingMs: number;
  turnSlot: Slot;
  cells: number[];
  counts: [number, number];
  roundsWon: [number, number];
  roundIndex: number;
  result: PublicGridResult | null;
}

/* -------------------------------- Showdown ------------------------------- */

export interface PublicRpsResult {
  winnerSlot: Slot | null;
  tie: boolean;
  choices: [RpsChoice | null, RpsChoice | null];
}

export interface PublicRpsState {
  gameId: 'rps';
  phase: 'choose' | 'reveal';
  remainingMs: number;
  roundNumber: number;
  roundsWon: [number, number];
  answered: [boolean, boolean];
  yourChoice: RpsChoice | null;
  result: PublicRpsResult | null;
}

export type PublicGameState =
  | PublicQuizState
  | PublicDoodleState
  | PublicTapState
  | PublicQuickDrawState
  | PublicMindState
  | PublicEchoState
  | PublicGridState
  | PublicRpsState;

export interface PublicGameOver {
  gameId: GameId;
  winnerSlot: Slot | null;
  scores: [number, number];
  summary: [string, string];
  series: [number, number];
  rematchVotes: [boolean, boolean];
}

export interface PublicRoom {
  code: string;
  phase: RoomPhase;
  hostSlot: Slot;
  gameId: GameId | null;
  youSlot: Slot;
  players: PublicPlayer[];
  series: [number, number];
  countdownMs: number;
  game: PublicGameState | null;
  gameover: PublicGameOver | null;
  serverNow: number;
}

/* ------------------------------------------------------------------ */
/* Socket payloads                                                     */
/* ------------------------------------------------------------------ */

export type AuthAck =
  | { ok: true; code: string; slot: Slot; secret: string }
  | { ok: false; error: string };

export type GameAction =
  | { type: 'quiz:answer'; option: number }
  | { type: 'doodle:pick'; index: number }
  | { type: 'doodle:guess'; text: string }
  | { type: 'tap:press' }
  | { type: 'quickdraw:tap' }
  | { type: 'mind:answer'; option: number }
  | { type: 'echo:tap'; pad: number }
  | { type: 'grid:claim'; index: number }
  | { type: 'rps:pick'; choice: RpsChoice };

export interface ProfilePayload {
  name: string;
  icon: string;
}

export interface DoodleSyncPayload {
  round: number;
  phase: 'choose' | 'draw' | 'reveal';
  strokes: DrawStroke[];
}

export interface ClientToServerEvents {
  'room:create': (payload: ProfilePayload, ack: (res: AuthAck) => void) => void;
  'room:join': (payload: ProfilePayload & { code: string }, ack: (res: AuthAck) => void) => void;
  'room:rejoin': (
    payload: { code: string; slot: Slot; secret: string },
    ack: (res: AuthAck) => void,
  ) => void;
  'room:setGame': (payload: { gameId: GameId }) => void;
  'room:ready': (payload: { ready: boolean }) => void;
  'room:rematch': () => void;
  'room:changeGame': () => void;
  'room:leave': () => void;
  'game:action': (payload: GameAction) => void;
  'doodle:draw': (payload: DrawChunk) => void;
  'doodle:end': (payload: { id: string }) => void;
  'doodle:undo': () => void;
  'doodle:clear': () => void;
  'doodle:requestSync': () => void;
}

export interface ServerToClientEvents {
  'room:state': (state: PublicRoom) => void;
  'doodle:draw': (chunk: DrawChunk) => void;
  'doodle:end': (payload: { id: string }) => void;
  'doodle:undo': (payload: { id: string }) => void;
  'doodle:clear': () => void;
  'doodle:sync': (payload: DoodleSyncPayload) => void;
  /** Only used by the serverless online mode when the host ends the room. */
  'room:closed': () => void;
}
