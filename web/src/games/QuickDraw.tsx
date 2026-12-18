import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'framer-motion';
import type { PublicQuickDrawState, PublicRoom } from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

export function QuickDraw({ room, game }: { room: PublicRoom; game: PublicQuickDrawState }) {
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const prevPhase = useRef(game.phase);

  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    prevPhase.current = game.phase;
    if (game.phase === 'go') {
      sfx.go();
      haptics.go();
      return;
    }
    if (game.phase === 'result' && game.result) {
      const res = game.result;
      if (res.reason === 'timeout') {
        sfx.wrong();
        haptics.tap();
      } else if (res.winnerSlot === room.youSlot) {
        if (res.reason === 'falseStart') {
          sfx.roundWin();
          haptics.roundWin();
          burstConfetti({ big: false });
        } else {
          sfx.correct();
          haptics.correct();
          burstConfetti({ big: false });
        }
      } else if (res.reason === 'falseStart') {
        sfx.wrong();
        haptics.falseStart();
      } else {
        sfx.lose();
        haptics.lose();
      }
    }
  }, [game.phase, game.result, room.youSlot]);

  const onTap = (e: ReactPointerEvent<HTMLElement>) => {
    if (game.phase === 'result') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    socket.emit('game:action', { type: 'quickdraw:tap' });
  };

  const res = game.result;

  let sticker = 'ROUND';
  let stickerClass = 'sticker-cream';
  let title = '';
  let note = '';
  let showMs: number | null = null;
  let tone: 'win' | 'lose' | 'neutral' = 'neutral';

  if (res) {
    if (res.reason === 'timeout') {
      sticker = 'TUMBLEWEED…';
      stickerClass = 'sticker-violet';
      title = 'NOBODY MOVED';
      note = 'Both froze. Replaying the round.';
    } else if (res.winnerSlot === room.youSlot) {
      tone = 'win';
      stickerClass = 'sticker-acid';
      if (res.reason === 'falseStart') {
        sticker = 'THEY FLINCHED';
        title = 'THEY JUMPED!';
        note = 'Free point. Take it.';
      } else {
        sticker = 'CLEAN TAP';
        title = 'YOU GOT IT!';
        note = 'Beat them to the green.';
        showMs = res.reactionMs;
      }
    } else {
      tone = 'lose';
      if (res.reason === 'falseStart') {
        stickerClass = 'sticker-coral';
        sticker = 'FALSE START';
        title = 'TOO EARLY!';
        note = 'You tapped while it was still warm. Point to rival.';
      } else {
        stickerClass = 'sticker-cream';
        sticker = 'TOO SLOW';
        title = 'RIVAL GOT IT';
        note = 'Shake it off. Next round is yours.';
        showMs = res.reactionMs;
      }
    }
  }

  return (
    <div
      className={`screen game-screen qd-screen qd-screen-${game.phase}`}
      onPointerDown={onTap}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="qd-arena">
        <VersusHeader
          players={room.players}
          youSlot={room.youSlot}
          scores={game.points}
          centerTop={`ROUND ${game.roundNumber}`}
          centerBottom={<span className="qd-target">FIRST TO {game.targetPoints}</span>}
        />

        {game.phase === 'wait' && (
          <main className="qd-main qd-wait-main">
            <div className="qd-eyebrow">
              <span className="sticker sticker-butter rot-l">HOLD YOUR NERVE</span>
            </div>
            <div className="qd-wait-art">
              <motion.div
                className="qd-orb"
                animate={{ scale: [1, 1.07, 1] }}
                transition={{ repeat: Infinity, duration: 1.25, ease: 'easeInOut' }}
              >
                <span>✋</span>
              </motion.div>
            </div>
            <h1 className="qd-wait-title">
              WAIT<span className="blink-dots">…</span>
            </h1>
            <p className="qd-wait-sub">
              Tap the instant it turns <b>GREEN</b>. Jump the gun and the point goes to your rival.
            </p>
            <div className="qd-warn">⚠ DON’T JUMP THE GUN</div>
          </main>
        )}

        {game.phase === 'go' && (
          <main className="qd-main qd-go-main">
            <motion.h1
              className="qd-go-title"
              initial={{ scale: 0.2, rotate: -14, opacity: 0 }}
              animate={{ scale: 1, rotate: -3, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 15 }}
            >
              GO!
            </motion.h1>
            <div className="qd-go-sub">TAP! TAP! TAP!</div>
            <div className="qd-flash" aria-hidden="true" />
          </main>
        )}

        {game.phase === 'result' && res && (
          <main className={`qd-main qd-result-main tone-${tone}`}>
            <motion.div
              className="qd-result-card"
              initial={{ scale: 0.72, y: 22, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              <span className={`sticker rot-l ${stickerClass}`}>{sticker}</span>
              <h2 className="qd-result-title">{title}</h2>
              {showMs !== null && (
                <div className="qd-reaction">
                  <span className="qd-reaction-num">{showMs}</span>
                  <span className="qd-reaction-unit">ms</span>
                </div>
              )}
              <div className="qd-score-row">
                {p1 && (
                  <div className={`qd-score qd-score-p1 ${res.winnerSlot === 1 ? 'is-point' : ''}`}>
                    <span className="qd-score-av av-p1">{p1.icon}</span>
                    <span className="qd-score-name">{p1.name}</span>
                    <b>{game.points[0]}</b>
                  </div>
                )}
                <span className="qd-score-vs">VS</span>
                {p2 && (
                  <div className={`qd-score qd-score-p2 ${res.winnerSlot === 2 ? 'is-point' : ''}`}>
                    <b>{game.points[1]}</b>
                    <span className="qd-score-name">{p2.name}</span>
                    <span className="qd-score-av av-p2">{p2.icon}</span>
                  </div>
                )}
              </div>
              <p className="qd-result-note">{note}</p>
            </motion.div>
          </main>
        )}
      </div>
    </div>
  );
}
