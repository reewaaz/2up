import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  GRID_TARGET_WINS,
  GRID_TURN_MS,
  GRID_WIN_LENGTH,
  type PublicGridState,
  type PublicRoom,
  type Slot,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

export function GridGrab({ room, game }: { room: PublicRoom; game: PublicGridState }) {
  const youSlot = room.youSlot;
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const opp = room.players.find((p) => p.slot !== youSlot);
  const yourTurn = game.phase === 'play' && game.turnSlot === youSlot;

  const [pending, setPending] = useState<number | null>(null);
  const pendingTimer = useRef<number | null>(null);
  const prevTurn = useRef<Slot | null>(null);
  const prevPhase = useRef(game.phase);
  const resultHandled = useRef('');

  const turnRemaining = useRemaining(game.turnRemainingMs, `${game.roundIndex}-${game.turnSlot}-${game.phase}`);
  const roundRemaining = useRemaining(game.roundRemainingMs, `${game.roundIndex}-${game.phase}`);
  const turnFrac = game.phase === 'play' ? Math.max(0, Math.min(1, turnRemaining / GRID_TURN_MS)) : 0;

  // Drop the optimistic tile once the authoritative state catches up
  useEffect(() => {
    if (pending === null) return;
    if (game.phase !== 'play' || game.cells[pending] !== 0 || game.turnSlot !== youSlot) {
      setPending(null);
      if (pendingTimer.current) {
        window.clearTimeout(pendingTimer.current);
        pendingTimer.current = null;
      }
    }
  }, [pending, game.phase, game.cells, game.turnSlot, youSlot]);

  useEffect(
    () => () => {
      if (pendingTimer.current) window.clearTimeout(pendingTimer.current);
    },
    [],
  );

  // Cue when the turn arrives
  useEffect(() => {
    if (game.phase !== 'play') {
      prevTurn.current = null;
      return;
    }
    if (prevTurn.current !== game.turnSlot) {
      const firstTurn = prevTurn.current === null;
      prevTurn.current = game.turnSlot;
      if (game.turnSlot === youSlot && (!firstTurn || game.cells.every((c) => c === 0))) {
        sfx.select();
        haptics.select();
      }
    }
  }, [game.turnSlot, game.phase, game.cells, youSlot]);

  // Result feedback
  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    prevPhase.current = game.phase;
    if (game.phase === 'result' && game.result) {
      const key = `${game.roundIndex}-${game.result.winnerSlot ?? 'tie'}-${game.result.reason}-${game.roundsWon.join('-')}`;
      if (resultHandled.current === key) return;
      resultHandled.current = key;
      const res = game.result;
      if (res.winnerSlot === youSlot) {
        sfx.roundWin();
        haptics.roundWin();
        burstConfetti({ big: false });
      } else if (res.winnerSlot === null) {
        sfx.tick();
        haptics.tap();
      } else {
        sfx.lose();
        haptics.lose();
      }
    }
  }, [game.phase, game.result, game.roundIndex, game.roundsWon, youSlot]);

  const claim = (index: number) => {
    if (!yourTurn || pending !== null || game.cells[index] !== 0) return;
    setPending(index);
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'grid:claim', index });
    if (pendingTimer.current) window.clearTimeout(pendingTimer.current);
    pendingTimer.current = window.setTimeout(() => setPending(null), 1600);
  };

  const result = game.phase === 'result' ? game.result : null;
  const winner = result?.winnerSlot ? room.players.find((p) => p.slot === result.winnerSlot) : undefined;
  const winLine = new Set(result?.line ?? []);
  const cells = game.cells.map((owner, i) => (i === pending && owner === 0 ? youSlot : owner));

  return (
    <div className="screen game-screen grid-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={game.roundsWon}
        centerTop={`ROUND ${game.roundIndex}`}
        centerBottom={
          <div className="mini-bar">
            <i
              style={{
                width: `${turnFrac * 100}%`,
                background: game.turnSlot === 1 ? 'var(--coral)' : 'var(--cyan)',
              }}
            />
          </div>
        }
      />

      <main className="grid-main">
        <div className={`grid-banner ${game.phase === 'result' ? 'is-over' : yourTurn ? 'is-you' : 'is-them'}`}>
          {game.phase === 'play' ? (
            yourTurn ? (
              <>
                <span className="grid-turn-pill is-you">YOUR TURN</span>
                <span className="grid-turn-hint">Tap a tile. Line up {GRID_WIN_LENGTH}.</span>
              </>
            ) : (
              <>
                <span className="grid-turn-pill is-them">
                  {opp?.icon} {opp?.name ?? 'RIVAL'}’S TURN
                </span>
                <span className="grid-turn-hint">Watch them. Don’t blink.</span>
              </>
            )
          ) : (
            <>
              <span className="grid-turn-pill is-over">ROUND OVER</span>
              <span className="grid-turn-hint">
                Tiles {game.counts[0]} — {game.counts[1]}
              </span>
            </>
          )}
        </div>

        <div className="grid-stats">
          <span className="grid-stat grid-stat-p1">
            <span className="grid-stat-av av-p1">{p1?.icon}</span>
            <span className="grid-stat-name">{p1?.name}</span>
            <b>{game.counts[0]}</b>
          </span>
          <span className="grid-target-chip">FIRST TO {GRID_TARGET_WINS}</span>
          <span className="grid-stat grid-stat-p2">
            <b>{game.counts[1]}</b>
            <span className="grid-stat-name">{p2?.name}</span>
            <span className="grid-stat-av av-p2">{p2?.icon}</span>
          </span>
        </div>

        <div
          className={`grid-board ${yourTurn ? 'is-your-turn' : 'is-their-turn'} ${game.phase === 'result' ? 'is-result' : ''}`}
          data-phase={game.phase}
          data-you-turn={yourTurn ? '1' : '0'}
          data-turn-slot={game.turnSlot}
          role="grid"
          aria-label="Grid Grab board"
        >
          {cells.map((owner, i) => {
            const empty = owner === 0;
            const canTap = empty && yourTurn && pending === null;
            const ownerPlayer = owner === 1 ? p1 : owner === 2 ? p2 : undefined;
            const isPending = pending === i && game.cells[i] === 0;
            const inLine = winLine.has(i) && owner !== 0;
            return (
              <motion.button
                key={`cell-${i}`}
                type="button"
                data-index={i}
                data-owner={owner}
                className={`grid-cell ${owner === 1 ? 'cell-p1' : owner === 2 ? 'cell-p2' : 'cell-empty'} ${
                  canTap ? 'is-playable' : ''
                } ${isPending ? 'is-pending' : ''} ${inLine ? 'is-line' : ''}`}
                aria-label={`Tile ${i + 1}${owner ? `, claimed by ${ownerPlayer?.name ?? 'player'}` : ', empty'}`}
                onClick={() => claim(i)}
                disabled={!canTap}
                whileTap={canTap ? { scale: 0.9 } : undefined}
              >
                {owner !== 0 ? (
                  <motion.span
                    key={`tile-${i}-${owner}`}
                    className="grid-owner"
                    initial={{ scale: 0.3, rotate: -25, opacity: 0 }}
                    animate={{ scale: 1, rotate: owner === 1 ? -4 : 4, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 16 }}
                  >
                    {ownerPlayer?.icon}
                  </motion.span>
                ) : (
                  <span className="grid-empty-dot" aria-hidden="true" />
                )}
              </motion.button>
            );
          })}
        </div>

        <p className="grid-helper">
          {game.phase === 'play'
            ? `Turn timer ${Math.ceil(turnRemaining / 1000)}s · round timer ${Math.ceil(roundRemaining / 1000)}s`
            : 'Next round starting…'}
        </p>

        {result && (
          <div className="grid-result-wrap">
            <motion.div
              className={`grid-result-card ${result.winnerSlot === youSlot ? 'is-win' : result.tie ? 'is-tie' : 'is-lose'}`}
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {result.tie ? (
                <>
                  <span className="sticker sticker-violet rot-l">DEAD EVEN</span>
                  <h2 className="grid-result-title">REPLAY!</h2>
                  <p className="grid-result-note">
                    {result.reason === 'timeout'
                      ? 'Time ran out with the board level.'
                      : 'Identical tiles. Nobody blinked.'}{' '}
                    Same grid, fresh start.
                  </p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${result.winnerSlot === youSlot ? 'sticker-acid' : 'sticker-cream'}`}>
                    {result.reason === 'line'
                      ? `${GRID_WIN_LENGTH} IN A ROW!`
                      : result.reason === 'full'
                        ? 'BOARD FULL'
                        : 'TIME UP'}
                  </span>
                  <h2 className="grid-result-title">
                    {result.winnerSlot === youSlot ? 'YOU TAKE IT!' : `${winner?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="grid-result-score">
                    <span className="grs-p1">{result.counts[0]}</span>
                    <span className="grs-dash">tiles</span>
                    <span className="grs-p2">{result.counts[1]}</span>
                  </div>
                  <p className="grid-result-note">
                    {result.reason === 'line'
                      ? result.winnerSlot === youSlot
                        ? 'Three connected. Cold.'
                        : 'They connected three. Block better next round.'
                      : result.reason === 'full'
                        ? 'The board filled up — more tiles takes it.'
                        : 'The clock ran out — more tiles takes it.'}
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
