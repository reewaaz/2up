import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  RPS_REVEAL_MS,
  RPS_ROUND_MS,
  RPS_TARGET_WINS,
  type PublicRoom,
  type PublicRpsState,
  type RpsChoice,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const HANDS: Array<{ id: RpsChoice; emoji: string; label: string; color: string }> = [
  { id: 'rock', emoji: '✊', label: 'ROCK', color: 'coral' },
  { id: 'paper', emoji: '✋', label: 'PAPER', color: 'cyan' },
  { id: 'scissors', emoji: '✌️', label: 'SCISSORS', color: 'butter' },
];
const HAND_BY_ID: Record<RpsChoice, (typeof HANDS)[number]> = {
  rock: HANDS[0],
  paper: HANDS[1],
  scissors: HANDS[2],
};

export function Showdown({ room, game }: { room: PublicRoom; game: PublicRpsState }) {
  const youSlot = room.youSlot;
  const youIdx = youSlot - 1;
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const opp = room.players.find((p) => p.slot !== youSlot);
  const remaining = useRemaining(game.remainingMs, `${game.roundNumber}-${game.phase}`);
  const total = game.phase === 'choose' ? RPS_ROUND_MS : RPS_REVEAL_MS;
  const frac = Math.max(0, Math.min(1, remaining / total));
  const [pending, setPending] = useState<RpsChoice | null>(null);
  const prevPhase = useRef<string>('');
  const revealHandled = useRef('');

  useEffect(() => {
    setPending(null);
  }, [game.roundNumber, game.phase]);

  useEffect(() => {
    if (prevPhase.current === game.phase) return;
    prevPhase.current = game.phase;
    if (game.phase === 'reveal' && game.result) {
      const key = `${game.roundNumber}-${game.result.winnerSlot ?? 'tie'}-${game.roundsWon.join('-')}`;
      if (revealHandled.current === key) return;
      revealHandled.current = key;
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
  }, [game.phase, game.result, game.roundNumber, game.roundsWon, youSlot]);

  const yourChoice = game.yourChoice ?? pending;
  const locked = yourChoice !== null;

  const pick = (choice: RpsChoice) => {
    if (game.phase !== 'choose' || locked) return;
    setPending(choice);
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'rps:pick', choice });
  };

  const result = game.phase === 'reveal' ? game.result : null;
  const p1Hand = result?.choices[0] ?? null;
  const p2Hand = result?.choices[1] ?? null;
  const winnerSlot = result?.winnerSlot ?? null;
  const tie = Boolean(result?.tie);
  const youWon = winnerSlot === youSlot;
  const winnerName = winnerSlot ? room.players.find((p) => p.slot === winnerSlot)?.name ?? 'RIVAL' : '';

  let outcomeNote = '';
  if (result) {
    if (tie) {
      outcomeNote =
        p1Hand && p2Hand
          ? `Both threw ${HAND_BY_ID[p1Hand].label.toLowerCase()}. Nobody scores.`
          : 'Nobody threw a hand in time. Replay!';
    } else if (winnerSlot) {
      const wHand = winnerSlot === 1 ? p1Hand : p2Hand;
      const lHand = winnerSlot === 1 ? p2Hand : p1Hand;
      if (wHand && lHand) {
        outcomeNote = `${HAND_BY_ID[wHand].label} beats ${HAND_BY_ID[lHand].label.toLowerCase()}.`;
      } else {
        const loserName = room.players.find((p) => p.slot !== winnerSlot)?.name ?? 'Rival';
        outcomeNote = `${loserName} ran out of time — free round.`;
      }
    }
  }

  return (
    <div className={`screen game-screen rps-screen rps-phase-${game.phase}`}>
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={game.roundsWon}
        centerTop={`ROUND ${game.roundNumber}`}
        centerBottom={
          <div className="mini-bar">
            <i style={{ width: `${frac * 100}%` }} />
          </div>
        }
      />

      <main className="rps-main">
        {game.phase === 'choose' && (
          <>
            <div className="rps-head">
              <span className="sticker sticker-butter rot-l">✊ ROCK · ✋ PAPER · ✌️ SCISSORS</span>
              <h2 className="rps-title">SHOW YOUR HAND.</h2>
              <p className="rps-sub">
                First to {RPS_TARGET_WINS} rounds takes the match. Pick once, no take-backs.
              </p>
            </div>

            <div className="rps-hands">
              {HANDS.map((h, i) => {
                const mine = yourChoice === h.id;
                return (
                  <motion.button
                    key={h.id}
                    type="button"
                    data-hand={h.id}
                    className={`rps-hand rps-hand-${h.color} ${mine ? 'is-picked' : ''} ${locked && !mine ? 'is-notpicked' : ''}`}
                    onClick={() => pick(h.id)}
                    disabled={locked}
                    initial={{ opacity: 0, y: 22, rotate: i === 0 ? -3 : i === 2 ? 3 : 0 }}
                    animate={{ opacity: 1, y: 0, rotate: i === 0 ? -2 : i === 2 ? 2 : 0 }}
                    transition={{ delay: i * 0.06, type: 'spring', stiffness: 320, damping: 20 }}
                    whileTap={!locked ? { scale: 0.94 } : undefined}
                  >
                    <span className="rps-emoji">{h.emoji}</span>
                    <span className="rps-hand-label">{h.label}</span>
                    {mine && <span className="rps-picked-tag">LOCKED</span>}
                  </motion.button>
                );
              })}
            </div>

            <div className="rps-status">
              <span className={`rps-status-chip ${locked ? 'is-ready' : ''}`}>
                {locked ? 'LOCKED IN' : 'CHOOSE YOUR HAND'}
              </span>
              <span className="rps-status-opp">
                {game.answered[1 - youIdx]
                  ? `${opp?.name ?? 'Rival'} is locked in`
                  : `${opp?.name ?? 'Rival'} is choosing…`}
              </span>
            </div>

            <div className="rps-pips">
              <span className="rps-pips-side">
                <span className="rps-pips-av av-p1">{p1?.icon}</span>
                {[0, 1, 2].map((n) => (
                  <i key={n} className={`rps-pip ${game.roundsWon[0] > n ? 'is-on' : ''}`} />
                ))}
              </span>
              <span className="rps-pips-mid">FIRST TO {RPS_TARGET_WINS}</span>
              <span className="rps-pips-side rps-pips-right">
                {[0, 1, 2].map((n) => (
                  <i key={n} className={`rps-pip rps-pip-p2 ${game.roundsWon[1] > n ? 'is-on' : ''}`} />
                ))}
                <span className="rps-pips-av av-p2">{p2?.icon}</span>
              </span>
            </div>
          </>
        )}

        {game.phase === 'reveal' && result && (
          <div className={`rps-arena ${tie ? 'is-tie' : youWon ? 'is-win' : 'is-lose'}`}>
            <div className="rps-faceoff">
              {([1, 2] as const).map((slot) => {
                const hand = slot === 1 ? p1Hand : p2Hand;
                const meta = hand ? HAND_BY_ID[hand] : null;
                const player = slot === 1 ? p1 : p2;
                const isWinner = winnerSlot === slot;
                const isYou = slot === youSlot;
                return (
                  <div
                    key={slot}
                    className={`rps-fighter rps-fighter-p${slot} ${isWinner ? 'is-winner' : ''} ${
                      winnerSlot !== null && !isWinner ? 'is-loser' : ''
                    }`}
                  >
                    <motion.div
                      key={`${game.roundNumber}-${slot}-${hand ?? 'none'}`}
                      className={`rps-fight-hand rps-fight-hand-${slot}`}
                      initial={{ y: -70, scale: 0.5, rotate: slot === 1 ? -22 : 22, opacity: 0 }}
                      animate={{ y: 0, scale: 1, rotate: slot === 1 ? -6 : 6, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 17 }}
                    >
                      <span className="rps-fight-emoji">{meta ? meta.emoji : '❔'}</span>
                      {isWinner && <span className="rps-crown">👑</span>}
                    </motion.div>
                    <div className="rps-fighter-name">
                      {isYou && <span className="rps-you-tag">YOU</span>} {player?.name}
                    </div>
                    <div className="rps-fighter-hand-name">{meta ? meta.label : 'NO PICK'}</div>
                  </div>
                );
              })}
              <div className="rps-vs">VS</div>
            </div>

            <motion.div
              className="rps-outcome"
              initial={{ scale: 0.7, y: 16, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20, delay: 0.08 }}
            >
              <span className={`sticker rot-l ${tie ? 'sticker-violet' : youWon ? 'sticker-acid' : 'sticker-cream'}`}>
                {tie ? 'DEAD EVEN' : youWon ? 'ROUND YOURS' : 'ROUND LOST'}
              </span>
              <h2 className="rps-outcome-title">
                {tie ? 'TIE — RUN IT BACK!' : youWon ? 'YOU TAKE IT!' : `${winnerName} TAKES IT`}
              </h2>
              <p className="rps-outcome-note">{outcomeNote}</p>
              <p className="rps-outcome-score">
                Rounds {game.roundsWon[0]} — {game.roundsWon[1]}
              </p>
            </motion.div>
          </div>
        )}
      </main>
    </div>
  );
}
