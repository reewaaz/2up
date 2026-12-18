import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePrefs, prefs } from '../lib/prefs';
import { haptics, hapticsSupported } from '../lib/haptics';
import { sfx } from '../lib/sound';

export function SettingsMenu({ light = false }: { light?: boolean }) {
  const [open, setOpen] = useState(false);
  const state = usePrefs();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div className={`settings ${light ? 'settings-light' : ''}`} ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label="Settings"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          sfx.select();
        }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h4M12 12h8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="15" cy="7" r="2.2" fill="currentColor" />
          <circle cx="9" cy="17" r="2.2" fill="currentColor" />
          <circle cx="10" cy="12" r="2.2" fill="currentColor" />
        </svg>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            className="settings-pop"
            initial={{ opacity: 0, y: -8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.16 }}
          >
            <div className="settings-row">
              <span>Sound</span>
              <button
                type="button"
                className={`toggle ${state.sound ? 'on' : ''}`}
                role="switch"
                aria-checked={state.sound}
                aria-label="Toggle sound"
                onClick={() => {
                  prefs.setSound(!state.sound);
                  if (!state.sound) sfx.select();
                }}
              >
                <span />
              </button>
            </div>
            <div className="settings-row">
              <span>Haptics</span>
              <button
                type="button"
                className={`toggle ${state.haptics ? 'on' : ''}`}
                role="switch"
                aria-checked={state.haptics}
                aria-label="Toggle haptics"
                onClick={() => {
                  prefs.setHaptics(!state.haptics);
                  if (!state.haptics) haptics.select();
                }}
              >
                <span />
              </button>
            </div>
            {!hapticsSupported && (
              <p className="settings-note">
                Vibration works on Android browsers. iOS Safari blocks it — we make up for it with sound and big visuals.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
