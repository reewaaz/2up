import { prefs } from './prefs';

type AudioContextCtor = typeof AudioContext;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let lastTapSound = 0;
let unlocked = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const Ctor: AudioContextCtor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Call from a user gesture so mobile browsers let the synth make noise. */
export function unlockAudio(): void {
  unlocked = true;
  getCtx();
}

interface ToneOpts {
  freq: number;
  to?: number;
  start?: number;
  dur?: number;
  type?: OscillatorType;
  gain?: number;
}

function tone({ freq, to, start = 0, dur = 0.12, type = 'triangle', gain = 0.1 }: ToneOpts): void {
  if (!unlocked || !prefs.sound) return;
  const c = getCtx();
  if (!c || !master) return;
  try {
    const t0 = c.currentTime + start;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  } catch {
    /* ignore */
  }
}

export const sfx = {
  select(): void {
    tone({ freq: 620, to: 880, dur: 0.08, gain: 0.07 });
  },
  pad(index: number, strong = false): void {
    const notes = [392, 523.25, 659.25, 783.99];
    const freq = notes[Math.max(0, Math.min(3, index))] ?? 440;
    if (strong) {
      tone({ freq, dur: 0.3, gain: 0.095, type: 'triangle' });
      tone({ freq: freq / 2, dur: 0.28, gain: 0.04, type: 'sine' });
    } else {
      tone({ freq, dur: 0.14, gain: 0.065, type: 'triangle' });
      tone({ freq: freq / 2, dur: 0.1, gain: 0.022, type: 'sine' });
    }
  },
  tap(): void {
    const now = performance.now();
    if (now - lastTapSound < 45) return;
    lastTapSound = now;
    tone({ freq: 540, to: 420, dur: 0.045, gain: 0.055, type: 'triangle' });
  },
  tick(): void {
    tone({ freq: 880, dur: 0.05, gain: 0.035, type: 'triangle' });
  },
  count(): void {
    tone({ freq: 440, dur: 0.14, gain: 0.07, type: 'square' });
    tone({ freq: 440, dur: 0.14, gain: 0.04, type: 'triangle' });
  },
  go(): void {
    tone({ freq: 760, dur: 0.14, gain: 0.085, type: 'square' });
    tone({ freq: 1140, start: 0.08, dur: 0.24, gain: 0.11, type: 'triangle' });
  },
  correct(): void {
    [660, 880, 1320].forEach((freq, i) => {
      tone({ freq, start: i * 0.075, dur: 0.16, gain: 0.1, type: 'triangle' });
    });
  },
  wrong(): void {
    tone({ freq: 210, to: 105, dur: 0.3, gain: 0.075, type: 'sawtooth' });
  },
  roundWin(): void {
    tone({ freq: 620, dur: 0.1, gain: 0.085, type: 'triangle' });
    tone({ freq: 930, start: 0.09, dur: 0.2, gain: 0.1, type: 'triangle' });
  },
  win(): void {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone({ freq, start: i * 0.11, dur: 0.28, gain: 0.11, type: 'triangle' });
    });
    tone({ freq: 1318.5, start: 0.44, dur: 0.45, gain: 0.07, type: 'triangle' });
    tone({ freq: 659.25, start: 0.44, dur: 0.45, gain: 0.06, type: 'sine' });
  },
  lose(): void {
    [392, 329.63, 261.63].forEach((freq, i) => {
      tone({ freq, start: i * 0.14, dur: 0.25, gain: 0.07, type: 'triangle' });
    });
  },
  launch(): void {
    tone({ freq: 240, to: 660, dur: 0.2, gain: 0.07, type: 'sawtooth' });
    tone({ freq: 130, to: 320, dur: 0.18, gain: 0.06, type: 'sine' });
  },
  boom(): void {
    tone({ freq: 150, to: 44, dur: 0.38, gain: 0.17, type: 'sine' });
    tone({ freq: 96, to: 36, dur: 0.26, gain: 0.09, type: 'square' });
    tone({ freq: 720, to: 180, dur: 0.14, gain: 0.05, type: 'sawtooth' });
  },
  pop(): void {
    tone({ freq: 520, to: 980, dur: 0.09, gain: 0.07, type: 'sine' });
    tone({ freq: 280, to: 120, dur: 0.06, gain: 0.045, type: 'triangle' });
  },
  thud(): void {
    tone({ freq: 120, to: 58, dur: 0.16, gain: 0.1, type: 'sine' });
    tone({ freq: 300, to: 150, dur: 0.08, gain: 0.05, type: 'triangle' });
  },
};
