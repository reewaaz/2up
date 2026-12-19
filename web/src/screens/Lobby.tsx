import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { GAMES, type GameId, type PublicPlayer, type PublicRoom } from '@shared/index';
import { Logo } from '../components/Logo';
import { SettingsMenu } from '../components/SettingsMenu';
import { haptics } from '../lib/haptics';
import { sfx } from '../lib/sound';

interface LobbyProps {
  room: PublicRoom;
  onSetGame: (gameId: GameId) => void;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
  notify: (message: string) => void;
}

function PlayerSlot({
  player,
  slot,
  isYou,
  isHost,
}: {
  player?: PublicPlayer;
  slot: 1 | 2;
  isYou: boolean;
  isHost: boolean;
}) {
  if (!player) return null;
  return (
    <motion.div
      className={`player-card player-card-p${slot} ${isYou ? 'is-you' : ''} ${!player.connected ? 'is-offline' : ''}`}
      initial={{ opacity: 0, y: 12, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 22 }}
    >
      <div className={`avatar av-p${slot}`}>{player.icon}</div>
      <div className="player-name">{player.name}</div>
      <div className="player-tags">
        {isHost && <span className="mini-tag tag-host">HOST</span>}
        {isYou && <span className="mini-tag tag-you">YOU</span>}
        {player.ready && <span className="mini-tag tag-ready">READY</span>}
      </div>
      <div className="player-status">
        {!player.connected ? 'RECONNECTING…' : isYou ? 'THAT’S YOU' : player.ready ? 'LOCKED IN' : 'READY TO RUMBLE'}
      </div>
    </motion.div>
  );
}

