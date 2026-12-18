import { useEffect, useReducer } from 'react';

type PrefKey = 'sound' | 'haptics';

const STORAGE_KEYS: Record<PrefKey, string> = {
  sound: '2up.sound',
  haptics: '2up.haptics',
};

function readPref(key: PrefKey): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS[key]);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

const values: Record<PrefKey, boolean> = {
  sound: readPref('sound'),
  haptics: readPref('haptics'),
};

const listeners = new Set<() => void>();

export const prefs = {
  get sound(): boolean {
    return values.sound;
  },
  get haptics(): boolean {
    return values.haptics;
  },
  setSound(value: boolean): void {
    values.sound = value;
    try {
      localStorage.setItem(STORAGE_KEYS.sound, value ? '1' : '0');
    } catch {
      /* ignore */
    }
    listeners.forEach((fn) => fn());
  },
  setHaptics(value: boolean): void {
    values.haptics = value;
    try {
      localStorage.setItem(STORAGE_KEYS.haptics, value ? '1' : '0');
    } catch {
      /* ignore */
    }
    listeners.forEach((fn) => fn());
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

export function usePrefs(): { sound: boolean; haptics: boolean } {
  const [, force] = useReducer((x: number) => x + 1, 0);
  useEffect(() => prefs.subscribe(force), []);
  return { sound: prefs.sound, haptics: prefs.haptics };
}
