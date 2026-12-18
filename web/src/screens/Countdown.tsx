import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GAME_BY_ID, type PublicRoom } from '@shared/index';
import { Logo } from '../components/Logo';
import { haptics } from '../lib/haptics';
import { sfx } from '../lib/sound';

const NUM_COLORS: Record<number, string> = {
  3: 'var(--coral)',
  2: 'var(--cyan)',
  1: 'var(--bubblegum)',
};

export function Countdown({ room }: { room: PublicRoom }) {
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const n = Math.max(1, Math.min(3, Math.ceil(room.countdownMs / 1000)));
  const [display, setDisplay] = useState(n);
  const prevN = useRef(0);
  const game = room.gameId ? GAME_BY_ID[room.gameId] : null;

  useEffect(() => {
    setDisplay(n);
    if (prevN.current !== n) {
      prevN.current = n;
      sfx.count();
      haptics.tick();
    }
  }, [n]);

  return (
    <div className="screen countdown-screen">
      <header className="topbar">
        <Logo />
      </header>
      <main className="countdown-main">
        {game && (
          <div className="sticker sticker-ink rot-l">
            {game.icon} {game.title.toUpperCase()}
          </div>
        )}
        <div className="countdown-stage">
          <AnimatePresence mode="popLayout">
            <motion.div
              key={display}
              className="countdown-num"
              style={{ textShadow: `8px 8px 0 ${NUM_COLORS[display] ?? 'var(--coral)'}` }}
              initial={{ scale: 0.25, rotate: -16, opacity: 0 }}
              animate={{ scale: 1, rotate: -3, opacity: 1 }}
              exit={{ scale: 2.1, rotate: 6, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 17 }}
            >
              {display}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="countdown-matchup">
          <div className="cm-player">
            <span className="avatar avatar-xs av-p1">{p1?.icon}</span>
            <span className="cm-name">{p1?.name}</span>
          </div>
          <span className="cm-vs">VS</span>
          <div className="cm-player cm-player-right">
            <span className="cm-name">{p2?.name}</span>
            <span className="avatar avatar-xs av-p2">{p2?.icon}</span>
          </div>
        </div>
        <p className="countdown-sub">Fingers ready. No pressure.</p>
      </main>
    </div>
  );
}
