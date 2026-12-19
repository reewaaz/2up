import { useEffect, useRef, useState } from 'react';
import {
  BUBBLE_ROUND_MS,
  popBubbleGroup,
  type PublicBubbleState,
  type PublicRoom,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const GLYPHS = ['●', '◆', '★', '▲'];

interface Optimistic {
  board: number[];
  poppedTarget: number;
  poppedShown: number;
  scoreShown: number;
}

interface FloatingPop {
  key: number;
  x: number;
  y: number;
  text: string;
  n: number;
}

export function BubbleBreaker({ room, game }: { room: PublicRoom; game: PublicBubbleState }) {
  const youSlot = room.youSlot;
  const youIdx = youSlot - 1;
  const solo = room.solo;
  const youPlayer = room.players.find((p) => p.slot === youSlot);
  const oppPlayer = room.players.find((p) => p.slot !== youSlot);
  const remaining = useRemaining(game.remainingMs, `bubble-${room.code}`);
  const timeFrac = Math.max(0, Math.min(1, remaining / BUBBLE_ROUND_MS));

  const [opt, setOpt] = useState<Optimistic | null>(null);
  const optRef = useRef<Optimistic | null>(null);
  const safetyTimer = useRef<number | null>(null);
  const [pops, setPops] = useState<FloatingPop[]>([]);
  const popId = useRef(0);
  const [invalidCell, setInvalidCell] = useState<{ index: number; key: number } | null>(null);

  const clearOpt = () => {
    optRef.current = null;
    setOpt(null);
  };

  // Drop the optimistic board once the authoritative state catches up.
  useEffect(() => {
    const cur = optRef.current;
    if (!cur) return;
    if (game.done || game.popped >= cur.poppedTarget) {
      clearOpt();
      if (safetyTimer.current) {
        window.clearTimeout(safetyTimer.current);
        safetyTimer.current = null;
      }
    }
  }, [game.popped, game.done]);

  useEffect(
    () => () => {
      if (safetyTimer.current) window.clearTimeout(safetyTimer.current);
    },
    [],
  );

  // If our tap never lands (network burp), fall back to the server board.
  useEffect(() => {
    if (!opt || opt.poppedTarget <= game.popped) return;
    const t = window.setTimeout(() => {
      const cur = optRef.current;
      if (cur && cur.poppedTarget > game.popped) clearOpt();
    }, 1600);
    return () => window.clearTimeout(t);
  }, [opt, game.popped]);

  const board = opt?.board ?? game.board;
  const poppedShown = opt ? Math.max(game.popped, opt.poppedShown) : game.popped;
  const scoreShown = opt ? Math.max(game.score, opt.scoreShown) : game.score;
  const totalCells = game.cols * game.rows;
  const scores: [number, number] = [0, 0];
  if (solo) {
    scores[0] = scoreShown;
  } else {
    scores[youIdx] = scoreShown;
    scores[1 - youIdx] = game.oppScore;
  }
  const canPlay = !game.done;

  const popAt = (index: number) => {
    if (!canPlay) return;
    const source = optRef.current?.board ?? game.board;
    const res = popBubbleGroup(source, index, game.cols, game.rows);
    if (!res) {
      setInvalidCell({ index, key: Date.now() });
      window.setTimeout(() => {
        setInvalidCell((cur) => (cur && cur.index === index ? null : cur));
      }, 300);
      sfx.tick();
      haptics.tap();
      return;
    }
    const prevTarget = optRef.current?.poppedTarget ?? game.popped;
    const prevScore = optRef.current?.scoreShown ?? game.score;
    const next: Optimistic = {
      board: res.grid,
      poppedTarget: prevTarget + res.popped,
      poppedShown: prevTarget + res.popped,
      scoreShown: prevScore + res.points,
    };
    optRef.current = next;
    setOpt(next);
    socket.emit('game:action', { type: 'bubble:pop', index });

    if (res.popped >= 5) {
      sfx.correct();
      haptics.correct();
      burstConfetti({ big: false });
    } else if (res.popped >= 3) {
      sfx.select();
      haptics.select();
    } else {
      sfx.pop();
      haptics.tap();
    }

    // Floating points chip over the group's centroid.
    let sumR = 0;
    let sumC = 0;
    for (const gi of res.group) {
      sumC += gi % game.cols;
      sumR += Math.floor(gi / game.cols);
    }
    const x = ((sumC / res.group.length + 0.5) / game.cols) * 100;
    const y = ((sumR / res.group.length + 0.5) / game.rows) * 100;
    const key = ++popId.current;
    setPops((prev) => [...prev.slice(-5), { key, x, y, text: `+${res.points}`, n: res.popped }]);
    window.setTimeout(() => {
      setPops((prev) => prev.filter((p) => p.key !== key));
    }, 720);
  };

  return (
    <div className="screen game-screen bubble-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={scores}
        solo={solo}
        centerTop={`${Math.ceil(remaining / 1000)}s LEFT`}
        centerBottom={
          <div className={`mini-bar ${timeFrac < 0.25 ? 'is-low' : ''}`}>
            <i style={{ width: `${timeFrac * 100}%`, background: timeFrac < 0.25 ? 'var(--coral)' : 'var(--cyan)' }} />
          </div>
        }
      />

      <main className="bubble-main">
        <div className={`bubble-strip ${solo ? 'is-solo' : ''}`}>
          <div className={`bubble-side bubble-side-p${youSlot} is-you`}>
            <span className={`bubble-av av-p${youSlot}`}>{youPlayer?.icon}</span>
            <div className="bubble-side-info">
              <span className="bubble-side-name">YOU</span>
              <div className="bubble-side-bar">
                <i style={{ width: `${Math.min(100, (poppedShown / totalCells) * 100)}%` }} />
              </div>
            </div>
            <b className="bubble-side-count">{poppedShown}</b>
          </div>
          {!solo && (
            <div className={`bubble-side bubble-side-p${youSlot === 1 ? 2 : 1} ${game.oppDone ? 'is-finished' : ''}`}>
              <span className="bubble-side-info">
                <span className="bubble-side-name">{oppPlayer?.name ?? 'RIVAL'}</span>
                <div className="bubble-side-bar">
                  <i style={{ width: `${Math.min(100, (game.oppPopped / totalCells) * 100)}%` }} />
                </div>
              </span>
              <b className="bubble-side-count">{game.oppPopped}</b>
              <span className={`bubble-av av-p${youSlot === 1 ? 2 : 1}`}>{oppPlayer?.icon}</span>
            </div>
          )}
        </div>

        <div className={`bubble-board-wrap ${game.done ? 'is-done' : ''}`}>
          <div
            className={`bubble-board ${game.done ? 'is-done' : ''}`}
            role="grid"
            aria-label="Bubble Breaker board"
            data-cols={game.cols}
            data-rows={game.rows}
            data-done={game.done ? '1' : '0'}
            style={{ gridTemplateColumns: `repeat(${game.cols}, 1fr)` }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {board.map((value, i) => {
              const empty = value < 0;
              const shaking = invalidCell?.index === i;
              return (
                <button
                  key={i}
                  type="button"
                  data-bubble-index={i}
                  data-color={empty ? '' : value}
                  className={`bubble-cell ${empty ? 'is-empty' : `bubble-c${value}`} ${
                    shaking ? 'is-invalid' : ''
                  }`}
                  aria-label={empty ? 'Empty slot' : `Bubble ${GLYPHS[value] ?? ''}`}
                  disabled={empty || game.done}
                  onClick={() => popAt(i)}
                >
                  {empty ? (
                    <span className="bubble-hole" aria-hidden="true" />
                  ) : (
                    <span key={`${value}-${i}`} className={`bubble-blob bubble-blob-${value}`}>
                      <span className="bubble-glyph" aria-hidden="true">
                        {GLYPHS[value]}
                      </span>
                      <i className="bubble-shine" aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
            {pops.map((p) => (
              <span
                key={p.key}
                className={`bubble-float ${p.n >= 4 ? 'is-big' : ''}`}
                style={{ left: `${p.x}%`, top: `${p.y}%` }}
                aria-hidden="true"
              >
                {p.n >= 3 && <em>x{p.n}</em>}
                {p.text}
              </span>
            ))}
          </div>

          {!solo && game.done && !game.oppDone && (
            <div className="bubble-wait">
              <span className="sticker sticker-acid rot-l">BOARD CLEARED!</span>
              <p>
                Nice popping. Waiting on {oppPlayer?.name ?? 'your rival'}
                <span className="wait-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </p>
            </div>
          )}
        </div>

        <p className="bubble-helper">
          {solo
            ? game.done
              ? 'No moves left — tallying up…'
              : 'Solo run · Clear the board before the clock runs out. Big groups score big.'
            : game.done
              ? game.oppDone
                ? 'Both boards done — tallying up…'
                : 'No moves left on your board. Hold tight.'
              : 'Tap a connected group of 2+ same-color bubbles. Big groups score big.'}
        </p>
      </main>
    </div>
  );
}
