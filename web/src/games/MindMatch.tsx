import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { MIND_REVEAL_MS, MIND_ROUND_MS, type PublicMindState, type PublicRoom } from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const LETTERS = ['A', 'B', 'C', 'D'];

export function MindMatch({ room, game }: { room: PublicRoom; game: PublicMindState }) {
  const youSlot = room.youSlot;
  const youIdx = youSlot - 1;
  const pickerSlot = game.pickerSlot;
  const readerSlot = game.readerSlot;
  const youPick = youSlot === pickerSlot;
  const pickerPlayer = room.players.find((p) => p.slot === pickerSlot);
  const readerPlayer = room.players.find((p) => p.slot === readerSlot);
  const opp = room.players.find((p) => p.slot !== youSlot);
  const remaining = useRemaining(game.remainingMs, `${game.round}-${game.phase}`);
  const total = game.phase === 'question' ? MIND_ROUND_MS : MIND_REVEAL_MS;
  const frac = Math.max(0, Math.min(1, remaining / total));
  const [pending, setPending] = useState<number | null>(null);
  const revealHandled = useRef(-1);

  useEffect(() => {
    setPending(null);
  }, [game.round]);

  useEffect(() => {
    if (game.phase !== 'reveal' || !game.reveal) return;
    if (revealHandled.current === game.round) return;
    revealHandled.current = game.round;
    const r = game.reveal;
    if (r.winnerSlot === null) {
      sfx.tick();
      haptics.tap();
      return;
    }
    if (r.winnerSlot === youSlot) {
      if (youSlot === r.readerSlot) {
        sfx.correct();
        haptics.correct();
      } else {
        sfx.roundWin();
        haptics.roundWin();
      }
      burstConfetti({ big: false });
    } else {
      sfx.wrong();
      haptics.wrong();
    }
  }, [game.phase, game.reveal, game.round, youSlot]);

  const locked = game.yourChoice !== null || pending !== null;
  const displayedChoice = game.phase === 'question' ? (game.yourChoice ?? pending) : null;
  const reveal = game.phase === 'reveal' ? game.reveal : null;

  const answer = (i: number) => {
    if (game.phase !== 'question' || locked) return;
    setPending(i);
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'mind:answer', option: i });
  };

  const roleLine = youPick
    ? game.phase === 'question'
      ? 'Pick your true fave — or lie to fool them.'
      : 'Did they read you?'
    : game.phase === 'question'
      ? `Predict what ${opp?.name ?? 'your rival'} will pick.`
      : `Did you read ${opp?.name ?? 'them'}?`;

  const statusLine = () => {
    if (game.phase === 'question') {
      if (locked) return game.answered[1 - youIdx] ? 'Both locked in…' : `Waiting for ${opp?.name ?? 'rival'}…`;
      return game.answered[1 - youIdx] ? `${opp?.name ?? 'Rival'} locked in` : 'Pick one option';
    }
    if (!reveal) return '';
    if (reveal.pickerChoice === null) return 'No pick — round skipped';
    if (reveal.correct) return `${readerPlayer?.name ?? 'Reader'} read the pick! +${reveal.earned}`;
    return `${pickerPlayer?.name ?? 'Picker'} stayed a mystery! +${reveal.earned}`;
  };

  return (
    <div className="screen game-screen mind-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={game.scores}
        centerTop={`ROUND ${game.round + 1}/${game.totalRounds}`}
        centerBottom={
          <div className="mini-bar">
            <i style={{ width: `${frac * 100}%` }} />
          </div>
        }
      />

      <main className="mind-main">
        <div className="mind-rolebar">
          <span className={`sticker rot-l ${youPick ? 'sticker-coral' : 'sticker-violet'}`}>
            {youPick ? '✏️ YOU PICK' : '🔮 YOU READ'}
          </span>
          <span className="mind-role-hint">{roleLine}</span>
        </div>

        <motion.section
          key={`mind-q-${game.round}`}
          className="mind-prompt-card"
          initial={{ opacity: 0, y: 16, rotate: game.round % 2 === 0 ? -0.6 : 0.6 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 25 }}
        >
          <div className="mind-prompt-tag">{game.prompt.tag}</div>
          <h2 className="mind-prompt-text">{game.prompt.prompt}</h2>
        </motion.section>

        <div className="mind-status-slot">
          <span
            className={`mind-status ${
              reveal ? (reveal.correct ? 'is-read' : reveal.pickerChoice === null ? 'is-skip' : 'is-fooled') : ''
            }`}
          >
            {statusLine()}
          </span>
        </div>

        <div className="mind-grid" role="group" aria-label="Mind Match options">
          {game.prompt.options.map((opt, i) => {
            const isMine = reveal ? (youPick ? reveal.pickerChoice === i : reveal.readerGuess === i) : displayedChoice === i;
            const isPickerTile = reveal?.pickerChoice === i;
            const isReaderTile = reveal?.readerGuess === i;
            const isMatch = Boolean(reveal?.correct) && isPickerTile;
            const isPickWin = Boolean(reveal) && reveal?.correct === false && reveal?.pickerChoice !== null && isPickerTile;
            const isReaderMiss = Boolean(reveal) && reveal?.correct === false && isReaderTile && !isPickerTile;
            const dim = Boolean(reveal) && !isPickerTile && !isReaderTile;
            return (
              <motion.button
                key={`mind-${game.round}-${i}`}
                type="button"
                data-option={i}
                className={`mind-option mind-option-${i} ${!reveal && isMine ? 'is-picked' : ''} ${isMatch ? 'is-match' : ''} ${isPickWin ? 'is-pickwin' : ''} ${isReaderMiss ? 'is-readmiss' : ''} ${dim ? 'is-dim' : ''}`}
                onClick={() => answer(i)}
                disabled={game.phase !== 'question' || locked}
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.04 * i, type: 'spring', stiffness: 330, damping: 24 }}
                whileTap={game.phase === 'question' && !locked ? { scale: 0.96 } : undefined}
              >
                <span className="mind-option-top">
                  <span className="mind-letter">{isMatch ? '✓' : LETTERS[i]}</span>
                  <span className="mind-markers">
                    {isPickerTile && pickerPlayer && (
                      <span className={`mind-marker av-p${pickerPlayer.slot}`}>{pickerPlayer.icon}</span>
                    )}
                    {isReaderTile && readerPlayer && readerPlayer.slot !== pickerPlayer?.slot && (
                      <span className={`mind-marker av-p${readerPlayer.slot}`}>{readerPlayer.icon}</span>
                    )}
                  </span>
                </span>
                <span className="mind-option-text">{opt}</span>
              </motion.button>
            );
          })}
        </div>

        <div className="mind-foot">
          {reveal?.winnerSlot ? (
            <span className={`mind-pts-chip ${reveal.winnerSlot === youSlot ? 'is-you' : ''}`}>
              +{reveal.earned}{' '}
              {reveal.winnerSlot === youSlot
                ? 'YOU'
                : (room.players.find((p) => p.slot === reveal.winnerSlot)?.name ?? 'RIVAL').toUpperCase()}
            </span>
          ) : (
            <span className="mind-foot-note">Reads pay 120 · fooling pays 80</span>
          )}
        </div>
      </main>
    </div>
  );
}
