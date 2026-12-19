import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { GAME_BY_ID, isCpuSoloGame, type PublicRoom } from '@shared/index';
import { Logo } from '../components/Logo';
import { SettingsMenu } from '../components/SettingsMenu';
import { haptics } from '../lib/haptics';
import { sfx } from '../lib/sound';
import { burstConfetti, triggerVibeBurst } from '../lib/celebrate';
import { loadSoloBest, saveSoloBest } from '../lib/soloBest';

interface WinnerProps {
  room: PublicRoom;
  onRematch: () => void;
  onChangeGame: () => void;
  onLeave: () => void;
}

export function Winner({ room, onRematch, onChangeGame, onLeave }: WinnerProps) {
  const gameover = room.gameover;
  if (!gameover) return null;

  const youSlot = room.youSlot;
  // Solo score runs get the personal-best winner card; solo CPU games use the full rival card layout.
  const solo = room.solo && !isCpuSoloGame(gameover.gameId);
  const oppSlot = youSlot === 1 ? 2 : 1;
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const you = room.players.find((p) => p.slot === youSlot);
  const opp = room.players.find((p) => p.slot === oppSlot);
  const won = gameover.winnerSlot === youSlot;
  const tie = gameover.winnerSlot === null;
  const meta = GAME_BY_ID[gameover.gameId];
  const myVote = gameover.rematchVotes[youSlot - 1];
  const oppVote = gameover.rematchVotes[oppSlot - 1];

  const [soloResult] = useState<{ best: number; isNew: boolean } | null>(() => {
    if (!room.solo || !room.gameover || isCpuSoloGame(room.gameover.gameId)) return null;
    const score = room.gameover.scores[0];
    const prev = loadSoloBest(room.gameover.gameId);
    const saved = saveSoloBest(room.gameover.gameId, score);
    return { best: saved.best, isNew: score > prev && score > 0 };
  });

  useEffect(() => {
    triggerVibeBurst();
    if (tie) {
      sfx.correct();
    } else if (won) {
      sfx.win();
      haptics.win();
      burstConfetti({ big: true });
    } else {
      sfx.lose();
      haptics.lose();
    }
    // Only celebrate once when the result screen appears.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title = tie ? (
    <>
      DEAD <span className="wt-accent wt-accent-cyan">HEAT.</span>
    </>
  ) : won ? (
    <>
      YOU <span className="wt-accent wt-accent-acid">COOKED.</span>
    </>
  ) : (
    <>
      GG<span className="wt-accent wt-accent-coral">.</span>
    </>
  );

  const subline = tie
    ? 'Nobody blinked. Nobody took it. Evenly matched menaces.'
    : won
      ? 'Certified fresh. Talk your talk — you earned it.'
      : `${opp?.name ?? 'Your rival'} got you this time. Rematch?`;

  const champSlot = gameover.series[0] >= 3 ? 1 : gameover.series[1] >= 3 ? 2 : null;
  const champion = champSlot ? room.players.find((p) => p.slot === champSlot) : undefined;

  if (solo) {
    return (
      <div className="screen winner-screen winner-solo">
        <header className="topbar topbar-dark">
          <Logo light />
          <div className="topbar-right">
            <span className="winner-game-chip">
              {meta.icon} {meta.title.toUpperCase()}
            </span>
            <SettingsMenu light />
          </div>
        </header>

        <main className="winner-main">
          <div className="winner-head">
            <div className="sticker sticker-acid rot-l">SOLO RUN · COMPLETE</div>
            <motion.h1
              className="winner-title"
              initial={{ opacity: 0, y: 24, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
            >
              NICE <span className="wt-accent wt-accent-acid">RUN.</span>
            </motion.h1>
            <p className="winner-sub">Just you, the board, and that score. Go again?</p>
          </div>

          <section className="winner-scores winner-scores-solo">
            <motion.div
              className="final-card final-card-p1 is-winner solo-final-card"
              initial={{ y: 28, opacity: 0, rotate: -4 }}
              animate={{ y: 0, opacity: 1, rotate: -1 }}
              transition={{ delay: 0.12, type: 'spring', stiffness: 300, damping: 20 }}
            >
              {soloResult?.isNew && (
                <motion.div
                  className="crown"
                  initial={{ y: -8, scale: 0.5, rotate: -18 }}
                  animate={{ y: 0, scale: 1, rotate: -12 }}
                  transition={{ delay: 0.45, type: 'spring', stiffness: 420, damping: 12 }}
                >
                  🏆
                </motion.div>
              )}
              <div className="avatar final-avatar av-p1">{you?.icon}</div>
              <div className="final-name">
                {you?.name}
                <span className="final-you">YOU</span>
              </div>
              <div className="final-score">{gameover.scores[0]}</div>
              <div className="final-summary">{gameover.summary[0]}</div>
              <div className="final-tag is-win">SOLO</div>
            </motion.div>
          </section>

          {soloResult && (
            <div className={`solo-best-strip ${soloResult.isNew ? 'is-new' : ''}`}>
              {soloResult.isNew ? (
                <>
                  <span className="sticker sticker-acid rot-l">🏆 NEW PERSONAL BEST!</span>
                </>
              ) : (
                <span className="solo-best-line">
                  PERSONAL BEST · <b>{soloResult.best}</b>
                </span>
              )}
            </div>
          )}

          <section className="winner-actions">
            <button
              type="button"
              className="btn btn-lg btn-block btn-acid"
              onClick={() => {
                sfx.select();
                haptics.select();
                onRematch();
              }}
            >
              RUN IT BACK <span className="btn-arrow">↻</span>
            </button>
            <button
              type="button"
              className="btn btn-block btn-outline-light"
              onClick={() => {
                sfx.select();
                haptics.select();
                onChangeGame();
              }}
            >
              CHANGE GAME
            </button>
          </section>
        </main>

        <button type="button" className="text-link text-link-light winner-leave" onClick={onLeave}>
          ← Exit solo
        </button>
        <span className="sr-only">{you?.name} solo final screen</span>
      </div>
    );
  }

  return (
    <div className="screen winner-screen">
      <header className="topbar topbar-dark">
        <Logo light />
        <div className="topbar-right">
          <span className="winner-game-chip">
            {meta.icon} {meta.title.toUpperCase()}
          </span>
          <SettingsMenu light />
        </div>
      </header>

      <main className="winner-main">
        <div className="winner-head">
          <div className="sticker sticker-outline rot-l">
            {tie ? 'GAME OVER · TIE' : won ? 'GAME OVER · WINNER' : 'GAME OVER'}
          </div>
          <motion.h1
            className="winner-title"
            initial={{ opacity: 0, y: 24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.05 }}
          >
            {title}
          </motion.h1>
          <p className="winner-sub">{subline}</p>
        </div>

        <section className="winner-scores">
          {[p1, p2].map((p) => {
            if (!p) return null;
            const idx = p.slot - 1;
            const isWinner = gameover.winnerSlot === p.slot;
            return (
              <motion.div
                key={p.slot}
                className={`final-card final-card-p${p.slot} ${isWinner ? 'is-winner' : ''} ${tie ? 'is-tie' : ''}`}
                initial={{ y: 28, opacity: 0, rotate: p.slot === 1 ? -5 : 5 }}
                animate={{ y: 0, opacity: 1, rotate: p.slot === 1 ? -1.5 : 1.5 }}
                transition={{ delay: 0.12 + idx * 0.08, type: 'spring', stiffness: 300, damping: 20 }}
              >
                {isWinner && (
                  <motion.div
                    className="crown"
                    initial={{ y: -8, scale: 0.5, rotate: -18 }}
                    animate={{ y: 0, scale: 1, rotate: -12 }}
                    transition={{ delay: 0.45, type: 'spring', stiffness: 420, damping: 12 }}
                  >
                    👑
                  </motion.div>
                )}
                <div className={`avatar final-avatar av-p${p.slot}`}>{p.icon}</div>
                <div className="final-name">
                  {p.name}
                  {p.slot === youSlot && <span className="final-you">YOU</span>}
                </div>
                <div className="final-score">{gameover.scores[idx]}</div>
                <div className="final-summary">{gameover.summary[idx]}</div>
                <div className={`final-tag ${isWinner ? 'is-win' : ''}`}>
                  {isWinner ? 'WINNER' : tie ? 'EVEN' : 'GG'}
                </div>
              </motion.div>
            );
          })}
        </section>

        <div className="series-strip">
          <span className="series-strip-label">SERIES</span>
          <span className="series-strip-val">
            <b>{p1?.name ?? 'P1'}</b> {gameover.series[0]} <span className="series-dash">—</span> {gameover.series[1]}{' '}
            <b>{p2?.name ?? 'P2'}</b>
          </span>
        </div>
        {champion && (
          <motion.div
            className="series-champion"
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: 0.35, type: 'spring', stiffness: 340, damping: 18 }}
          >
            <span className="series-champion-crown">👑</span>{' '}
            {champSlot === youSlot ? 'You lead' : `${champion.name} leads`} the series{' '}
            {gameover.series[0]} — {gameover.series[1]}
          </motion.div>
        )}

        <section className="winner-actions">
          <button
            type="button"
            className="btn btn-lg btn-block btn-acid"
            disabled={myVote}
            onClick={() => {
              if (myVote) return;
              sfx.select();
              haptics.select();
              onRematch();
            }}
          >
            {myVote ? (
              <>WAITING FOR {(opp?.name ?? 'RIVAL').toUpperCase()}…</>
            ) : (
              <>
                RUN IT BACK <span className="btn-arrow">↻</span>
              </>
            )}
          </button>
          {oppVote && !myVote && (
            <motion.div
              className="rival-wants"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <span aria-hidden="true">🔥</span> {opp?.name ?? 'Your rival'} wants a rematch
            </motion.div>
          )}
          <button
            type="button"
            className="btn btn-block btn-outline-light"
            onClick={() => {
              sfx.select();
              haptics.select();
              onChangeGame();
            }}
          >
            CHANGE GAME
          </button>
        </section>
      </main>

      <button type="button" className="text-link text-link-light winner-leave" onClick={onLeave}>
        ← Leave room
      </button>
      <span className="sr-only">{you?.name} final screen</span>
    </div>
  );
}
