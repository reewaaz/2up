import { useEffect, useRef, useState } from 'react';

/**
 * Smoothly counts down from the latest server-reported remaining time.
 * Clients interpolate between server updates; the server stays authoritative.
 */
export function useRemaining(remainingMs: number, resetKey?: string | number): number {
  const [value, setValue] = useState(remainingMs);
  const baseRef = useRef({ remainingMs, at: performance.now() });

  useEffect(() => {
    baseRef.current = { remainingMs, at: performance.now() };
    setValue(remainingMs);
  }, [remainingMs, resetKey]);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const base = baseRef.current;
      setValue(Math.max(0, base.remainingMs - (performance.now() - base.at)));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  return value;
}
