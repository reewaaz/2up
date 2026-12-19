import {
  BUBBLE_COLORS,
  BUBBLE_COLS,
  BUBBLE_ROWS,
  SLING_ANCHOR_X,
  SLING_ANCHOR_Y,
  SLING_BLAST_RADIUS,
  SLING_GRAVITY,
  SLING_GROUND_Y,
  SLING_H,
  SLING_MAX_SPEED,
  SLING_MIN_SPEED,
  SLING_W,
  TANK_DIRECT_DAMAGE,
  TANK_GRAVITY,
  TANK_GROUND_MAX,
  TANK_GROUND_MIN,
  TANK_H,
  TANK_MAX_HP,
  TANK_MAX_SPEED,
  TANK_MIN_SPEED,
  TANK_SPLASH_DAMAGE,
  TANK_SPLASH_RADIUS,
  TANK_TANKS_X,
  TANK_TERRAIN_SAMPLES,
  TANK_W,
  type SlingObject,
  type Slot,
} from './types.ts';

/* ------------------------------------------------------------------ */
/* Deterministic randomness (shared by server + browser)               */
/* ------------------------------------------------------------------ */

export function seededRng(seed: number): () => number {
  let s = (Math.floor(seed) >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;

/* ------------------------------------------------------------------ */
/* Tank Tussle — terrain + projectile physics                          */
/* ------------------------------------------------------------------ */

export function terrainHeightAt(terrain: number[], x: number): number {
  const n = terrain.length;
  if (n === 0) return TANK_GROUND_MAX;
  const t = Math.min(1, Math.max(0, x / TANK_W)) * (n - 1);
  const i = Math.floor(t);
  const f = t - i;
  const a = terrain[i] ?? terrain[n - 1];
  const b = terrain[Math.min(n - 1, i + 1)] ?? a;
  return a + (b - a) * f;
}

export function createTankTerrain(seed: number): number[] {
  const rnd = seededRng(seed);
  const p1 = rnd() * Math.PI * 2;
  const p2 = rnd() * Math.PI * 2;
  const p3 = rnd() * Math.PI * 2;
  const heights: number[] = [];
  for (let i = 0; i < TANK_TERRAIN_SAMPLES; i++) {
    const u = i / (TANK_TERRAIN_SAMPLES - 1);
    const y =
      688 +
      44 * Math.sin(u * 6.3 + p1) +
      22 * Math.sin(u * 12.7 + p2) +
      10 * Math.sin(u * 24 + p3) +
      (rnd() - 0.5) * 8;
    heights.push(r1(Math.min(TANK_GROUND_MAX, Math.max(TANK_GROUND_MIN, y))));
  }
  // Flatten a small pad under each tank at a shared height so both start level and fair.
  const pads = TANK_TANKS_X.map((tx) => {
    const c = Math.round((tx / TANK_W) * (TANK_TERRAIN_SAMPLES - 1));
    const lo = Math.max(0, c - 4);
    const hi = Math.min(TANK_TERRAIN_SAMPLES - 1, c + 4);
    let sum = 0;
    for (let i = lo; i <= hi; i++) sum += heights[i];
    return { lo, hi, avg: sum / (hi - lo + 1) };
  });
  const padY = r1((pads[0].avg + pads[1].avg) / 2);
  for (const pad of pads) {
    for (let i = pad.lo; i <= pad.hi; i++) heights[i] = padY;
  }
  return heights;
}

export interface TankShotInput {
  slot: Slot;
  /** Elevation above horizontal in degrees, 0–85. */
  angle: number;
  /** 0–1. */
  power: number;
  terrain: number[];
  tanksX: [number, number];
  wind: number;
}

export interface TankShotOutcome {
  /** Flat [x0, y0, x1, y1, …] sampled every 1/120 s. */
  path: number[];
  flightMs: number;
  impactX: number;
  impactY: number;
  damage: [number, number];
  hitSlot: Slot | null;
  direct: boolean;
}

const TANK_STEP = 1 / 120;

export function simulateTankShot(input: TankShotInput): TankShotOutcome {
  const { slot, terrain, tanksX, wind } = input;
  const angle = (Math.min(85, Math.max(0, Number(input.angle) || 0)) * Math.PI) / 180;
  const power = Math.min(1, Math.max(0, Number(input.power) || 0));
  const dir = slot === 1 ? 1 : -1;
  const idx = slot - 1;
  const baseY = terrainHeightAt(terrain, tanksX[idx]);

  let x = tanksX[idx] + dir * 28;
  let y = baseY - 46;
  const speed = TANK_MIN_SPEED + (TANK_MAX_SPEED - TANK_MIN_SPEED) * power;
  let vx = dir * Math.cos(angle) * speed;
  let vy = -Math.sin(angle) * speed;
  const ax = wind * 18;
  const ay = TANK_GRAVITY;

  const path: number[] = [r2(x), r2(y)];
  const rects = ([0, 1] as const).map((k) => {
    const ty = terrainHeightAt(terrain, tanksX[k]);
    return { x1: tanksX[k] - 38, x2: tanksX[k] + 38, y1: ty - 52, y2: ty };
  });

  let impactX = x;
  let impactY = y;
  let hitIdx: number | null = null;
  let stopped = false;
  let t = 0;

  for (let step = 0; step < 720 && !stopped; step++) {
    vx += ax * TANK_STEP;
    vy += ay * TANK_STEP;
    x += vx * TANK_STEP;
    y += vy * TANK_STEP;
    t += TANK_STEP;
    path.push(r2(x), r2(y));

    if (x <= 2 || x >= TANK_W - 2 || y >= TANK_H + 30) {
      impactX = Math.min(TANK_W, Math.max(0, x));
      impactY = Math.min(TANK_H, Math.max(0, y));
      stopped = true;
      break;
    }
    if (t > 0.08) {
      for (let k = 0; k < 2; k++) {
        const r = rects[k];
        if (x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2) {
          hitIdx = k;
          impactX = x;
          impactY = y;
          stopped = true;
          break;
        }
      }
      if (stopped) break;
    }
    if (y >= terrainHeightAt(terrain, x)) {
      impactX = x;
      impactY = terrainHeightAt(terrain, x);
      stopped = true;
      break;
    }
  }
  if (!stopped) {
    impactX = Math.min(TANK_W, Math.max(0, x));
    impactY = Math.min(TANK_H, Math.max(0, y));
  }

  const damage: [number, number] = [0, 0];
  for (let k = 0; k < 2; k++) {
    const tx = tanksX[k];
    const ty = terrainHeightAt(terrain, tx);
    const dist = Math.hypot(impactX - tx, impactY - (ty - 22));
    let dmg = 0;
    if (hitIdx === k) dmg = TANK_DIRECT_DAMAGE;
    if (dist < TANK_SPLASH_RADIUS) {
      dmg = Math.max(dmg, Math.round(TANK_SPLASH_DAMAGE * (1 - dist / TANK_SPLASH_RADIUS)));
    }
    damage[k] = dmg;
  }

  let hitSlot: Slot | null = null;
  let maxD = 0;
  for (let k = 0; k < 2; k++) {
    if (damage[k] > maxD) {
      maxD = damage[k];
      hitSlot = (k + 1) as Slot;
    }
  }

  return {
    path,
    flightMs: Math.max(180, Math.round(t * 1000)),
    impactX: r2(impactX),
    impactY: r2(impactY),
    damage,
    hitSlot,
    direct: hitIdx !== null,
  };
}

export const TANK_MAX_HP_VALUE = TANK_MAX_HP;

/* ------------------------------------------------------------------ */
/* Fowl Play — slingshot + topple physics                              */
/* ------------------------------------------------------------------ */

export interface SlingShotOutcome {
  /** Flat [x0, y0, x1, y1, …] sampled every 1/120 s. */
  path: number[];
  flightMs: number;
  impactX: number;
  impactY: number;
  hitId: string | null;
  knockedIds: string[];
}

function pointToObjectDistance(x: number, y: number, o: SlingObject): number {
  if (o.shape === 'circle') {
    return Math.max(0, Math.hypot(x - o.x, y - o.y) - (o.r ?? 0));
  }
  const hw = (o.w ?? 0) / 2;
  const hh = (o.h ?? 0) / 2;
  const dx = Math.max(o.x - hw - x, 0, x - (o.x + hw));
  const dy = Math.max(o.y - hh - y, 0, y - (o.y + hh));
  return Math.hypot(dx, dy);
}

export function slingObjectDistance(impactX: number, impactY: number, o: SlingObject): number {
  return pointToObjectDistance(impactX, impactY, o);
}

export function simulateSlingShot(input: {
  layout: SlingObject[];
  alive: readonly string[];
  angle: number;
  power: number;
}): SlingShotOutcome {
  const aliveSet = new Set(input.alive);
  const objects = input.layout.filter((o) => aliveSet.has(o.id));
  const angle = (Math.min(85, Math.max(0, Number(input.angle) || 0)) * Math.PI) / 180;
  const power = Math.min(1, Math.max(0, Number(input.power) || 0));
  const speed = SLING_MIN_SPEED + (SLING_MAX_SPEED - SLING_MIN_SPEED) * power;

  let x = SLING_ANCHOR_X;
  let y = SLING_ANCHOR_Y;
  let vx = Math.cos(angle) * speed;
  let vy = -Math.sin(angle) * speed;
  const dt = 1 / 120;
  const path: number[] = [r2(x), r2(y)];
  const BIRD_R = 11;

  let hitId: string | null = null;
  let impactX = x;
  let impactY = y;
  let steps = 0;
  let done = false;

  for (let s = 0; s < 480 && !done; s++) {
    vy += SLING_GRAVITY * dt;
    x += vx * dt;
    y += vy * dt;
    steps += 1;
    path.push(r2(x), r2(y));

    if (x > SLING_W + 30 || y > SLING_H + 60 || x < -40) {
      impactX = Math.min(SLING_W, Math.max(0, x));
      impactY = Math.min(SLING_H, Math.max(0, y));
      done = true;
      break;
    }
    for (const o of objects) {
      if (pointToObjectDistance(x, y, o) <= BIRD_R) {
        hitId = o.id;
        impactX = x;
        impactY = y;
        done = true;
        break;
      }
    }
    if (done) break;
    if (y >= SLING_GROUND_Y) {
      impactX = x;
      impactY = SLING_GROUND_Y;
      done = true;
      break;
    }
  }
  if (!done) {
    impactX = Math.min(SLING_W, Math.max(0, x));
    impactY = Math.min(SLING_H, Math.max(0, y));
  }
  const flightMs = Math.max(160, Math.round(steps * dt * 1000));

  // Direct hit + blast radius, then collapse anything that was held up.
  const knocked = new Set<string>();
  if (hitId) knocked.add(hitId);
  for (const o of objects) {
    if (pointToObjectDistance(impactX, impactY, o) <= SLING_BLAST_RADIUS) knocked.add(o.id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const o of input.layout) {
      if (!aliveSet.has(o.id) || !knocked.has(o.id)) continue;
      for (const h of o.held) {
        if (aliveSet.has(h) && !knocked.has(h)) {
          knocked.add(h);
          changed = true;
        }
      }
    }
  }
  const knockedIds = input.layout.filter((o) => aliveSet.has(o.id) && knocked.has(o.id)).map((o) => o.id);

  return {
    path,
    flightMs,
    impactX: r2(impactX),
    impactY: r2(impactY),
    hitId,
    knockedIds,
  };
}

/* ------------------------------------------------------------------ */
/* Bubble Breaker — grid helpers                                       */
/* ------------------------------------------------------------------ */

export function bubbleHasMoves(grid: number[], cols = BUBBLE_COLS, rows = BUBBLE_ROWS): boolean {
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const v = grid[i];
      if (v < 0) continue;
      if (c + 1 < cols && grid[i + 1] === v) return true;
      if (r + 1 < rows && grid[i + cols] === v) return true;
    }
  }
  return false;
}

