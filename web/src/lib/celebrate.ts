import confetti from 'canvas-confetti';

export const CONFETTI_COLORS = ['#FF4D3D', '#18C9FF', '#C8FF3D', '#FFE14D', '#FF3EA5', '#7C4DFF', '#FFF4E6'];

export function burstConfetti(opts: { big?: boolean } = {}): void {
  if (typeof window === 'undefined') return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const base = {
    colors: CONFETTI_COLORS,
    disableForReducedMotion: true,
    zIndex: 70,
  };
  confetti({
    ...base,
    particleCount: opts.big ? 110 : 42,
    spread: opts.big ? 82 : 62,
    startVelocity: 36,
    scalar: 0.95,
    origin: { x: 0.5, y: 0.62 },
  });
  if (opts.big) {
    window.setTimeout(() => {
      confetti({ ...base, particleCount: 65, angle: 60, spread: 62, origin: { x: 0, y: 0.78 } });
      confetti({ ...base, particleCount: 65, angle: 120, spread: 62, origin: { x: 1, y: 0.78 } });
    }, 180);
    window.setTimeout(() => {
      confetti({ ...base, particleCount: 80, spread: 100, startVelocity: 32, scalar: 1.05, origin: { x: 0.5, y: 0.45 } });
    }, 620);
  }
}

/** Makes the Three.js backdrop shapes burst outward. */
export function triggerVibeBurst(): void {
  try {
    window.dispatchEvent(new Event('2up:burst'));
  } catch {
    /* ignore */
  }
}
