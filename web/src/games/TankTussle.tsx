import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  TANK_H,
  TANK_TARGET_WINS,
  TANK_TURN_MS,
  TANK_W,
  simulateTankShot,
  terrainHeightAt,
  type PublicRoom,
  type PublicTankState,
  type Slot,
} from '@shared/index';
import { VersusHeader } from '../components/VersusHeader';
import { useRemaining } from '../lib/hooks';
import { socket } from '../lib/socket';
import { sfx } from '../lib/sound';
import { haptics } from '../lib/haptics';
import { burstConfetti } from '../lib/celebrate';

const PULL_MAX_PX = 112;
const AIM_MIN_PX = 10;

const TANK_COLORS: Record<Slot, { main: string; light: string; deep: string }> = {
  1: { main: '#FF4D3D', light: '#FFD7D1', deep: '#C92F22' },
  2: { main: '#18C9FF', light: '#C7F2FF', deep: '#0A88B4' },
};

interface DragState {
  pointerId: number;
  sx: number;
  sy: number;
  dx: number;
  dy: number;
}

interface FlightAnim {
  path: number[];
  flightMs: number;
  startAt: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Slingshot aim: drag opposite to the launch direction (down + away from the foe). */
function aimFromDrag(dx: number, dy: number, slot: Slot): { angle: number; power: number; len: number } {
  const dir = slot === 1 ? 1 : -1;
  const len = Math.hypot(dx, dy);
  const power = clamp(len / PULL_MAX_PX, 0, 1);
  const forward = Math.max(0, -dir * dx);
  const up = Math.max(0, dy);
  const angle = clamp((Math.atan2(up, forward) * 180) / Math.PI, 0, 85);
  return { angle, power, len };
}

function terrainPolygon(terrain: number[]): string {
  const n = terrain.length;
  if (!n) return '';
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * TANK_W;
    pts.push(`${x.toFixed(1)} ${terrain[i].toFixed(1)}`);
  }
  return `M 0 ${TANK_H} L ${pts.join(' L ')} L ${TANK_W} ${TANK_H} Z`;
}

function TankSvg({
  slot,
  x,
  baseY,
  elevation,
}: {
  slot: Slot;
  x: number;
  baseY: number;
  elevation: number;
}) {
  const dir = slot === 1 ? 1 : -1;
  const c = TANK_COLORS[slot];
  const rot = -dir * elevation;
  return (
    <g transform={`translate(${x} ${baseY})`}>
      <ellipse cx={0} cy={2} rx={46} ry={7} fill="rgba(20,16,28,0.18)" />
      {/* track */}
      <rect x={-43} y={-21} width={86} height={21} rx={10.5} fill="#14101C" />
      {[-30, -15, 0, 15, 30].map((wx) => (
        <circle key={wx} cx={wx} cy={-10.5} r={4.6} fill="#3A3048" stroke="#FFF4E6" strokeWidth={1.6} />
      ))}
      {/* hull */}
      <rect x={-36} y={-42} width={72} height={25} rx={11} fill={c.main} stroke="#14101C" strokeWidth={5.5} />
      <path d={`M ${-20} ${-29.5} H ${20}`} stroke={c.light} strokeWidth={4} strokeLinecap="round" opacity={0.9} />
      <circle cx={dir * -24} cy={-29.5} r={5.5} fill="#FFF4E6" stroke="#14101C" strokeWidth={3} />
      {/* turret + barrel */}
      <g transform={`rotate(${rot} 0 -44)`}>
        <line
          x1={0}
          y1={-44}
          x2={dir * 43}
          y2={-44}
          stroke="#14101C"
          strokeWidth={13}
          strokeLinecap="round"
        />
        <line
          x1={dir * 4}
          y1={-44}
          x2={dir * 40}
          y2={-44}
          stroke={c.light}
          strokeWidth={5}
          strokeLinecap="round"
        />
        <rect
          x={dir > 0 ? 37 : -48}
          y={-51}
          width={11}
          height={14}
          rx={3}
          fill="#14101C"
        />
      </g>
      <circle cx={0} cy={-44} r={14.5} fill={c.main} stroke="#14101C" strokeWidth={5} />
      <circle cx={-dir * 4} cy={-47} r={4} fill={c.light} opacity={0.9} />
    </g>
  );
}

