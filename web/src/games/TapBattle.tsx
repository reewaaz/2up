import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'framer-motion';
import {
  TAP_READY_MS,
  TAP_RESULT_MS,
  TAP_ROUND_MS,
  type PublicRoom,
  type PublicTapState,
} from '@shared/index';
import { TapOrb } from '../components/TapOrb';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

export function TapBattle({ room, game }: { room: PublicRoom; game: PublicTapState }) {
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const [pulse, setPulse] = useState(0);

  const phaseDuration =
    game.phase === 'tap' ? TAP_ROUND_MS : game.phase === 'ready' ? TAP_READY_MS : TAP_RESULT_MS;
  const remaining = useRemaining(game.remainingMs, `${game.roundIndex}-${game.phase}`);
  const frac = Math.max(0, Math.min(1, remaining / phaseDuration));

  const share = (game.taps[0] + 2) / (game.taps[0] + game.taps[1] + 4);
  const lean = Math.max(-1, Math.min(1, (share - 0.5) * 2));

  const prevPhase = useRef(game.phase);
  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    prevPhase.current = game.phase;
    if (game.phase === 'tap') {
      sfx.go();
      haptics.go();
    } else if (game.phase === 'result' && game.result) {
      if (game.result.tie) {
        sfx.wrong();
        haptics.wrong();
      } else if (game.result.winnerSlot === room.youSlot) {
        sfx.roundWin();
        haptics.roundWin();
        burstConfetti({ big: false });
      } else {
        sfx.lose();
        haptics.lose();
      }
    }
  }, [game.phase, game.result, room.youSlot]);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (game.phase !== 'tap') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    socket.emit('game:action', { type: 'tap:press' });
    setPulse((p) => p + 1);
    haptics.tap();
    sfx.tap();
  };

  const result = game.result;
  const winnerPlayer = result?.winnerSlot
    ? room.players.find((p) => p.slot === result.winnerSlot)
    : undefined;
  const youWonRound = result?.winnerSlot === room.youSlot;

  return (
    <div className="screen game-screen tap-screen">
      <VersusHeader
        players={room.players}
        youSlot={room.youSlot}
        scores={game.roundsWon}
        centerTop={`ROUND ${game.roundIndex}`}
        centerBottom={<span className="tap-bestof">BEST OF 3</span>}
      />

      <main className={`tap-arena tap-phase-${game.phase}`} onPointerDown={onPointerDown}>
        <div className="tap-topline">
          {game.phase === 'ready' && (
            <>
              <div className="tap-callout">FINGERS READY</div>
              <div className="tap-sub">Tap the orb when it says GO</div>
            </>
          )}
          {game.phase === 'tap' && <div className="tap-callout tap-callout-live">TAP! TAP! TAP!</div>}
          {game.phase === 'result' && <div className="tap-callout">TIME!</div>}
        </div>

        <div className="tap-stage">
          <TapOrb pulse={pulse} lean={game.phase === 'ready' ? 0 : lean} />
          {game.phase === 'tap' && (
            <div className="tap-hint">
              <span>MASH!</span>
            </div>
          )}
          {game.phase === 'ready' && (
            <div className="tap-ready-num" key={Math.max(1, Math.ceil(remaining / 1000))}>
              {Math.max(1, Math.ceil(remaining / 1000))}
            </div>
          )}
        </div>

        <div className="tap-counts">
          <div className="tap-count tap-count-p1">
            <span className="tap-count-name">
              <span className="tap-count-av">{p1?.icon}</span> {p1?.name}
            </span>
            <span className="tap-count-num">{game.taps[0]}</span>
          </div>
          <div className="tap-count tap-count-p2">
            <span className="tap-count-name">
              {p2?.name} <span className="tap-count-av">{p2?.icon}</span>
            </span>
            <span className="tap-count-num">{game.taps[1]}</span>
          </div>
        </div>

        {game.phase === 'tap' && (
          <div className="tap-progress">
            <i style={{ width: `${frac * 100}%` }} />
          </div>
        )}

        {game.phase === 'result' && result && (
          <div className="tap-result-wrap">
            <motion.div
              className="tap-result-card"
              initial={{ scale: 0.7, y: 22, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {result.tie ? (
                <>
                  <span className="sticker sticker-violet rot-l">DEAD EVEN</span>
                  <h2 className="tap-result-title">REPLAY!</h2>
                  <p className="tap-result-note">Identical tap counts. Run it again.</p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${youWonRound ? 'sticker-acid' : 'sticker-cream'}`}>
                    {youWonRound ? 'ROUND WON' : 'ROUND LOST'}
                  </span>
                  <h2 className="tap-result-title">
                    <span className="res-emoji">{winnerPlayer?.icon}</span>{' '}
                    {youWonRound ? 'YOU TAKE IT!' : `${winnerPlayer?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="tap-result-score">
                    <span className="trs-p1">{result.taps[0]}</span>
                    <span className="trs-dash">—</span>
                    <span className="trs-p2">{result.taps[1]}</span>
                  </div>
                  <p className="tap-result-note">
                    {game.roundsWon[0] + game.roundsWon[1] >= 2 && (game.roundsWon[0] === 2 || game.roundsWon[1] === 2)
                      ? 'That’s the match!'
                      : `Round wins: ${game.roundsWon[0]} — ${game.roundsWon[1]}`}
                  </p>
                </>
              )}
            </motion.div>
          </div>
        )}
      </main>
    </div>
  );
}