export function Lobby({ room, onSetGame, onReady, onLeave, notify }: LobbyProps) {
  const you = room.players.find((p) => p.slot === room.youSlot);
  const opponent = room.players.find((p) => p.slot !== room.youSlot);
  const p1 = room.players.find((p) => p.slot === 1);
  const p2 = room.players.find((p) => p.slot === 2);
  const isHost = room.hostSlot === room.youSlot;
  const both = Boolean(p1 && p2);
  const selected = room.gameId;
  const ready = Boolean(you?.ready);
  const joinUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;

  const copyText = async (text: string, okMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(okMessage);
    } catch {
      notify('Couldn’t copy automatically — long-press the link to copy it.');
    }
  };

  const handleShare = async () => {
    sfx.select();
    haptics.select();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: '2UP — Two phones. One winner.',
          text: `Join my room ${room.code} on 2UP. Bring your A-game.`,
          url: joinUrl,
        });
        return;
      } catch (err) {
        if ((err as DOMException | undefined)?.name === 'AbortError') return;
      }
    }
    await copyText(joinUrl, 'Link copied — send it to your rival!');
  };

  const canReady = both && Boolean(selected) && Boolean(opponent?.connected);
  const hasSeries = room.series[0] + room.series[1] > 0;

  const pickRandomGame = () => {
    if (!isHost) return;
    const pool = GAMES.filter((g) => g.id !== selected);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? GAMES[0];
    sfx.select();
    haptics.select();
    onSetGame(pick.id);
  };

  let hint: string | null = null;
  if (!both) hint = 'Waiting for your rival to join — share the code above.';
  else if (!selected) hint = isHost ? 'Pick a game above to unlock lock-in.' : 'Waiting for the host to pick a game.';
  else if (ready) hint = opponent?.ready ? 'Both locked in — starting…' : `Waiting for ${opponent?.name ?? 'your rival'} to lock in.`;
  else if (opponent?.ready) hint = `${opponent.name} is locked in and waiting on you.`;

  return (
    <div className="screen lobby-screen">
      <header className="topbar">
        <Logo />
        <div className="topbar-right">
          <span className="room-chip">ROOM {room.code}</span>
          <SettingsMenu />
        </div>
      </header>

      <main className="lobby-main">
        <section className="lobby-head">
          <div>
            <div className="field-label">ROOM CODE</div>
            <div className="room-code-big">{room.code}</div>
            {hasSeries && (
              <div className="series-line">
                SERIES · {p1?.name ?? 'P1'} {room.series[0]} — {room.series[1]} {p2?.name ?? 'P2'}
              </div>
            )}
          </div>
          <div className="lobby-head-actions">
            <button
              type="button"
              className="btn btn-sm btn-cream"
              onClick={() => {
                sfx.select();
                haptics.select();
                void copyText(joinUrl, 'Link copied — send it to your rival!');
              }}
            >
              COPY LINK
            </button>
            <button
              type="button"
              className="btn btn-sm btn-cream"
              onClick={() => void handleShare()}
            >
              SHARE
            </button>
          </div>
        </section>

        <section className="matchup" aria-label="Matchup">
          {p1 ? (
            <PlayerSlot player={p1} slot={1} isYou={room.youSlot === 1} isHost={room.hostSlot === 1} />
          ) : opponent ? (
            <motion.div className="player-card player-card-empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className="qr-mini">
                <QRCodeSVG value={joinUrl} size={94} bgColor="#FFFDF8" fgColor="#14101C" level="M" />
              </div>
              <div className="empty-title">SCAN TO JOIN</div>
              <div className="player-status">ROOM {room.code}</div>
            </motion.div>
          ) : null}
          <div className="vs-badge" aria-hidden="true">
            VS
          </div>
          {p2 ? (
            <PlayerSlot player={p2} slot={2} isYou={room.youSlot === 2} isHost={room.hostSlot === 2} />
          ) : (
            <motion.div
              className="player-card player-card-empty"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <div className="qr-mini">
                <QRCodeSVG value={joinUrl} size={94} bgColor="#FFFDF8" fgColor="#14101C" level="M" />
              </div>
              <div className="empty-title">SCAN TO JOIN</div>
              <div className="player-status">ROOM {room.code}</div>
            </motion.div>
          )}
        </section>

        <section className="picker">
          <div className="section-head">
            <h2>PICK YOUR POISON</h2>
            {isHost ? (
              <button type="button" className="random-btn" onClick={pickRandomGame}>
                🎲 SURPRISE ME
              </button>
            ) : (
              <span className="section-hint">{`${opponent?.name ?? 'Host'} picks from ${GAMES.length} games`}</span>
            )}
          </div>
          <div className="game-grid">
            {GAMES.map((g) => {
              const active = selected === g.id;
              return (
                <motion.button
                  key={g.id}
                  type="button"
                  data-game-id={g.id}
                  className={`game-card ${active ? 'is-selected' : ''} ${!isHost ? 'is-locked' : ''}`}
                  style={{ background: g.tint }}
                  onClick={() => {
                    if (!isHost || active) return;
                    sfx.select();
                    haptics.select();
                    onSetGame(g.id);
                  }}
                  disabled={!isHost}
                  aria-pressed={active}
                  whileTap={isHost ? { scale: 0.96 } : undefined}
                >
                  <div className="game-card-top">
                    <span className="game-icon" style={{ background: g.accent }}>
                      {g.icon}
                    </span>
                    <span className="game-card-badges">
                      {g.solo && (
                        <span className="game-solo-chip" title="Also playable solo">
                          1P
                        </span>
                      )}
                      {active && (
                        <motion.span
                          className="check-badge"
                          initial={{ scale: 0, rotate: -40 }}
                          animate={{ scale: 1, rotate: 0 }}
                          transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                        >
                          ✓
                        </motion.span>
                      )}
                    </span>
                  </div>
                  <div className="game-title">{g.title}</div>
                  <div className="game-tag">{g.tag}</div>
                  <div className="game-blurb">{g.blurb}</div>
                </motion.button>
              );
            })}
          </div>
        </section>

        <section className="lockin">
          {hint && <p className="lockin-hint">{hint}</p>}
          <button
            type="button"
            className={`btn btn-lg btn-block btn-lock ${ready ? 'is-ready' : 'btn-acid'}`}
            disabled={!canReady}
            onClick={() => {
              if (!canReady) return;
              sfx.select();
              haptics.select();
              onReady(!ready);
            }}
          >
            {ready ? (
              <>
                LOCKED IN <span className="lockin-wait">· {opponent?.ready ? 'STARTING…' : `WAITING FOR ${(opponent?.name ?? 'RIVAL').toUpperCase()}`}</span>
              </>
            ) : (
              <>
                LOCK IN <span className="btn-arrow">→</span>
              </>
            )}
          </button>
          <button type="button" className="text-link lobby-leave" onClick={onLeave}>
            ← Leave room
          </button>
        </section>
      </main>
    </div>
  );
}
