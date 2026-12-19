import { useState } from 'react';
import { motion } from 'framer-motion';
import { ICON_CHOICES, NAME_MAX_LENGTH, formatRoomCode } from '@shared/index';
import type { Profile } from '../lib/storage';
import { clearRoomFromUrl, loadProfile, roomCodeFromUrl, saveProfile } from '../lib/storage';
import { Logo } from '../components/Logo';
import { SettingsMenu } from '../components/SettingsMenu';
import { haptics } from '../lib/haptics';
import { sfx } from '../lib/sound';

interface LandingProps {
  connected: boolean;
  onCreate: (profile: Profile) => void;
  onJoin: (code: string, profile: Profile) => void;
  onSolo: (profile: Profile) => void;
}

const MARQUEE =
  'QUIZ CLASH ✦ DOODLE DASH ✦ TAP BATTLE ✦ QUICK DRAW ✦ MIND MATCH ✦ COLOR ECHO ✦ GRID GRAB ✦ SHOWDOWN ✦ TANK TUSSLE ✦ FOWL PLAY ✦ BUBBLE BREAKER ✦ MERGE UP ✦ MEMORY MATCH ✦ DROP FOUR ✦ SOLO ARCADE ✦ TALK TRASH ✦ RUN IT BACK ✦ ';

export function Landing({ connected, onCreate, onJoin, onSolo }: LandingProps) {
  const [profile] = useState(() => loadProfile());
  const [name, setName] = useState(profile.name);
  const [icon, setIcon] = useState(profile.icon);
  const [invitedCode] = useState(() => roomCodeFromUrl());
  const [code, setCode] = useState(invitedCode);
  const [error, setError] = useState<string | null>(null);

  const validate = (): Profile | null => {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setError('Pick a name first — the trash talk needs a target.');
      return null;
    }
    const next = { name: clean.slice(0, NAME_MAX_LENGTH), icon };
    saveProfile(next);
    return next;
  };

  const handleCreate = () => {
    if (!connected) {
      setError('Still connecting — give it one second.');
      return;
    }
    const p = validate();
    if (!p) return;
    sfx.select();
    haptics.select();
    clearRoomFromUrl();
    onCreate(p);
  };

  const handleSolo = () => {
    if (!connected) {
      setError('Still connecting — give it one second.');
      return;
    }
    const p = validate();
    if (!p) return;
    sfx.select();
    haptics.select();
    clearRoomFromUrl();
    onSolo(p);
  };

  const handleJoin = () => {
    if (!connected) {
      setError('Still connecting — give it one second.');
      return;
    }
    const p = validate();
    if (!p) return;
    const cleanCode = formatRoomCode(code).slice(0, 4);
    if (cleanCode.length !== 4) {
      setError('Room codes are 4 characters. Check the invite link or ask your rival.');
      return;
    }
    sfx.select();
    haptics.select();
    clearRoomFromUrl();
    onJoin(cleanCode, p);
  };

  return (
    <div className="screen landing-screen">
      <header className="topbar">
        <Logo />
        <SettingsMenu />
      </header>

      <main className="landing-main">
        <section className="hero">
          <div className="sticker sticker-acid rot-l">📱 2 PHONES · 1 WINNER</div>
          <h1 className="hero-title">
            <span className="hero-line">TWO PHONES.</span>
            <span className="hero-line">
              <span className="hl-pill">ONE</span> <span className="hl-swipe">WINNER.</span>
            </span>
          </h1>
          <p className="hero-sub">
            Fourteen party games for two phones — or solo vs CPU. Share a link, lock in, talk trash.
          </p>
          <div className="hero-games" aria-hidden="true">
            <span className="hero-game hg-coral">🧠 Trivia</span>
            <span className="hero-game hg-butter">✏️ Draw</span>
            <span className="hero-game hg-pink">⚡ Tap</span>
            <span className="hero-game hg-lime">💣 Tank</span>
            <span className="hero-game hg-sky">🌈 Echo</span>
            <span className="hero-game hg-butter">🔢 Merge</span>
            <span className="hero-game hg-violet">🎴 Memory</span>
            <span className="hero-game hg-lime">🫧 Bubble</span>
          </div>
        </section>

        <motion.section
          className="entry-card"
          animate={error ? { x: [0, -7, 7, -5, 5, 0] } : { x: 0 }}
          transition={{ duration: 0.32 }}
        >
          {invitedCode && !error && (
            <div className="invite-banner">
              You’re invited to room <b>{invitedCode}</b> — pick a name and hop in.
            </div>
          )}
          <label className="field-label" htmlFor="player-name">
            YOUR RIVAL NAME
          </label>
          <input
            id="player-name"
            className="text-input"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate();
            }}
            placeholder="e.g. Alex"
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="done"
          />

          <div className="field-label field-label-row">
            <span>PICK YOUR ICON</span>
            <span className="field-hint">Tap to switch</span>
          </div>
          <div className="icon-grid" role="radiogroup" aria-label="Pick your icon">
            {ICON_CHOICES.map((emoji) => {
              const active = icon === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Icon ${emoji}`}
                  className={`icon-pick ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setIcon(emoji);
                    haptics.tap();
                    sfx.tap();
                  }}
                >
                  {emoji}
                </button>
              );
            })}
          </div>

          <button type="button" className="btn btn-coral btn-lg btn-block" onClick={handleCreate}>
            START A ROOM <span className="btn-arrow">→</span>
          </button>

          <button type="button" className="btn btn-solo btn-lg btn-block" data-solo-button onClick={handleSolo}>
            <span className="btn-solo-glyph" aria-hidden="true">
              🎮
            </span>
            PLAY SOLO
            <span className="btn-solo-note">no rival needed</span>
            <span className="btn-arrow">→</span>
          </button>

          <div className="or-row">
            <span>or join with a code</span>
          </div>

          <div className="join-row">
            <input
              className="code-input"
              value={code}
              onChange={(e) => {
                setCode(formatRoomCode(e.target.value).slice(0, 4));
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleJoin();
              }}
              placeholder="CODE"
              maxLength={4}
              aria-label="Room code"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            <button type="button" className="btn btn-cyan btn-lg join-btn" onClick={handleJoin}>
              JOIN
            </button>
          </div>

          <div className="form-error-slot">
            {error && (
              <motion.p
                className="form-error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
              >
                {error}
              </motion.p>
            )}
          </div>
        </motion.section>
      </main>

      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">
          <span>{MARQUEE}</span>
          <span>{MARQUEE}</span>
        </div>
      </div>
    </div>
  );
}