export function createBubbleGrid(seed: number, cols = BUBBLE_COLS, rows = BUBBLE_ROWS): number[] {
  const n = cols * rows;
  const rnd = seededRng(seed);
  const grid = Array.from({ length: n }, () => Math.floor(rnd() * BUBBLE_COLORS));
  if (!bubbleHasMoves(grid, cols, rows)) {
    const c = Math.floor(rnd() * BUBBLE_COLORS);
    grid[0] = c;
    grid[1] = c;
  }
  return grid;
}

export function bubbleGroupAt(
  grid: number[],
  index: number,
  cols = BUBBLE_COLS,
  rows = BUBBLE_ROWS,
): number[] {
  if (!Number.isInteger(index) || index < 0 || index >= cols * rows) return [];
  const color = grid[index];
  if (color === undefined || color < 0) return [];
  const seen = new Uint8Array(cols * rows);
  const out: number[] = [];
  const stack: number[] = [index];
  seen[index] = 1;
  while (stack.length) {
    const cur = stack.pop() as number;
    out.push(cur);
    const c = cur % cols;
    const r = (cur - c) / cols;
    const push = (ni: number): void => {
      if (ni < 0 || ni >= cols * rows || seen[ni]) return;
      if (grid[ni] !== color) return;
      seen[ni] = 1;
      stack.push(ni);
    };
    if (c > 0) push(cur - 1);
    if (c + 1 < cols) push(cur + 1);
    if (r > 0) push(cur - cols);
    if (r + 1 < rows) push(cur + cols);
  }
  return out;
}

