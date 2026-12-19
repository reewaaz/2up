import { useEffect, useRef, useState } from 'react';
import {
  MERGE_ROUND_MS,
  type MergeDir,
  type PublicMergeState,
  type PublicRoom,
  type Slot,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';

function tileTier(v: number): number {
  if (v <= 2) return 0;
  return Math.max(0, Math.min(10, Math.round(Math.log2(v)) - 1));
}

function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const KEY_DIRS: Record<string, MergeDir> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  a: 'left',
  d: 'right',
  w: 'up',
  s: 'down',
};

export function MergeUp({ room, game }: { room: PublicRoom; game: PublicMergeState }) {
  const solo = room.solo;
  const youSlot = room.youSlot;
  const youIdx = youSlot - 1;
  const oppSlot = (youSlot === 1 ? 2 : 1) as Slot;
  const oppPlayer = room.players.find((p) => p.slot === oppSlot);

  const remaining = useRemaining(game.remainingMs, `merge-${room.code}`);
  const timeFrac = Math.max(0, Math.min(1, remaining / MERGE_ROUND_MS));

  const [gain, setGain] = useState<{ key: number; amount: number } | null>(null);
  const prevScore = useRef(game.score);
  const swipeRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const gainTimer = useRef<number | null>(null);

  useEffect(() => {
    if (game.score > prevScore.current) {
      const amount = game.score - prevScore.current;
      prevScore.current = game.score;
      setGain({ key: Date.now(), amount });
      sfx.select();
      haptics.select();
      if (gainTimer.current) window.clearTimeout(gainTimer.current);
      gainTimer.current = window.setTimeout(() => setGain(null), 720);
    } else if (game.score < prevScore.current) {
      prevScore.current = game.score;
    }
  }, [game.score]);

  useEffect(
    () => () => {
      if (gainTimer.current) window.clearTimeout(gainTimer.current);
    },
    [],
  );

  const sendMove = (dir: MergeDir) => {
    if (game.done) return;
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'merge:move', dir });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key] ?? KEY_DIRS[String(e.key).toLowerCase()];
      if (!dir) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      if (game.done) return;
      sfx.tap();
      haptics.tap();
      socket.emit('game:action', { type: 'merge:move', dir });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game.done]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (game.done) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    swipeRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const s = swipeRef.current;
    if (!s || s.id !== e.pointerId) return;
    swipeRef.current = null;
    if (cancelled || game.done) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    const dir: MergeDir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
    sendMove(dir);
  };

  const stopRun = () => {
    if (game.done) return;
    sfx.select();
    haptics.select();
    socket.emit('game:action', { type: 'merge:stop' });
  };

  const scores: [number, number] = [0, 0];
  if (solo) {
    scores[0] = game.score;
  } else {
    scores[youIdx] = game.score;
    scores[1 - youIdx] = game.oppScore;
  }

  let helper: string;
  if (solo) {
    helper = game.moves === 0 ? 'Swipe (or arrow keys) to slide tiles. Match equal numbers to merge.' : 'Keep merging — STOP ends the run early. No moves auto-ends it.';
  } else if (game.done) {
    helper = game.oppDone ? 'Both runs done — tallying up…' : 'Run over. Waiting for your rival to finish…';
  } else if (game.oppDone) {
    helper = `${oppPlayer?.name ?? 'Rival'} is done — keep stacking, then hit STOP.`;
  } else {
    helper = 'Swipe or use arrows. Same clock, separate boards — highest score wins.';
  }

  const arrows: { dir: MergeDir; glyph: string; label: string }[] = [
    { dir: 'left', glyph: '←', label: 'Slide left' },
    { dir: 'up', glyph: '↑', label: 'Slide up' },
    { dir: 'down', glyph: '↓', label: 'Slide down' },
    { dir: 'right', glyph: '→', label: 'Slide right' },
  ];

  return (
    <div className="screen game-screen merge-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={scores}
        solo={solo}
        centerTop={solo ? `SOLO · ${formatClock(remaining)}` : `2 UP · ${formatClock(remaining)}`}
        centerBottom={
          <div className={`mini-bar ${timeFrac < 0.25 ? 'is-low' : ''}`}>
            <i
              style={{
                width: `${timeFrac * 100}%`,
                background: timeFrac < 0.25 ? 'var(--coral)' : 'var(--butter)',
              }}
            />
          </div>
        }
      />

      <main className="merge-main">
        <div className="merge-meta">
          <span className="merge-chip" data-merge-best>
            BEST <b>{game.best}</b>
          </span>
          <span className="merge-chip">
            MOVES <b>{game.moves}</b>
          </span>
          {!solo && (
            <span className={`merge-chip merge-chip-opp ${game.oppDone ? 'is-done' : ''}`}>
              {oppPlayer?.icon} {game.oppDone ? 'DONE' : `BEST ${game.oppBest}`}
            </span>
          )}
          <button
            type="button"
            className="merge-stop"
            data-merge-stop
            disabled={game.done}
            onClick={stopRun}
            aria-label="Stop run and keep score"
          >
            STOP
          </button>
        </div>

        <div className="merge-board-wrap">
          <div
            className={`merge-board ${game.done ? 'is-done' : ''}`}
            data-merge-board
            data-grid={game.grid.join(',')}
            data-score={game.score}
            data-best={game.best}
            data-done={game.done ? '1' : '0'}
            data-opp-done={game.oppDone ? '1' : '0'}
            data-opp-score={game.oppScore}
            role="application"
            aria-label="Merge Up board. Swipe or use arrow keys to slide tiles."
            onPointerDown={onPointerDown}
            onPointerUp={(e) => finishSwipe(e, false)}
            onPointerCancel={(e) => finishSwipe(e, true)}
          >
            {game.grid.map((value, i) => (
              <div key={i} className="merge-cell" data-merge-cell={i} data-value={value}>
                {value > 0 && (
                  <span
                    className={`merge-tile merge-t${tileTier(value)} ${value >= 1000 ? 'is-long' : ''} ${
                      value >= 10000 ? 'is-xlong' : ''
                    }`}
                  >
                    {value}
                  </span>
                )}
              </div>
            ))}
            {gain && (
              <span key={gain.key} className="merge-gain" aria-hidden="true">
                +{gain.amount}
              </span>
            )}
          </div>

          {!solo && game.done && !game.oppDone && (
            <div className="merge-wait">
              <span className="sticker sticker-butter rot-l">RUN OVER!</span>
              <p>
                Best tile {game.best}. Waiting on {oppPlayer?.name ?? 'your rival'}
                <span className="wait-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </p>
            </div>
          )}
        </div>

        <div className="merge-pad" role="group" aria-label="Slide controls">
          {arrows.map((a) => (
            <button
              key={a.dir}
              type="button"
              className={`merge-arrow merge-arrow-${a.dir}`}
              data-merge-dir={a.dir}
              aria-label={a.label}
              disabled={game.done}
              onClick={() => sendMove(a.dir)}
            >
              {a.glyph}
            </button>
          ))}
        </div>

        <p className="merge-helper">{helper}</p>
      </main>
    </div>
  );
}
