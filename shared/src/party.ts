import {
  DROP4_COLS,
  DROP4_ROWS,
  DROP4_WIN,
  MERGE_SIZE,
  type MergeDir,
  type Slot,
} from './types.ts';

/* ------------------------------------------------------------------ */
/* Merge Up (2048)                                                     */
/* ------------------------------------------------------------------ */

export interface MergeMoveResult {
  grid: number[];
  moved: boolean;
  gained: number;
}

/** Slide + merge a single line toward index 0. Returns the new line and score gained. */
export function mergeSlideLine(line: number[]): { line: number[]; gained: number } {
  const nums = line.filter((v) => v > 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < nums.length; i++) {
    if (i + 1 < nums.length && nums[i] === nums[i + 1]) {
      const merged = nums[i] * 2;
      out.push(merged);
      gained += merged;
      i += 1;
    } else {
      out.push(nums[i]);
    }
  }
  while (out.length < line.length) out.push(0);
  return { line: out, gained };
}

export function mergeMove(grid: number[], dir: MergeDir, size = MERGE_SIZE): MergeMoveResult {
  const next = new Array<number>(size * size).fill(0);
  let gained = 0;
  const read = (r: number, c: number): number => grid[r * size + c] ?? 0;

  if (dir === 'left' || dir === 'right') {
    for (let r = 0; r < size; r++) {
      const row: number[] = [];
      for (let c = 0; c < size; c++) row.push(read(r, dir === 'left' ? c : size - 1 - c));
      const res = mergeSlideLine(row);
      gained += res.gained;
      for (let c = 0; c < size; c++) {
        const targetC = dir === 'left' ? c : size - 1 - c;
        next[r * size + targetC] = res.line[c];
      }
    }
  } else {
    for (let c = 0; c < size; c++) {
      const col: number[] = [];
      for (let r = 0; r < size; r++) col.push(read(dir === 'up' ? r : size - 1 - r, c));
      const res = mergeSlideLine(col);
      gained += res.gained;
      for (let r = 0; r < size; r++) {
        const targetR = dir === 'up' ? r : size - 1 - r;
        next[targetR * size + c] = res.line[r];
      }
    }
  }

  let moved = false;
  for (let i = 0; i < next.length; i++) {
    if (next[i] !== (grid[i] ?? 0)) {
      moved = true;
      break;
    }
  }
  return { grid: next, moved, gained };
}

export function mergeCanMove(grid: number[], size = MERGE_SIZE): boolean {
  for (let i = 0; i < grid.length; i++) {
    const v = grid[i];
    if (v === 0) return true;
    const r = Math.floor(i / size);
    const c = i % size;
    if (c + 1 < size && grid[i + 1] === v) return true;
    if (r + 1 < size && grid[i + size] === v) return true;
  }
  return false;
}

export function mergeBestTile(grid: number[]): number {
  let best = 0;
  for (const v of grid) if (v > best) best = v;
  return best;
}

export function mergeEmptyCells(grid: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < grid.length; i++) if (grid[i] === 0) out.push(i);
  return out;
}

/* ------------------------------------------------------------------ */
/* Memory Match                                                        */
/* ------------------------------------------------------------------ */

/** Returns a shuffled square board of icon ids: each 0..pairs-1 appears twice. */
export function createMemoryDeck(pairs: number, randInt: (max: number) => number): number[] {
  const deck: number[] = [];
  for (let i = 0; i < pairs; i++) deck.push(i, i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const tmp = deck[i];
    deck[i] = deck[j];
    deck[j] = tmp;
  }
  return deck;
}

/* ------------------------------------------------------------------ */
/* Drop Four (Connect 4)                                               */
/* ------------------------------------------------------------------ */

export interface Drop4DropResult {
  row: number;
  cells: number[];
}

/** Drop into a column; returns the landing row (0 = top) and the new cells, or null if full. */
export function drop4Drop(source: number[], col: number, cols = DROP4_COLS, rows = DROP4_ROWS): Drop4DropResult | null {
  if (!Number.isInteger(col) || col < 0 || col >= cols) return null;
  for (let r = rows - 1; r >= 0; r--) {
    const i = r * cols + col;
    if ((source[i] ?? 0) === 0) {
      const cells = [...source];
      cells[i] = -1; // caller stamps the slot
      return { row: r, cells };
    }
  }
  return null;
}

export function drop4ColumnFull(cells: number[], col: number, cols = DROP4_COLS, rows = DROP4_ROWS): boolean {
  for (let r = 0; r < rows; r++) {
    if ((cells[r * cols + col] ?? 0) === 0) return false;
  }
  return true;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

/** Returns the winning line (>=4 cells) through (row, col), or null. */
export function drop4FindLine(
  cells: number[],
  row: number,
  col: number,
  slot: Slot,
  cols = DROP4_COLS,
  rows = DROP4_ROWS,
): number[] | null {
  const owner = cells[row * cols + col];
  if (owner !== slot) return null;
  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = [row * cols + col];
    for (const sign of [-1, 1]) {
      let r = row + dr * sign;
      let c = col + dc * sign;
      while (r >= 0 && r < rows && c >= 0 && c < cols && cells[r * cols + c] === slot) {
        line.push(r * cols + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= DROP4_WIN) {
      line.sort((a, b) => a - b);
      return line;
    }
  }
  return null;
}

export function drop4Counts(cells: number[]): [number, number] {
  let a = 0;
  let b = 0;
  for (const v of cells) {
    if (v === 1) a += 1;
    else if (v === 2) b += 1;
  }
  return [a, b];
}

export function drop4IsFull(cells: number[]): boolean {
  for (const v of cells) if (v === 0) return false;
  return true;
}
