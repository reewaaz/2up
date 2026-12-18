import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { PublicRoom } from '@shared/index';
import { Logo } from './Logo';
import { haptics } from '../lib/haptics';
import { sfx } from '../lib/sound';

export function Toast({ message }: { message: string | null }) {
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          className="toast"
          role="status"
          initial={{ opacity: 0, y: -18, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 400, damping: 26 }}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function BootScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="screen center-screen">
      <div className="center-box">
        <Logo />
        <div className="wait-dots">
          <i />
          <i />
          <i />
        </div>
        <p className="center-text">Connecting to the party…</p>
        <button type="button" className="btn btn-sm btn-cream" onClick={onRetry}>
          RETRY
        </button>
      </div>
    </div>
  );
}

export function RejoinSplash() {
  return (
    <div className="screen center-screen">
      <div className="center-box">
        <Logo />
        <div className="wait-dots">
          <i />
          <i />
          <i />
        </div>
        <p className="center-text">Getting you back in the room…</p>
      </div>
    </div>
  );
}

export function ReconnectOverlay({ code }: { code: string }) {
  return (
    <div className="overlay-dim" role="alert">
      <div className="overlay-card">
        <div className="wait-dots">
          <i />
          <i />
          <i />
        </div>
        <h2>Signal lost.</h2>
        <p>Reconnecting to room {code}… hang tight, your seat is saved.</p>
      </div>
    </div>
  );
}

export function OpponentAwayOverlay({ room }: { room: PublicRoom }) {
  const opp = room.players.find((p) => p.slot !== room.youSlot);
  if (!opp) return null;
  return (
    <div className="overlay-dim" role="alert">
      <div className="overlay-card overlay-card-away">
        <div className="away-emoji">{opp.icon}</div>
        <div className="sticker sticker-bubblegum rot-l">HOLD UP</div>
        <h2>{opp.name} dropped out</h2>
        <p>The game is paused. We’re holding their spot for a few seconds — they can hop right back in.</p>
        <div className="away-code">ROOM {room.code}</div>
      </div>
    </div>
  );
}

export function GoFlash() {
  const [show, setShow] = useState(true);
  useEffect(() => {
    sfx.go();
    haptics.go();
    const timer = window.setTimeout(() => setShow(false), 700);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="go-flash"
          initial={{ opacity: 0, scale: 0.4, rotate: -10 }}
          animate={{ opacity: 1, scale: 1, rotate: -4 }}
          exit={{ opacity: 0, scale: 1.5, rotate: 2 }}
          transition={{ type: 'spring', stiffness: 420, damping: 18 }}
        >
          <span>GO!</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