function Explosion({ x, y, big }: { x: number; y: number; big: boolean }) {
  const s = big ? 1.25 : 0.8;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} pointerEvents="none">
      <circle className="tank-boom-ring r1" r={30} fill="none" stroke="#FF4D3D" strokeWidth={8} />
      <circle className="tank-boom-ring r2" r={30} fill="none" stroke="#FFF4E6" strokeWidth={5} />
      <circle className="tank-boom-core" r={22} fill="#FFE14D" stroke="#14101C" strokeWidth={5} />
      <path
        className="tank-boom-star"
        d="M 0 -52 L 11 -17 L 48 -18 L 19 6 L 30 42 L 0 21 L -30 42 L -19 6 L -48 -18 L -11 -17 Z"
        fill="#C8FF3D"
        stroke="#14101C"
        strokeWidth={5}
        strokeLinejoin="round"
      />
      <circle className="tank-boom-smoke s1" cx={-26} cy={-24} r={13} fill="#FFF4E6" stroke="#14101C" strokeWidth={4} />
      <circle className="tank-boom-smoke s2" cx={26} cy={-30} r={10} fill="#FFF4E6" stroke="#14101C" strokeWidth={4} />
      <circle className="tank-boom-smoke s3" cx={6} cy={-46} r={9} fill="#FF8A1F" stroke="#14101C" strokeWidth={4} />
    </g>
  );
}