export interface BubblePopResult {
  grid: number[];
  group: number[];
  popped: number;
  points: number;
}

export function bubblePointsForCount(count: number): number {
  return count < 2 ? 0 : count * (count - 1) * 10;
}

export function popBubbleGroup(
  source: number[],
  index: number,
  cols = BUBBLE_COLS,
  rows = BUBBLE_ROWS,
): BubblePopResult | null {
  const group = bubbleGroupAt(source, index, cols, rows);
  if (group.length < 2) return null;
  const grid = [...source];
  for (const i of group) grid[i] = -1;

  // Gravity: bubbles fall down inside their column.
  for (let c = 0; c < cols; c++) {
    const stack: number[] = [];
    for (let r = rows - 1; r >= 0; r--) {
      const v = grid[r * cols + c];
      if (v >= 0) stack.push(v);
    }
    for (let r = rows - 1, k = 0; r >= 0; r--, k++) {
      grid[r * cols + c] = k < stack.length ? stack[k] : -1;
    }
  }

  // Empty columns collapse to the left (classic Bubble Breaker).
  const kept: number[][] = [];
  for (let c = 0; c < cols; c++) {
    let hasAny = false;
    for (let r = 0; r < rows; r++) {
      if (grid[r * cols + c] >= 0) {
        hasAny = true;
        break;
      }
    }
    if (hasAny) {
      const col: number[] = [];
      for (let r = 0; r < rows; r++) col.push(grid[r * cols + c]);
      kept.push(col);
    }
  }
  const next = new Array<number>(cols * rows).fill(-1);
  for (let c = 0; c < kept.length; c++) {
    for (let r = 0; r < rows; r++) next[r * cols + c] = kept[c][r];
  }

  return { grid: next, group, popped: group.length, points: bubblePointsForCount(group.length) };
}
