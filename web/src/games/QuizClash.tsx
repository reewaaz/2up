import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  QUIZ_QUESTION_MS,
  QUIZ_REVEAL_MS,
  type PublicQuizState,
  type PublicRoom,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const LETTERS = ['A', 'B', 'C', 'D'];

export function QuizClash({ room, game }: { room: PublicRoom; game: PublicQuizState }) {
  const youIdx = room.youSlot - 1;
  const oppIdx = youIdx === 0 ? 1 : 0;
  const opp = room.players.find((p) => p.slot !== room.youSlot);
  const remaining = useRemaining(game.remainingMs, `${game.round}-${game.phase}`);
  const total = game.phase === 'question' ? QUIZ_QUESTION_MS : QUIZ_REVEAL_MS;
  const frac = Math.max(0, Math.min(1, remaining / total));
  const low = game.phase === 'question' && remaining < 3000;
  const answered = game.answered[youIdx];
  const oppAnswered = game.answered[oppIdx];

  const [pending, setPending] = useState<number | null>(null);
  const revealHandled = useRef<number>(-1);

  useEffect(() => {
    setPending(null);
  }, [game.round]);

  useEffect(() => {
    if (game.phase !== 'reveal' || !game.reveal) return;
    if (revealHandled.current === game.round) return;
    revealHandled.current = game.round;
    const mine = game.reveal.results[youIdx];
    if (mine.correct) {
      sfx.correct();
      haptics.correct();
      burstConfetti({ big: false });
    } else {
      sfx.wrong();
      haptics.wrong();
    }
  }, [game.phase, game.reveal, game.round, youIdx]);

  const displayedChoice = game.phase === 'question' ? (game.yourChoice ?? pending) : null;
  const locked = answered || pending !== null;
  const revealed = game.phase === 'reveal' ? game.reveal : null;

  const answer = (index: number) => {
    if (game.phase !== 'question' || locked) return;
    setPending(index);
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'quiz:answer', option: index });
  };

  const renderBanner = () => {
    if (game.phase === 'question') {
      if (answered) {
        return (
          <div className="quiz-banner">
            <span className="qb-chip qb-wait">LOCKED IN</span>
            <span className="qb-note">
              {oppAnswered ? 'Both answers in!' : `Waiting for ${opp?.name ?? 'rival'}…`}
            </span>
          </div>
        );
      }
      if (oppAnswered) {
        return (
          <div className="quiz-banner">
            <span className="qb-chip qb-opp">
              {opp?.icon} {opp?.name} locked in
            </span>
            <span className="qb-note">No pressure.</span>
          </div>
        );
      }
      return (
        <div className="quiz-banner">
          <span className="qb-note">+100 correct · up to +50 speed · +50 on a 3+ streak</span>
        </div>
      );
    }
    if (!revealed) return null;
    const mine = revealed.results[youIdx];
    const theirs = revealed.results[oppIdx];
    return (
      <div className="quiz-banner">
        <span className={`qb-chip ${mine.correct ? 'qb-good' : 'qb-bad'}`}>
          {mine.correct ? `CORRECT +${mine.earned}` : 'MISSED IT'}
        </span>
        {mine.correct && mine.streak >= 3 && <span className="qb-fire">🔥 {mine.streak} in a row</span>}
        <span className="qb-note qb-note-opp">
          {theirs.correct ? `${opp?.name ?? 'Rival'} +${theirs.earned}` : `${opp?.name ?? 'Rival'} missed`}
        </span>
      </div>
    );
  };

  return (
    <div className="screen game-screen quiz-screen">
      <VersusHeader
        players={room.players}
        youSlot={room.youSlot}
        scores={game.scores}
        streak={game.phase === 'reveal' ? game.streaks : undefined}
        centerTop={`Q ${game.round + 1}/${game.totalRounds}`}
        centerBottom={
          <div className={`mini-bar ${low ? 'is-low' : ''}`}>
            <i style={{ width: `${frac * 100}%` }} />
          </div>
        }
      />

      <main className="quiz-main">
        <div className="quiz-banner-slot">{renderBanner()}</div>

        <motion.section
          key={`question-${game.round}`}
          className="question-card"
          initial={{ opacity: 0, y: 16, rotate: game.round % 2 === 0 ? -0.7 : 0.7 }}
          animate={{ opacity: 1, y: 0, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        >
          <div className="q-cat">{game.question.category}</div>
          <h2 className="q-text">{game.question.q}</h2>
        </motion.section>

        <div className="options" role="group" aria-label="Answers">
          {game.question.options.map((opt, i) => {
            const mineNow = displayedChoice === i;
            const mineReveal = revealed ? revealed.results[youIdx].choice : null;
            const oppReveal = revealed ? revealed.results[oppIdx].choice : null;
            const isMine = revealed ? mineReveal === i : mineNow;
            const isCorrect = revealed ? revealed.answer === i : false;
            const isWrongMine = Boolean(revealed) && isMine && !isCorrect;
            const dim = Boolean(revealed) && !isCorrect && !isMine && oppReveal !== i;
            const pickedBy: Array<0 | 1> = revealed
              ? (([0, 1] as const).filter((k) => revealed.results[k].choice === i) as Array<0 | 1>)
              : [];
            const myEarned = revealed && mineReveal === i ? revealed.results[youIdx].earned : 0;

            return (
              <motion.button
                key={`opt-${game.round}-${i}`}
                type="button"
                className={[
                  'option',
                  `option-c${i}`,
                  isMine && !revealed ? 'is-picked' : '',
                  isCorrect ? 'is-correct' : '',
                  isWrongMine ? 'is-wrong' : '',
                  dim ? 'is-dim' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => answer(i)}
                disabled={game.phase !== 'question' || locked}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.04 * i, type: 'spring', stiffness: 340, damping: 24 }}
                whileTap={game.phase === 'question' && !locked ? { scale: 0.97 } : undefined}
              >
                <span className="option-letter">{isCorrect ? '✓' : isWrongMine ? '✕' : LETTERS[i]}</span>
                <span className="option-text">{opt}</span>
                <span className="option-end">
                  {pickedBy.map((k) => {
                    const p = room.players.find((pl) => pl.slot === k + 1);
                    return (
                      <span key={k} className={`pick-dot av-p${k + 1}`}>
                        {p?.icon}
                      </span>
                    );
                  })}
                  {revealed && isMine && myEarned > 0 && <span className="option-earned">+{myEarned}</span>}
                </span>
              </motion.button>
            );
          })}
        </div>
      </main>
    </div>
  );
}
