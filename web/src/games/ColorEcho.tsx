import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ECHO_TARGET_WINS, type PublicEchoState, type PublicRoom } from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const PAD_META = [
  { glyph: '▲', name: 'Coral' },
  { glyph: '●', name: 'Cyan' },
  { glyph: '★', name: 'Butter' },
  { glyph: '◆', name: 'Violet' },
];

const inputMs = (level: number): number => 6000 + 900 * level;

export function ColorEcho({ room, game }: { room: PublicRoom; game: PublicEchoState }) {
  const youIdx = room.youSlot - 1;
  const youFailed = game.failed[youIdx];
  const remaining = useRemaining(game.remainingMs, `${game.phase}-${game.level}-${game.showProgress}-${game.litPad ?? 'x'}`);
  const prevPhase = useRef<string>('');
  const lastLit = useRef<number | null>(null);
  const failSeen = useRef(false);
  const resultHandled = useRef('');
  const pressTimer = useRef<number | null>(null);
  const [pressed, setPressed] = useState<number | null>(null);
  const [litKey, setLitKey] = useState(0);

  // Musical pattern while the sequence plays
  useEffect(() => {
    const lit = game.phase === 'show' ? game.litPad : null;
    if (lit !== null && lastLit.current !== lit) {
      lastLit.current = lit;
      setLitKey((k) => k + 1);
      sfx.pad(lit, true);
    }
    if (lit === null) lastLit.current = null;
  }, [game.phase, game.litPad]);

  // Phase feedback
  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    const from = prevPhase.current;
    prevPhase.current = game.phase;
    if (from === 'show' && game.phase === 'input') {
      sfx.select();
      haptics.select();
    }
    if (game.phase === 'result' && game.result) {
      const key = `${game.result.level}-${game.result.reason}-${game.roundsWon[0]}-${game.roundsWon[1]}-${game.result.winnerSlot ?? 'tie'}`;
      if (resultHandled.current === key) return;
      resultHandled.current = key;
      const res = game.result;
      if (res.winnerSlot === room.youSlot) {
        if (res.reason === 'cleared') {
          sfx.correct();
          haptics.correct();
        } else {
          sfx.roundWin();
          haptics.roundWin();
        }
        burstConfetti({ big: false });
      } else if (res.winnerSlot === null) {
        sfx.tick();
        haptics.tap();
      } else {
        sfx.lose();
        haptics.lose();
      }
    }
  }, [game.phase, game.result, game.roundsWon, room.youSlot]);

  // Wrong-pad buzz
  useEffect(() => {
    if (youFailed && !failSeen.current) {
      failSeen.current = true;
      sfx.wrong();
      haptics.wrong();
    }
    if (!youFailed) failSeen.current = false;
  }, [youFailed]);

  useEffect(
    () => () => {
      if (pressTimer.current) window.clearTimeout(pressTimer.current);
    },
    [],
  );

  const tapPad = (pad: number) => {
    if (game.phase !== 'input' || youFailed || game.result) return;
    setPressed(pad);
    if (pressTimer.current) window.clearTimeout(pressTimer.current);
    pressTimer.current = window.setTimeout(() => setPressed(null), 150);
    sfx.pad(pad, false);
    haptics.tap();
    socket.emit('game:action', { type: 'echo:tap', pad });
  };

  const result = game.phase === 'result' ? game.result : null;
  const winnerPlayer = result?.winnerSlot ? room.players.find((p) => p.slot === result.winnerSlot) : undefined;
  const youWon = result?.winnerSlot === room.youSlot;
  const canTap = game.phase === 'input' && !youFailed && !result;
  const inputFrac = game.phase === 'input' ? Math.max(0, Math.min(1, remaining / inputMs(game.level))) : 0;

  return (
    <div className="screen game-screen echo-screen">
      <VersusHeader
        players={room.players}
        youSlot={room.youSlot}
        scores={game.roundsWon}
        centerTop={`LEVEL ${game.level}`}
        centerBottom={<span className="echo-target">FIRST TO {ECHO_TARGET_WINS}</span>}
      />

      <main className="echo-main">
        <div className="echo-status-row">
          {game.phase === 'show' && (
            <>
              <span className="sticker sticker-butter rot-l">👀 WATCH THE PATTERN</span>
              <span className="echo-steps">
                {Math.min(game.showProgress, game.level)} / {game.level}
              </span>
            </>
          )}
          {game.phase === 'input' && (
            <>
              <span className="sticker sticker-acid rot-l echo-pulse">⚡ REPEAT IT!</span>
              <span className="echo-steps">{game.level} notes</span>
            </>
          )}
          {game.phase === 'result' && <span className="sticker sticker-cream rot-l">ROUND OVER</span>}
        </div>

        <div className="echo-progress">
          {([0, 1] as const).map((i) => {
            const player = room.players.find((p) => p.slot === i + 1);
            const isYou = i === youIdx;
            return (
              <div key={i} className={`echo-progress-side echo-progress-p${i + 1} ${isYou ? 'is-you' : ''}`}>
                <span className="echo-progress-name">
                  <span className={`echo-progress-av av-p${i + 1}`}>{player?.icon}</span>
                  {isYou ? 'YOU' : (player?.name ?? 'RIVAL')}
                  {game.failed[i] && <b className="echo-miss-tag">MISSED</b>}
                </span>
                <div className="echo-dots">
                  {Array.from({ length: game.level }, (_, k) => (
                    <i
                      key={k}
                      className={`echo-dot ${k < game.entered[i] ? 'is-filled' : ''} ${
                        game.failed[i] && k === game.entered[i] ? 'is-miss' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className={`echo-board echo-phase-${game.phase} ${game.phase === 'input' ? 'is-live' : ''}`}>
          {PAD_META.map((meta, i) => {
            const isLit = game.phase === 'show' && game.litPad === i;
            return (
              <button
                key={i}
                type="button"
                data-pad={i}
                className={`echo-pad echo-pad-${i} ${isLit ? 'is-lit' : ''} ${game.phase === 'show' ? 'is-watching' : ''} ${
                  pressed === i ? 'is-pressed' : ''
                } ${canTap ? 'is-tappable' : ''} ${youFailed && game.phase === 'input' ? 'is-out' : ''}`}
                aria-label={`${meta.name} pad`}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  e.preventDefault();
                  tapPad(i);
                }}
                disabled={!canTap}
              >
                {isLit && <span key={`ring-${litKey}`} className="echo-ring" aria-hidden="true" />}
                <span className="echo-glyph">{meta.glyph}</span>
                <span className="echo-pad-name">{meta.name}</span>
              </button>
            );
          })}
        </div>

        {game.phase === 'input' && (
          <div className="echo-input-timer">
            <div className="bar">
              <i
                style={{
                  width: `${inputFrac * 100}%`,
                  background: inputFrac < 0.3 ? 'var(--coral)' : 'var(--ink)',
                }}
              />
            </div>
          </div>
        )}

        {game.phase === 'show' && <p className="echo-helper">Every pad has its own note. Watch the glow, then play it back.</p>}
        {game.phase === 'input' && (
          <p className="echo-helper">
            {youFailed ? 'One wrong note and your echo is out — hope they slip too.' : 'Hit the pads in the same order.'}
          </p>
        )}
        {game.phase === 'result' && <p className="echo-helper">Next level warming up…</p>}

        {result && (
          <div className="echo-result-wrap">
            <motion.div
              className={`echo-result-card ${youWon ? 'is-win' : result.tie ? 'is-tie' : 'is-lose'}`}
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {result.tie ? (
                <>
                  <span className="sticker sticker-violet rot-l">DEAD EVEN</span>
                  <h2 className="echo-result-title">DOUBLE FUMBLE!</h2>
                  <p className="echo-result-note">Same level, same slip. Replaying level {result.level}.</p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${youWon ? 'sticker-acid' : 'sticker-cream'}`}>
                    {youWon
                      ? result.reason === 'cleared'
                        ? 'PATTERN CLEARED!'
                        : 'CLOSER CALL!'
                      : result.reason === 'cleared'
                        ? 'ROUND LOST'
                        : 'SO CLOSE'}
                  </span>
                  <h2 className="echo-result-title">
                    {youWon ? 'YOU TAKE IT!' : `${winnerPlayer?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="echo-result-meta">
                    <span className="echo-result-emoji">{winnerPlayer?.icon}</span>
                    <span>
                      {result.reason === 'cleared'
                        ? `Level ${result.level} sequence nailed.`
                        : `Level ${result.level} — got further before time ran out.`}
                    </span>
                  </div>
                  <p className="echo-result-note">
                    Round wins · {game.roundsWon[0]} — {game.roundsWon[1]}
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
