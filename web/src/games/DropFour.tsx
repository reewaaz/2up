import { useEffect, useRef, type CSSProperties } from 'react';
import { motion } from 'framer-motion';
import {
  DROP4_COLS,
  DROP4_ROWS,
  DROP4_TARGET_WINS,
  DROP4_TURN_MS,
  drop4ColumnFull,
  type PublicDrop4State,
  type PublicRoom,
  type Slot,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const COLS = Array.from({ length: DROP4_COLS }, (_, i) => i);
const ROWS = Array.from({ length: DROP4_ROWS }, (_, i) => i);

export function DropFour({ room, game }: { room: PublicRoom; game: PublicDrop4State }) {
  const youSlot = room.youSlot;
  const oppSlot = (youSlot === 1 ? 2 : 1) as Slot;
  const oppPlayer = room.players.find((p) => p.slot === oppSlot);
  const winnerPlayer = game.result?.winnerSlot
    ? room.players.find((p) => p.slot === game.result?.winnerSlot)
    : undefined;

  const yourTurn = game.phase === 'play' && game.turnSlot === youSlot;
  const remaining = useRemaining(
    game.turnRemainingMs,
    `${game.roundIndex}-${game.turnSlot}-${game.phase}-${game.roundsWon[0]}-${game.roundsWon[1]}`,
  );
  const turnFrac = game.phase === 'play' ? Math.max(0, Math.min(1, remaining / DROP4_TURN_MS)) : 0;
  const roundSeconds = Math.max(0, Math.ceil(game.roundRemainingMs / 1000));

  const prevTurn = useRef<Slot | null>(null);
  const prevPhase = useRef(game.phase);
  const resultHandled = useRef('');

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

  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    prevPhase.current = game.phase;
    if (game.phase === 'result' && game.result) {
      const key = `${game.roundIndex}-${game.result.winnerSlot ?? 'tie'}-${game.result.reason}-${game.roundsWon.join('-')}`;
      if (resultHandled.current === key) return;
      resultHandled.current = key;
      if (game.result.winnerSlot === youSlot) {
        sfx.roundWin();
        haptics.roundWin();
        burstConfetti({ big: false });
      } else if (game.result.winnerSlot === null) {
        sfx.tick();
        haptics.tap();
      } else {
        sfx.lose();
        haptics.lose();
      }
    }
  }, [game.phase, game.result, game.roundIndex, game.roundsWon, youSlot]);

  const colFull = (col: number): boolean => drop4ColumnFull(game.cells, col, DROP4_COLS, DROP4_ROWS);
  const canDrop = (col: number): boolean => yourTurn && !colFull(col);

  const drop = (col: number) => {
    if (!canDrop(col)) return;
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'drop4:drop', col });
  };

  const result = game.phase === 'result' ? game.result : null;
  const winLine = new Set(result?.line ?? []);
  const youWon = result?.winnerSlot === youSlot;

  return (
    <div className="screen game-screen drop4-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={game.roundsWon}
        centerTop={`ROUND ${game.roundIndex} · FIRST TO ${DROP4_TARGET_WINS}`}
        centerBottom={
          <div className={`mini-bar ${game.phase === 'play' && turnFrac < 0.25 ? 'is-low' : ''}`}>
            <i
              style={{
                width: `${turnFrac * 100}%`,
                background:
                  game.phase === 'play' && turnFrac < 0.25
                    ? 'var(--coral)'
                    : game.turnSlot === 1
                      ? 'var(--coral)'
                      : 'var(--cyan)',
              }}
            />
          </div>
        }
      />

      <main className="drop4-main">
        <div className={`drop4-status ${game.phase === 'result' ? 'is-over' : yourTurn ? 'is-you' : 'is-them'}`}>
          <span className={`drop4-pill ${game.phase === 'result' ? 'is-over' : yourTurn ? 'is-you' : 'is-them'}`}>
            {game.phase === 'result'
              ? 'ROUND OVER'
              : yourTurn
                ? 'YOUR TURN'
                : `${oppPlayer?.icon ?? '🎯'} ${oppPlayer?.name ?? 'RIVAL'}’S TURN`}
          </span>
          <span className="drop4-hint">
            {game.phase === 'result'
              ? `Discs ${result?.counts[0] ?? 0} — ${result?.counts[1] ?? 0}`
              : yourTurn
                ? 'Tap a column to drop a disc. Four in a row wins.'
                : 'Watch the columns. Don’t give up a line.'}
          </span>
        </div>

        <div className="drop4-stage">
          <div
            className={`drop4-board-shell ${yourTurn ? 'is-your-turn' : ''} ${game.phase === 'result' ? 'is-result' : ''}`}
            data-drop4-board
            data-phase={game.phase}
            data-turn={game.turnSlot}
            data-round={game.roundIndex}
            data-rounds={`${game.roundsWon[0]},${game.roundsWon[1]}`}
            data-cells={game.cells.join('')}
          >
            <div className="drop4-board" role="grid" aria-label="Drop Four board">
              {ROWS.map((r) =>
                COLS.map((c) => {
                  const i = r * DROP4_COLS + c;
                  const owner = game.cells[i];
                  const isLine = winLine.has(i) && owner !== 0;
                  return (
                    <div
                      key={`${r}-${c}`}
                      className={`drop4-cell ${owner === 1 ? 'is-p1' : owner === 2 ? 'is-p2' : ''} ${
                        isLine ? 'is-line' : ''
                      }`}
                      data-drop4-cell={i}
                      data-owner={owner}
                      role="gridcell"
                    >
                      {owner !== 0 ? (
                        <span
                          key={`${game.roundIndex}-${i}-${owner}`}
                          className={`drop4-disc is-p${owner} ${isLine ? 'is-win' : ''}`}
                          style={{ ['--drop-y' as string]: `-${(r + 1) * 100}%` } as CSSProperties}
                        />
                      ) : (
                        <span className="drop4-hole" aria-hidden="true" />
                      )}
                    </div>
                  );
                }),
              )}
            </div>

            <div className="drop4-cols">
              {COLS.map((c) => {
                const full = colFull(c);
                const enabled = canDrop(c);
                return (
                  <button
                    key={c}
                    type="button"
                    className={`drop4-col ${full ? 'is-full' : ''} ${enabled ? 'is-playable' : ''}`}
                    data-col={c}
                    aria-label={`Drop in column ${c + 1}${full ? ', full' : ''}`}
                    disabled={!enabled}
                    onClick={() => drop(c)}
                  >
                    <span className="drop4-col-tip" aria-hidden="true">
                      {full ? '×' : '↓'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <p className="drop4-helper">
          {game.phase === 'play'
            ? `Round ${game.roundIndex} · ${Math.floor(roundSeconds / 60)}:${String(roundSeconds % 60).padStart(2, '0')} on the clock · 15s per turn`
            : 'Next round dropping…'}
        </p>

        {result && (
          <div className="echo-result-wrap drop4-result-wrap">
            <motion.div
              className={`echo-result-card ${youWon ? 'is-win' : result.tie ? 'is-tie' : 'is-lose'}`}
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {result.tie || result.winnerSlot === null ? (
                <>
                  <span className="sticker sticker-violet rot-l">
                    {result.reason === 'full' ? 'BOARD FULL' : 'DEAD EVEN'}
                  </span>
                  <h2 className="echo-result-title">DRAW!</h2>
                  <p className="echo-result-note">
                    {result.reason === 'full'
                      ? 'No line, no room left.'
                      : 'The clock ran out with the disc count level.'}{' '}
                    Replaying round {game.roundIndex}.
                  </p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${youWon ? 'sticker-acid' : 'sticker-cream'}`}>
                    {result.reason === 'connect' ? 'FOUR IN A ROW!' : 'TIME UP — DISCS WIN'}
                  </span>
                  <h2 className="echo-result-title">
                    {youWon ? 'ROUND YOURS!' : `${winnerPlayer?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="echo-result-meta">
                    <span className="echo-result-emoji">{winnerPlayer?.icon}</span>
                    <span>
                      Discs {result.counts[0]} — {result.counts[1]} · Rounds {game.roundsWon[0]}–{game.roundsWon[1]}
                    </span>
                  </div>
                  <p className="echo-result-note">
                    {Math.max(game.roundsWon[0], game.roundsWon[1]) >= DROP4_TARGET_WINS
                      ? 'Match over — tallying up…'
                      : 'Next round dropping…'}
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
