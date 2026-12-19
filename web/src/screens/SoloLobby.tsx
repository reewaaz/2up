import { motion } from 'framer-motion';
import { GAME_BY_ID, SOLO_GAMES, isCpuSoloGame, type GameId, type PublicRoom } from '@shared/index';
import { Logo } from '../components/Logo';
import { SettingsMenu } from '../components/SettingsMenu';
import { loadSoloBest } from '../lib/soloBest';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';

interface SoloLobbyProps {
  room: PublicRoom;
  onSetGame: (gameId: GameId) => void;
  onStart: () => void;
  onLeave: () => void;
}

export function SoloLobby({ room, onSetGame, onStart, onLeave }: SoloLobbyProps) {
  const you = room.players.find((p) => p.slot === 1);
  const selected = room.gameId;
  const selectedMeta = selected ? GAME_BY_ID[selected] : null;

  return (
    <div className="screen solo-lobby-screen">
      <header className="topbar">
        <Logo />
        <div className="topbar-right">
          <span className="solo-top-chip">SOLO</span>
          <SettingsMenu />
        </div>
      </header>

      <main className="solo-main">
        <section className="solo-hero">
          <div className="solo-hero-avatar avatar av-p1">{you?.icon ?? '👾'}</div>
          <div className="solo-hero-text">
            <span className="field-label">SOLO ARCADE</span>
            <h1 className="solo-hero-title">{you?.name ?? 'Player'} <span>vs. the board.</span></h1>
            <p className="solo-hero-sub">No sign-up, no waiting. Beat the CPU or chase a best score.</p>
          </div>
        </section>

        {/* Primary action stays above the scrolling game list so browser bottom bars can't hide it. */}
        <section className="solo-cta">
          <button
            type="button"
            className="btn btn-lg btn-block btn-acid"
            data-solo-play
            disabled={!selectedMeta}
            onClick={() => {
              if (!selectedMeta) return;
              sfx.select();
              haptics.select();
              onStart();
            }}
          >
            {selectedMeta ? `PLAY ${selectedMeta.title.toUpperCase()} ` : 'PICK A GAME '}
            <span className="btn-arrow">→</span>
          </button>
          <button type="button" className="text-link solo-leave" onClick={onLeave}>
            ← Back to home
          </button>
        </section>

        <section className="solo-picker">
          <div className="section-head">
            <h2>PICK YOUR SOLO RUN</h2>
            <span className="section-hint">{SOLO_GAMES.length} solo-ready games</span>
          </div>
          <div className="solo-grid">
            {SOLO_GAMES.map((g) => {
              const active = selected === g.id;
              const best = loadSoloBest(g.id);
              return (
                <motion.button
                  key={g.id}
                  type="button"
                  data-solo-card={g.id}
                  className={`solo-card ${active ? 'is-selected' : ''}`}
                  style={{ background: g.tint }}
                  aria-pressed={active}
                  whileTap={{ scale: 0.975 }}
                  onClick={() => {
                    if (active) return;
                    sfx.select();
                    haptics.select();
                    onSetGame(g.id);
                  }}
                >
                  <span className="solo-card-icon" style={{ background: g.accent }}>
                    {g.icon}
                  </span>
                  <span className="solo-card-info">
                    <span className="solo-card-title">{g.title}</span>
                    <span className="solo-card-tag">{g.tag}</span>
                    <span className="solo-card-blurb">{g.blurb}</span>
                  </span>
                  <span className="solo-card-side">
                    {isCpuSoloGame(g.id) ? (
                      <span className="solo-best-chip solo-cpu-chip">🤖 VS CPU</span>
                    ) : best > 0 ? (
                      <span className="solo-best-chip">
                        BEST <b>{best}</b>
                      </span>
                    ) : g.id === 'sling' ? (
                      <span className="solo-best-chip">3-MAP RUN</span>
                    ) : null}
                    <span className={`solo-card-check ${active ? 'is-on' : ''}`} aria-hidden="true">
                      {active ? '✓' : '→'}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
