const BEST_KEY = 'twoup.soloBest.v1';

export function loadSoloBest(gameId: string): number {
  try {
    const raw = localStorage.getItem(`${BEST_KEY}.${gameId}`);
    const n = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

/** Stores the score if it beats the local best. Returns the best after saving. */
export function saveSoloBest(gameId: string, score: number): { best: number; isNew: boolean } {
  const prev = loadSoloBest(gameId);
  if (score > prev) {
    try {
      localStorage.setItem(`${BEST_KEY}.${gameId}`, String(score));
    } catch {
      /* private mode — best just won't persist */
    }
    return { best: score, isNew: score > 0 };
  }
  return { best: prev, isNew: false };
}
