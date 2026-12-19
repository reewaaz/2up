import type { ReactNode } from 'react';
import { motion } from 'framer-motion';
import type { PublicPlayer, Slot } from '@shared/index';

interface ScorePillProps {
  player?: PublicPlayer;
  slot: Slot;
  isYou: boolean;
  score: number;
  streak: number;
}

function ScorePill({ player, slot, isYou, score, streak }: ScorePillProps) {
  if (!player) return <div className="score-pill score-pill-empty" />;
  return (
    <div className={`score-pill score-pill-p${slot}`}>
      <div className={`avatar avatar-sm av-p${slot}`}>{player.icon}</div>
      <div className="score-pill-info">
        <div className="score-pill-name">
          <span className="score-pill-name-text">{player.name}</span>
        </div>
        <div className="score-pill-sub">
          {!player.connected
            ? 'offline'
            : streak >= 2
              ? `🔥 ${streak} streak`
              : isYou
                ? 'YOU'
                : slot === 1
                  ? 'P1'
                  : 'P2'}
        </div>
      </div>
      <motion.span
        key={score}
        className="score-num"
        initial={{ scale: 1.32, y: -2 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 16 }}
      >
        {score}
      </motion.span>
    </div>
  );
}

interface VersusHeaderProps {
  players: PublicPlayer[];
  youSlot: Slot;
  scores: [number, number];
  streak?: [number, number];
  solo?: boolean;
  centerTop?: ReactNode;
  centerBottom?: ReactNode;
}

export function VersusHeader({ players, youSlot, scores, streak, solo, centerTop, centerBottom }: VersusHeaderProps) {
  const p1 = players.find((p) => p.slot === 1);
  const p2 = players.find((p) => p.slot === 2);
  if (solo) {
    return (
      <header className="versus-header versus-header-solo">
        <ScorePill player={p1} slot={1} isYou score={scores[0]} streak={streak?.[0] ?? 0} />
        <div className="versus-center">
          {centerTop && <div className="versus-center-top">{centerTop}</div>}
          {centerBottom}
        </div>
        <div className="solo-badge" aria-label="Solo run">
          SOLO
        </div>
      </header>
    );
  }
  return (
    <header className="versus-header">
      <ScorePill player={p1} slot={1} isYou={youSlot === 1} score={scores[0]} streak={streak?.[0] ?? 0} />
      <div className="versus-center">
        {centerTop && <div className="versus-center-top">{centerTop}</div>}
        {centerBottom}
      </div>
      <ScorePill player={p2} slot={2} isYou={youSlot === 2} score={scores[1]} streak={streak?.[1] ?? 0} />
    </header>
  );
}
