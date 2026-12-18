import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import type { PublicDoodleState, PublicRoom } from '@shared/index';
import { DrawingBoard } from '../components/DrawingBoard';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const PALETTE = [
  { color: '#14101C', name: 'Ink' },
  { color: '#FF4D3D', name: 'Coral' },
  { color: '#FF8A1F', name: 'Tangerine' },
  { color: '#7C4DFF', name: 'Violet' },
  { color: '#18C9FF', name: 'Cyan' },
  { color: '#FFFFFF', name: 'Eraser' },
];

const SIZES = [
  { size: 4, name: 'Thin brush' },
  { size: 10, name: 'Medium brush' },
  { size: 20, name: 'Thick brush' },
];

export function DoodleDash({ room, game }: { room: PublicRoom; game: PublicDoodleState }) {
  const isDrawer = game.drawerSlot === room.youSlot;
  const opp = room.players.find((p) => p.slot !== room.youSlot);
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);

  const remaining = useRemaining(game.remainingMs, `${game.round}-${game.phase}`);
  const frac = Math.max(0, Math.min(1, remaining / Math.max(1, game.roundDurationMs)));

  const [color, setColor] = useState(PALETTE[0].color);
  const [size, setSize] = useState(SIZES[1].size);
  const [guessText, setGuessText] = useState('');
  const [picking, setPicking] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const revealHandled = useRef(-1);
  const lastHintLevel = useRef<number | null>(null);

  useEffect(() => {
    if (game.phase === 'choose') {
      setPicking(false);
      setGuessText('');
    }
    if (game.phase === 'reveal') setGuessText('');
  }, [game.phase, game.round]);

  // Reveal feedback: once per round.
  useEffect(() => {
    if (game.phase !== 'reveal' || !game.result) return;
    if (revealHandled.current === game.round) return;
    revealHandled.current = game.round;
    const res = game.result;
    if (res.solved) {
      if (res.guesserSlot === room.youSlot) {
        sfx.correct();
        haptics.correct();
        burstConfetti({ big: false });
      } else {
        sfx.roundWin();
        haptics.tap();
      }
    } else {
      sfx.wrong();
      haptics.wrong();
    }
  }, [game.phase, game.round, game.result, room.youSlot]);

  // Soft tick for the guesser whenever a new hint unlocks.
  useEffect(() => {
    if (isDrawer || game.phase !== 'draw') {
      if (game.phase !== 'draw') lastHintLevel.current = null;
      return;
    }
    const level = game.hintLevel ?? 0;
    if (lastHintLevel.current === null) {
      lastHintLevel.current = level;
      return;
    }
    if (level > lastHintLevel.current) {
      sfx.tick();
      haptics.tick();
    }
    lastHintLevel.current = level;
  }, [game.hintLevel, game.phase, isDrawer, game.round]);

  const pick = (index: number) => {
    if (game.phase !== 'choose' || !isDrawer || picking) return;
    setPicking(true);
    sfx.select();
    haptics.select();
    socket.emit('game:action', { type: 'doodle:pick', index });
  };

  const submitGuess = (e?: FormEvent) => {
    e?.preventDefault();
    if (game.phase !== 'draw' || isDrawer) return;
    const text = guessText.trim();
    if (!text) return;
    socket.emit('game:action', { type: 'doodle:guess', text });
    setGuessText('');
    sfx.tap();
    haptics.tap();
  };

  const undo = () => {
    if (game.phase !== 'draw' || !isDrawer) return;
    socket.emit('doodle:undo');
    sfx.tap();
    haptics.tap();
  };

  const clear = () => {
    if (game.phase !== 'draw' || !isDrawer) return;
    socket.emit('doodle:clear');
    sfx.select();
    haptics.select();
  };

  const header = (
    <VersusHeader
      players={room.players}
      youSlot={room.youSlot}
      scores={game.scores}
      centerTop={`ROUND ${game.round + 1}/${game.totalRounds}`}
      centerBottom={
        <span className={`role-chip ${isDrawer ? 'role-draw' : 'role-guess'}`}>
          {isDrawer ? '✏️ YOU DRAW' : '🔎 YOU GUESS'}
        </span>
      }
    />
  );

  /* ------------------------------ CHOOSE ------------------------------ */
  if (game.phase === 'choose') {
    return (
      <div className="screen game-screen doodle-screen">
        {header}
        <main className="doodle-choose">
          {isDrawer ? (
            <>
              <div className="choose-head">
                <div className="sticker sticker-ink rot-l">YOUR TURN TO DRAW</div>
                <h2 className="doodle-h2">Pick a word.</h2>
                <p className="doodle-p">Harder words pay more. Make it recognizable.</p>
              </div>
              <div className="choose-cards">
                {(game.options ?? []).map((opt, i) => (
                  <motion.button
                    key={opt.word}
                    type="button"
                    className={`choose-card choose-d${opt.difficulty}`}
                    onClick={() => pick(i)}
                    disabled={picking}
                    initial={{ opacity: 0, y: 24, rotate: i === 0 ? -2 : i === 2 ? 2 : 0 }}
                    animate={{ opacity: 1, y: 0, rotate: i === 0 ? -1 : i === 2 ? 1 : 0 }}
                    transition={{ delay: i * 0.07, type: 'spring', stiffness: 320, damping: 22 }}
                    whileTap={{ scale: 0.96 }}
                  >
                    <span className="choose-diff">
                      {opt.difficulty === 1 ? 'EASY' : opt.difficulty === 2 ? 'MEDIUM' : 'HARD'}
                    </span>
                    <span className="choose-word">{opt.word}</span>
                    <span className="choose-meta">
                      {opt.category} · +{opt.points * 100} pts
                    </span>
                    <span className="choose-pts">+{opt.points * 100}</span>
                  </motion.button>
                ))}
              </div>
              <div className="choose-timer">
                <span className="choose-timer-label">PICKING IN {Math.ceil(remaining / 1000)}s</span>
                <div className="bar">
                  <i style={{ width: `${frac * 100}%` }} />
                </div>
              </div>
            </>
          ) : (
            <div className="doodle-waiting">
              <motion.div
                className="wait-art"
                animate={{ rotate: [-7, 7, -7], y: [0, -6, 0] }}
                transition={{ repeat: Infinity, duration: 1.7, ease: 'easeInOut' }}
              >
                <span className="wait-pencil">✏️</span>
              </motion.div>
              <div className="sticker sticker-butter rot-l">SHHH…</div>
              <h2 className="doodle-h2">{opp?.name ?? 'Your rival'} is picking a word</h2>
              <p className="doodle-p">Eyes on the timer. Hints unlock once the drawing starts.</p>
              <div className="wait-dots">
                <i />
                <i />
                <i />
              </div>
              <div className="choose-timer choose-timer-wide">
                <div className="bar">
                  <i style={{ width: `${frac * 100}%` }} />
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  /* --------------------------- DRAW / REVEAL --------------------------- */
  const result = game.result;
  const solved = Boolean(result?.solved);
  const pointsFor = (slot: 1 | 2): number => {
    if (!result) return 0;
    if (slot === result.guesserSlot) return result.guesserPoints;
    if (slot === result.drawerSlot) return result.drawerPoints;
    return 0;
  };
  const revealedWord = game.phase === 'reveal' && result ? result.word.toUpperCase() : null;

  return (
    <div className="screen game-screen doodle-screen">
      {header}
      <main className="doodle-main">
        <div className="doodle-topline">
          {isDrawer ? (
            <div className="draw-prompt">
              <span className="word-chip">{revealedWord ?? (game.word ?? '').toUpperCase()}</span>
              <span className="cat-chip">{game.category ?? ''}</span>
            </div>
          ) : (
            <div className="guess-prompt">
              <span className="mono-label">GUESS THE {game.category?.toUpperCase() ?? 'WORD'}</span>
              <span className="hint-pattern">{revealedWord ?? game.hintPattern ?? ''}</span>
            </div>
          )}
          <div className={`doodle-timer ${game.phase === 'draw' && remaining < 7000 ? 'is-low' : ''}`}>
            <span className="timer-num">
              {game.phase === 'reveal' ? '✓' : Math.max(0, Math.ceil(remaining / 1000))}
            </span>
            {game.phase !== 'reveal' && <span className="timer-s">s</span>}
            <div className="mini-bar">
              <i style={{ width: `${(game.phase === 'reveal' ? 0 : frac) * 100}%` }} />
            </div>
          </div>
        </div>

        <div className="canvas-card">
          <DrawingBoard
            isDrawer={isDrawer}
            roundKey={`${game.round}`}
            disabled={game.phase !== 'draw'}
            color={color}
            size={size}
          />

          {game.phase === 'draw' && game.guesses.length > 0 && (
            <div className="guess-feed" aria-live="polite">
              {game.guesses.slice(-2).map((b, i) => {
                const p = room.players.find((pl) => pl.slot === b.slot);
                return (
                  <motion.div
                    key={`${b.slot}-${b.text}-${i}`}
                    className={`guess-bubble gb-p${b.slot}`}
                    initial={{ opacity: 0, y: 6, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                  >
                    <span className="gb-avatar">{p?.icon}</span>
                    <span className="gb-name">{p?.name}:</span> {b.text}
                  </motion.div>
                );
              })}
            </div>
          )}

          {game.phase === 'reveal' && result && (
            <div className="reveal-overlay">
              <motion.div
                className={`reveal-card ${solved ? 'is-solved' : 'is-missed'}`}
                initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
                animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 20 }}
              >
                <span className={`sticker rot-l ${solved ? 'sticker-acid' : 'sticker-coral'}`}>
                  {solved ? 'SOLVED!' : 'TIME’S UP!'}
                </span>
                <div className="reveal-word">{result.word.toUpperCase()}</div>
                {solved ? (
                  <div className="reveal-pts">
                    {p1 && (
                      <span className="pts-chip pts-p1">
                        {p1.icon} {p1.name} +{pointsFor(1)}
                      </span>
                    )}
                    {p2 && (
                      <span className="pts-chip pts-p2">
                        {p2.icon} {p2.name} +{pointsFor(2)}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="reveal-missed">Nobody nailed it. Shake it off.</p>
                )}
              </motion.div>
            </div>
          )}
        </div>

        {game.phase === 'draw' ? (
          isDrawer ? (
            <div className="draw-toolbar" role="toolbar" aria-label="Drawing tools">
              <div className="tool-row">
                {PALETTE.map((c) => (
                  <button
                    key={c.color}
                    type="button"
                    className={`swatch ${color === c.color ? 'is-active' : ''} ${c.name === 'Eraser' ? 'swatch-eraser' : ''}`}
                    style={{ background: c.color }}
                    aria-label={c.name}
                    aria-pressed={color === c.color}
                    onClick={() => {
                      setColor(c.color);
                      sfx.tap();
                      haptics.tap();
                    }}
                  />
                ))}
                <span className="tool-divider" />
                {SIZES.map((s) => (
                  <button
                    key={s.size}
                    type="button"
                    className={`size-btn ${size === s.size ? 'is-active' : ''}`}
                    aria-label={s.name}
                    aria-pressed={size === s.size}
                    onClick={() => {
                      setSize(s.size);
                      sfx.tap();
                      haptics.tap();
                    }}
                  >
                    <i style={{ width: Math.max(5, s.size * 0.85), height: Math.max(5, s.size * 0.85) }} />
                  </button>
                ))}
              </div>
              <div className="tool-row tool-row-actions">
                <button type="button" className="tool-btn" onClick={undo}>
                  ↶ UNDO
                </button>
                <button type="button" className="tool-btn" onClick={clear}>
                  CLEAR
                </button>
              </div>
            </div>
          ) : (
            <form className="guess-form" onSubmit={submitGuess}>
              <input
                ref={inputRef}
                className="guess-input"
                value={guessText}
                onChange={(e) => setGuessText(e.target.value)}
                placeholder="Type your guess…"
                maxLength={32}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="send"
                aria-label="Your guess"
              />
              <button type="submit" className="btn btn-coral guess-send" disabled={!guessText.trim()}>
                GUESS
              </button>
            </form>
          )
        ) : (
          <div className="doodle-next-hint">Next round starting…</div>
        )}
      </main>
    </div>
  );
}
