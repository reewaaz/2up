import { useEffect, useRef } from 'react';
import {
  MEMORY_ICONS,
  type PublicMemoryState,
  type PublicRoom,
  type Slot,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';

export function MemoryMatch({ room, game }: { room: PublicRoom; game: PublicMemoryState }) {
  const solo = room.solo;
  const youSlot = room.youSlot;
  const youIdx = youSlot - 1;
  const oppSlot = (youSlot === 1 ? 2 : 1) as Slot;
  const oppPlayer = room.players.find((p) => p.slot === oppSlot);

  const yourTurn = solo || game.turnSlot === youSlot;
  const cleared = game.matched.every(Boolean);
  const canFlip = game.phase === 'play' && yourTurn && !cleared;
  const revealed = new Set(game.revealed);
  const isReveal = game.phase === 'reveal' && game.revealed.length === 2;
  const revealMatch =
    isReveal && game.cards[game.revealed[0]] >= 0 && game.cards[game.revealed[0]] === game.cards[game.revealed[1]];
  const matchedCount = game.matched.filter(Boolean).length;

  const prevPairs = useRef<[number, number]>([game.pairs[0], game.pairs[1]]);
  const prevCanFlip = useRef(false);

  useEffect(() => {
    const prev = prevPairs.current;
    if (game.pairs[0] === prev[0] && game.pairs[1] === prev[1]) return;
    prevPairs.current = [game.pairs[0], game.pairs[1]];
    if (game.pairs[youIdx] > prev[youIdx]) {
      sfx.correct();
      haptics.correct();
    } else {
      sfx.tick();
      haptics.tap();
    }
  }, [game.pairs, youIdx]);

  useEffect(() => {
    if (canFlip && !prevCanFlip.current) {
      sfx.select();
      haptics.select();
    }
    prevCanFlip.current = canFlip;
  }, [canFlip]);

  const flip = (index: number) => {
    if (!canFlip || game.matched[index]) return;
    sfx.tap();
    haptics.tap();
    socket.emit('game:action', { type: 'memory:flip', index });
  };

  const scores: [number, number] = solo ? [game.pairs[0], 0] : [game.pairs[0], game.pairs[1]];

  let turnLabel: string;
  let turnTone: 'is-you' | 'is-them' | 'is-match' | 'is-miss';
  if (isReveal) {
    turnLabel = revealMatch ? 'MATCH!' : 'MISS…';
    turnTone = revealMatch ? 'is-match' : 'is-miss';
  } else if (solo) {
    turnLabel = 'YOUR TURN';
    turnTone = 'is-you';
  } else if (yourTurn) {
    turnLabel = 'YOUR TURN';
    turnTone = 'is-you';
  } else {
    turnLabel = `${oppPlayer?.name ?? 'RIVAL'}’S TURN`;
    turnTone = 'is-them';
  }

  let helper: string;
  if (isReveal) {
    if (revealMatch) {
      helper = solo ? 'Pair locked in — go again.' : yourTurn ? 'Match! Go again.' : `${oppPlayer?.name ?? 'Rival'} matched it and goes again.`;
    } else {
      helper = solo ? 'Not a pair — remember where those two were.' : yourTurn ? 'No match — turn passes.' : 'No match — your turn next!';
    }
  } else if (solo) {
    helper = 'Flip two cards. Matched pairs stay face-up — clear the board to finish.';
  } else if (yourTurn) {
    helper = 'Your turn — flip two cards. A match keeps the turn.';
  } else {
    helper = `${oppPlayer?.name ?? 'Your rival'} is flipping — remember what you see.`;
  }

  return (
    <div className="screen game-screen memory-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={scores}
        solo={solo}
        centerTop={solo ? `SOLO · ${game.pairs[0]}/${game.totalPairs} PAIRS` : 'MOST PAIRS WINS'}
        centerBottom={<span className={`memory-turn-tag ${turnTone}`}>{turnLabel}</span>}
      />

      <main className="memory-main">
        <div className="memory-meta">
          <span className="memory-chip">
            PAIRS <b>{game.pairs[youIdx]}</b>/{game.totalPairs}
          </span>
          <span className="memory-chip">
            FLIPS <b>{game.flips[youIdx]}</b>
          </span>
          {!solo && (
            <span className="memory-chip memory-chip-opp">
              {oppPlayer?.icon} {game.pairs[oppSlot - 1]} pairs · {game.flips[oppSlot - 1]} flips
            </span>
          )}
        </div>

        <div className="memory-board-wrap">
          <div
            className={`memory-board ${canFlip ? 'is-live' : ''} ${isReveal ? (revealMatch ? 'is-reveal-match' : 'is-reveal-miss') : ''}`}
            data-memory-board
            data-phase={game.phase}
            data-turn={game.turnSlot}
            data-pairs={`${game.pairs[0]},${game.pairs[1]}`}
            data-flips={`${game.flips[0]},${game.flips[1]}`}
            data-matched={matchedCount}
            data-revealed={game.revealed.join(',')}
            role="grid"
            aria-label="Memory Match board"
          >
            {game.cards.map((iconId, i) => {
              const isMatched = game.matched[i];
              const isUp = isMatched || revealed.has(i);
              const icon = iconId >= 0 ? MEMORY_ICONS[iconId] : '';
              return (
                <button
                  key={i}
                  type="button"
                  className={`memory-card ${isUp ? 'is-up' : ''} ${isMatched ? 'is-matched' : ''} ${
                    canFlip && !isMatched ? 'is-playable' : ''
                  }`}
                  data-memory-index={i}
                  data-state={isMatched ? 'matched' : isUp ? 'up' : 'hidden'}
                  data-icon={icon}
                  aria-label={isUp ? `Card ${i + 1}: ${icon}` : `Hidden card ${i + 1}`}
                  disabled={!canFlip || isMatched}
                  onClick={() => flip(i)}
                >
                  <span className="memory-card-inner">
                    <span className="memory-face memory-back" aria-hidden="true">
                      <i>✦</i>
                    </span>
                    <span className="memory-face memory-front" aria-hidden="true">
                      {isUp ? icon : ''}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <p className="memory-helper">{helper}</p>
      </main>
    </div>
  );
}