export function TankTussle({ room, game }: { room: PublicRoom; game: PublicTankState }) {
  const youSlot = room.youSlot;
  const oppSlot = (youSlot === 1 ? 2 : 1) as Slot;
  const oppPlayer = room.players.find((p) => p.slot === oppSlot);
  const winnerPlayer = game.roundWinner ? room.players.find((p) => p.slot === game.roundWinner) : undefined;

  const canAim = game.phase === 'aim' && game.turnSlot === youSlot && !game.roundOver;
  const dragRef = useRef<DragState | null>(null);
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  const [flight, setFlight] = useState<FlightAnim | null>(null);
  const [shell, setShell] = useState<{ x: number; y: number } | null>(null);
  const [shaking, setShaking] = useState(false);
  const lastFlightKey = useRef('');
  const lastBoomKey = useRef('');
  const lastRoundKey = useRef('');
  const aimCueKey = useRef('');

  const turnRemaining = useRemaining(
    game.turnRemainingMs,
    `${game.roundIndex}-${game.turnSlot}-${game.phase}-${game.roundsWon[0]}-${game.roundsWon[1]}`,
  );
  const turnFrac = game.phase === 'aim' ? clamp(turnRemaining / TANK_TURN_MS, 0, 1) : 0;
  const roundSeconds = Math.max(0, Math.ceil(game.roundRemainingMs / 1000));

  const aim = drag && canAim ? aimFromDrag(drag.dx, drag.dy, youSlot) : null;

  const preview = useMemo(() => {
    if (!aim || aim.len < 6 || aim.power < 0.02) return null;
    const out = simulateTankShot({
      slot: youSlot,
      angle: aim.angle,
      power: aim.power,
      terrain: game.terrain,
      tanksX: game.tanksX,
      wind: game.wind,
    });
    const points = Math.floor(out.path.length / 2);
    const flightSec = out.flightMs / 1000;
    const wantSec = Math.min(flightSec * 0.46, 0.55);
    const maxStep = Math.min(points - 1, Math.max(4, Math.round(wantSec * 120)));
    const stride = Math.max(3, Math.round(maxStep / 11));
    const dots: { x: number; y: number; late: boolean }[] = [];
    for (let s = stride; s <= maxStep; s += stride) {
      dots.push({ x: out.path[s * 2], y: out.path[s * 2 + 1], late: s > maxStep * 0.7 });
    }
    return dots;
  }, [aim?.angle, aim?.power, aim?.len, youSlot, game.terrain, game.tanksX, game.wind]);

  /* ---------------- Flying shell animation (client-side replay) ---------------- */
  const flightKey =
    game.phase === 'flying' && game.shot
      ? `${game.roundIndex}-${game.shot.slot}-${game.shot.angle.toFixed(2)}-${game.shot.power.toFixed(3)}-${game.shot.flightMs}`
      : '';

  useEffect(() => {
    if (!flightKey || !game.shot) {
      lastFlightKey.current = '';
      setFlight(null);
      return;
    }
    if (lastFlightKey.current === flightKey) return;
    lastFlightKey.current = flightKey;
    const shot = game.shot;
    const out = simulateTankShot({
      slot: shot.slot,
      angle: shot.angle,
      power: shot.power,
      terrain: game.terrain,
      tanksX: game.tanksX,
      wind: game.wind,
    });
    const elapsedServer = clamp(shot.flightMs - game.phaseRemainingMs, 0, shot.flightMs);
    setFlight({
      path: out.path,
      flightMs: shot.flightMs,
      startAt: performance.now() - elapsedServer,
    });
  }, [flightKey]);

  useEffect(() => {
    if (!flight) {
      setShell(null);
      return;
    }
    const points = Math.floor(flight.path.length / 2);
    let raf = 0;
    const step = () => {
      const elapsed = performance.now() - flight.startAt;
      const prog = clamp(elapsed / flight.flightMs, 0, 1);
      const f = prog * (points - 1);
      const i0 = Math.min(points - 1, Math.floor(f));
      const i1 = Math.min(points - 1, i0 + 1);
      const frac = f - i0;
      const x = flight.path[i0 * 2] + (flight.path[i1 * 2] - flight.path[i0 * 2]) * frac;
      const y = flight.path[i0 * 2 + 1] + (flight.path[i1 * 2 + 1] - flight.path[i0 * 2 + 1]) * frac;
      setShell({ x, y });
      if (prog < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [flight]);

  /* ---------------- Impact feedback ---------------- */
  useEffect(() => {
    if (game.phase !== 'result' || !game.impact) return;
    const im = game.impact;
    const key = `${game.roundIndex}-${game.hp[0]}-${game.hp[1]}-${im.x}-${im.y}-${im.hitSlot ?? 'miss'}-${im.direct ? 'd' : 's'}`;
    if (lastBoomKey.current === key) return;
    lastBoomKey.current = key;
    setShaking(true);
    const t = window.setTimeout(() => setShaking(false), 460);
    sfx.boom();
    if (im.hitSlot === youSlot) haptics.wrong();
    else if (im.hitSlot) haptics.correct();
    else haptics.tap();
    return () => window.clearTimeout(t);
  }, [game.phase, game.impact, game.roundIndex, game.hp, youSlot]);

  useEffect(() => {
    if (game.phase !== 'result' || !game.roundOver) return;
    const key = `${game.roundIndex}-${game.roundWinner ?? 'tie'}-${game.roundsWon[0]}-${game.roundsWon[1]}-${game.hp[0]}-${game.hp[1]}`;
    if (lastRoundKey.current === key) return;
    lastRoundKey.current = key;
    if (game.roundWinner === youSlot) {
      sfx.roundWin();
      haptics.roundWin();
      burstConfetti({ big: false });
    } else if (game.roundWinner === null) {
      sfx.tick();
      haptics.tap();
    } else {
      sfx.lose();
      haptics.lose();
    }
  }, [game.phase, game.roundOver, game.roundWinner, game.roundIndex, game.roundsWon, game.hp, youSlot]);

  useEffect(() => {
    if (game.phase !== 'aim') {
      aimCueKey.current = '';
      return;
    }
    const key = `${game.roundIndex}-${game.turnSlot}-${game.roundsWon[0]}-${game.roundsWon[1]}`;
    if (aimCueKey.current === key) return;
    aimCueKey.current = key;
    if (game.turnSlot === youSlot) {
      sfx.select();
      haptics.select();
    }
  }, [game.phase, game.turnSlot, game.roundIndex, game.roundsWon, youSlot]);

  /* ---------------- Pointer aiming ---------------- */
  const fire = (angle: number, power: number) => {
    sfx.launch();
    haptics.tap();
    socket.emit('game:action', {
      type: 'tank:fire',
      angle: Math.round(angle * 10) / 10,
      power: Math.round(power * 1000) / 1000,
    });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canAim) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    dragRef.current = { pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0 };
    setDrag({ dx: 0, dy: 0 });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    d.dx = e.clientX - d.sx;
    d.dy = e.clientY - d.sy;
    setDrag({ dx: d.dx, dy: d.dy });
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    if (cancelled || !canAim) return;
    const finalAim = aimFromDrag(d.dx, d.dy, youSlot);
    if (finalAim.len < AIM_MIN_PX || finalAim.power < 0.06) return;
    fire(finalAim.angle, finalAim.power);
  };

  // Release the drag if the turn slips away (timeout, etc.).
  useEffect(() => {
    if (!canAim) {
      dragRef.current = null;
      setDrag(null);
    }
  }, [canAim]);

  /* ---------------- Derived rendering data ---------------- */
  const tankBases: [number, number] = [
    terrainHeightAt(game.terrain, game.tanksX[0]),
    terrainHeightAt(game.terrain, game.tanksX[1]),
  ];
  const shootingSlot: Slot | null =
    game.shot && (game.phase === 'flying' || game.phase === 'result') ? game.shot.slot : null;

  const turretAngle = (slot: Slot): number => {
    if (shootingSlot === slot && game.shot) return game.shot.angle;
    if (slot === youSlot && aim && (aim.len >= 6 || aim.power > 0.03)) return aim.angle;
    if (game.phase === 'aim' && game.turnSlot === slot) return 42;
    return 36;
  };

  // Impact label
  let boomLabel: string | null = null;
  let boomClass = 'is-miss';
  if (game.phase === 'result' && game.impact) {
    const im = game.impact;
    if (im.hitSlot === null) {
      boomLabel = 'MISS!';
      boomClass = 'is-miss';
    } else if (im.direct) {
      boomLabel = `${im.hitSlot === youSlot ? 'SELF HIT!' : 'DIRECT HIT!'} −${im.damage}`;
      boomClass = im.hitSlot === youSlot ? 'is-bad' : 'is-great';
    } else {
      boomLabel = `SPLASH! −${im.damage}`;
      boomClass = im.hitSlot === youSlot ? 'is-bad' : 'is-great';
    }
  }

  // Status banner
  let statusPill: string;
  let statusTone: 'is-you' | 'is-them' | 'is-air' | 'is-over';
  let statusHint: string;
  if (game.phase === 'aim') {
    if (game.turnSlot === youSlot) {
      statusPill = 'YOUR TURN';
      statusTone = 'is-you';
      statusHint = `Drag back & release · ${Math.ceil(turnRemaining / 1000)}s`;
    } else {
      statusPill = `${oppPlayer?.icon ?? '🎯'} ${oppPlayer?.name ?? 'RIVAL'}’S TURN`;
      statusTone = 'is-them';
      statusHint = `Wind ${game.wind > 0 ? `→${game.wind}` : game.wind < 0 ? `←${-game.wind}` : 'calm'} · take cover`;
    }
  } else if (game.phase === 'flying') {
    statusPill = 'SHELL IN THE AIR!';
    statusTone = 'is-air';
    statusHint = `Incoming from ${game.shot?.slot === youSlot ? 'you' : oppPlayer?.name ?? 'rival'}…`;
  } else if (game.roundOver) {
    statusPill = 'ROUND OVER';
    statusTone = 'is-over';
    statusHint = `HP ${game.hp[0]} — ${game.hp[1]}`;
  } else if (boomLabel) {
    statusPill = boomLabel;
    statusTone = boomClass === 'is-great' ? 'is-you' : boomClass === 'is-bad' ? 'is-them' : 'is-over';
    statusHint = 'Next turn warming up…';
  } else {
    statusPill = 'ROUND OVER';
    statusTone = 'is-over';
    statusHint = `HP ${game.hp[0]} — ${game.hp[1]}`;
  }

  const roundOver = game.phase === 'result' && game.roundOver;
  const youWonRound = game.roundWinner === youSlot;
  const windLabel =
    game.wind === 0 ? 'CALM' : game.wind > 0 ? `${'→'.repeat(game.wind)} ${game.wind}` : `${'←'.repeat(-game.wind)} ${game.wind}`;

  return (
    <div className="screen game-screen tank-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        scores={game.roundsWon}
        streak={undefined}
        centerTop={`ROUND ${game.roundIndex} · FIRST TO ${TANK_TARGET_WINS}`}
        centerBottom={
          <div className={`mini-bar ${game.phase === 'aim' && turnFrac < 0.25 ? 'is-low' : ''}`}>
            <i
              style={{
                width: `${(game.phase === 'aim' ? turnFrac : game.phase === 'flying' || game.phase === 'result' ? 1 : 0) * 100}%`,
                background:
                  game.phase === 'aim'
                    ? game.turnSlot === 1
                      ? 'var(--coral)'
                      : 'var(--cyan)'
                    : game.phase === 'result' && turnFrac < 0.3
                      ? 'var(--coral)'
                      : 'var(--violet)',
              }}
            />
          </div>
        }
      />

      <main className="tank-main">
        <div className={`tank-status ${statusTone}`}>
          <span className={`tank-turn-pill ${statusTone}`}>{statusPill}</span>
          <span className="tank-turn-hint">{statusHint}</span>
        </div>

        <div className="tank-field-outer">
          <div
            className={`tank-battlefield ${canAim ? 'is-your-aim' : ''} ${shaking ? 'is-shaking' : ''}`}
            data-phase={game.phase}
            data-turn={game.turnSlot}
            data-round={game.roundIndex}
            data-hp={`${game.hp[0]},${game.hp[1]}`}
            data-wind={game.wind}
            data-terrain={game.terrain.join(',')}
            data-tanksx={game.tanksX.join(',')}
            data-rounds={`${game.roundsWon[0]},${game.roundsWon[1]}`}
            data-round-over={game.roundOver ? '1' : '0'}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerEnd(e, false)}
            onPointerCancel={(e) => onPointerEnd(e, true)}
          >
            <svg
              className="tank-svg"
              viewBox={`0 0 ${TANK_W} ${TANK_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`Tank Tussle battlefield. Round ${game.roundIndex}.`}
            >
              <defs>
                <linearGradient id="tankSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFF4E6" />
                  <stop offset="55%" stopColor="#FFEAD3" />
                  <stop offset="100%" stopColor="#FFD7BC" />
                </linearGradient>
                <linearGradient id="tankHill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#C8FF3D" />
                  <stop offset="100%" stopColor="#8FE62A" />
                </linearGradient>
              </defs>

              <rect x={0} y={0} width={TANK_W} height={TANK_H} fill="url(#tankSky)" />

              {/* sun */}
              <circle cx={470} cy={118} r={56} fill="#FFE14D" stroke="#14101C" strokeWidth={5} />
              <circle cx={454} cy={104} r={14} fill="#FFF4E6" opacity={0.55} />

              {/* clouds */}
              <g fill="#FFFDF8" stroke="#14101C" strokeWidth={4}>
                <rect x={54} y={132} width={112} height={32} rx={16} />
                <rect x={88} y={108} width={62} height={34} rx={17} />
                <rect x={296} y={208} width={92} height={26} rx={13} />
                <rect x={322} y={190} width={50} height={28} rx={14} />
                <rect x={356} y={352} width={96} height={26} rx={13} />
                <rect x={382} y={336} width={44} height={26} rx={13} />
                <rect x={64} y={452} width={76} height={22} rx={11} />
              </g>
              <path
                d="M 176 300 q 9 -11 18 0 q 9 -11 18 0 M 252 262 q 7 -8 14 0 q 7 -8 14 0"
                stroke="#14101C"
                strokeWidth={4}
                strokeLinecap="round"
                fill="none"
                opacity={0.5}
              />

              {/* far hills */}
              <path
                d="M 0 690 C 90 606, 220 630, 320 686 S 470 722, 560 680 L 560 860 L 0 860 Z"
                fill="#E7F7C0"
              />
              <path
                d="M 0 734 C 110 676, 230 704, 330 738 S 480 748, 560 716 L 560 860 L 0 860 Z"
                fill="#D2F29A"
              />

              {/* foreground terrain */}
              <path d={terrainPolygon(game.terrain)} fill="url(#tankHill)" stroke="#14101C" strokeWidth={6} strokeLinejoin="round" />
              {Array.from({ length: 9 }, (_, i) => {
                const gx = 36 + i * 61;
                const gy = terrainHeightAt(game.terrain, gx);
                return (
                  <path
                    key={i}
                    d={`M ${gx - 5} ${gy + 4} l -3 -9 M ${gx} ${gy + 4} l 0 -12 M ${gx + 5} ${gy + 4} l 3 -9`}
                    stroke="rgba(20,16,28,0.34)"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}

              {/* tanks */}
              {([1, 2] as const).map((slot) => (
                <TankSvg
                  key={slot}
                  slot={slot}
                  x={game.tanksX[slot - 1]}
                  baseY={tankBases[slot - 1]}
                  elevation={turretAngle(slot)}
                />
              ))}

              {/* aim preview dots */}
              {preview && preview.length > 0 && (
                <g pointerEvents="none">
                  {preview.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x}
                      cy={pt.y}
                      r={i === preview.length - 1 ? 5.4 : 3.6}
                      fill={i % 2 === 0 ? '#14101C' : TANK_COLORS[youSlot].main}
                      opacity={pt.late ? 0.35 : 0.82}
                    />
                  ))}
                </g>
              )}

              {/* shell */}
              {shell && game.phase === 'flying' && (
                <g transform={`translate(${shell.x} ${shell.y})`} pointerEvents="none">
                  <circle r={10} fill="#14101C" />
                  <circle r={5} fill="#FFE14D" />
                  <circle cx={-12} cy={5} r={4} fill="#FF8A1F" opacity={0.75} />
                </g>
              )}

              {/* explosion */}
              {game.phase === 'result' && game.impact && (
                <Explosion
                  key={`boom-${game.roundIndex}-${game.impact.x}-${game.impact.y}`}
                  x={clamp(game.impact.x, 14, TANK_W - 14)}
                  y={clamp(game.impact.y, 20, TANK_H - 8)}
                  big={Boolean(game.impact.direct || game.impact.hitSlot)}
                />
              )}
            </svg>

            {/* wind indicator */}
            <span className="tank-wind" aria-label={`Wind ${game.wind}`}>
              <i>WIND</i>
              <b>{windLabel}</b>
            </span>

            {/* live aim readout */}
            {aim && drag && drag !== null && aim.len >= 6 && (
              <span className="tank-aim-readout">
                {Math.round(aim.angle)}° · {Math.round(aim.power * 100)}%
              </span>
            )}

            {/* HP bars */}
            {([1, 2] as const).map((slot) => {
              const idx = slot - 1;
              const hp = game.hp[idx];
              const frac = clamp(hp / 100, 0, 1);
              const isYou = slot === youSlot;
              return (
                <div
                  key={slot}
                  className={`tank-hp tank-hp-p${slot} ${hp <= 30 ? 'is-low' : ''}`}
                  data-hp-slot={slot}
                  data-hp-value={hp}
                  style={{
                    left: `${(game.tanksX[idx] / TANK_W) * 100}%`,
                    top: `${((tankBases[idx] - 66) / TANK_H) * 100}%`,
                  }}
                >
                  <div className="tank-hp-top">
                    <span className="tank-hp-name">{isYou ? 'YOU' : (room.players.find((p) => p.slot === slot)?.name ?? `P${slot}`)}</span>
                    <b>{hp}</b>
                  </div>
                  <div className="tank-hp-bar">
                    <i style={{ width: `${frac * 100}%` }} />
                  </div>
                </div>
              );
            })}

            {/* floating impact label */}
            {game.phase === 'result' && game.impact && boomLabel && !game.roundOver && (
              <span
                key={`${game.roundIndex}-${game.impact.x}-${game.impact.y}-${game.hp[0]}-${game.hp[1]}`}
                className={`tank-boom-label ${boomClass}`}
                style={{
                  left: `${clamp((game.impact.x / TANK_W) * 100, 20, 80)}%`,
                  top: `${clamp((game.impact.y / TANK_H) * 100 - 15, 12, 84)}%`,
                }}
              >
                {boomLabel}
              </span>
            )}

            {/* pull hint when it's your turn and you're not dragging */}
            {canAim && !drag && (
              <span className="tank-drag-hint" aria-hidden="true">
                DRAG BACK · RELEASE TO FIRE
              </span>
            )}
          </div>
        </div>

        <p className="tank-helper">
          {game.phase === 'aim'
            ? `Round timer ${Math.floor(roundSeconds / 60)}:${String(roundSeconds % 60).padStart(2, '0')} · splash radius lands softer`
            : game.phase === 'flying'
              ? 'Shell in the air…'
              : `HP ${game.hp[0]} — ${game.hp[1]}`}
        </p>

        {roundOver && (
          <div className="echo-result-wrap tank-result-wrap">
            <motion.div
              className={`echo-result-card ${youWonRound ? 'is-win' : game.roundWinner === null ? 'is-tie' : 'is-lose'}`}
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {game.roundWinner === null ? (
                <>
                  <span className="sticker sticker-violet rot-l">DEAD EVEN</span>
                  <h2 className="echo-result-title">DRAW!</h2>
                  <p className="echo-result-note">
                    {game.impact ? 'Both tanks went up together.' : 'The round clock ran out level.'} Replaying round{' '}
                    {game.roundIndex}.
                  </p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${youWonRound ? 'sticker-acid' : 'sticker-cream'}`}>
                    {game.impact ? 'BOOM — KNOCKOUT!' : 'TIME UP — HP WINS'}
                  </span>
                  <h2 className="echo-result-title">
                    {youWonRound ? 'ROUND YOURS!' : `${winnerPlayer?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="echo-result-meta">
                    <span className="echo-result-emoji">{winnerPlayer?.icon}</span>
                    <span>
                      HP {game.hp[0]} — {game.hp[1]} · Rounds {game.roundsWon[0]}–{game.roundsWon[1]}
                    </span>
                  </div>
                  <p className="echo-result-note">Next round warming up…</p>
                </>
              )}
            </motion.div>
          </div>
        )}
      </main>
    </div>
  );
}
