import { prefs } from './prefs';

export const hapticsSupported =
  typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

let interacted = false;

/** Browsers ignore vibration until the user has tapped the page once. */
export function markUserGesture(): void {
  interacted = true;
}

function vibrate(pattern: number | number[]): void {
  if (!interacted || !prefs.haptics || !hapticsSupported) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}

export const haptics = {
  tap: () => vibrate(8),
  select: () => vibrate(12),
  tick: () => vibrate(12),
  correct: () => vibrate([26, 32, 52]),
  wrong: () => vibrate([100, 45, 100]),
  go: () => vibrate([32, 22, 52]),
  roundWin: () => vibrate([38, 32, 64]),
  win: () => vibrate([48, 38, 48, 38, 110]),
  lose: () => vibrate(80),
  falseStart: () => vibrate([130, 55, 130]),
};
