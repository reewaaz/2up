import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  SLING_ANCHOR_X,
  SLING_ANCHOR_Y,
  SLING_BIRDS,
  SLING_GROUND_Y,
  SLING_H,
  SLING_ROUND_MS,
  SLING_TARGET_WINS,
  SLING_W,
  simulateSlingShot,
  type PublicRoom,
  type PublicSlingState,
  type SlingKind,
  type SlingObject,
  type SlingShotInfo,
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
const FALL_MS = 1450;
const BIRD_R = 11;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Fowl Play always launches rightward: pull back (left) + down. */
function aimFromPull(dx: number, dy: number): { angle: number; power: number; len: number } {
  const len = Math.hypot(dx, dy);
  const power = clamp(len / PULL_MAX_PX, 0, 1);
  const forward = Math.max(0, -dx);
  const up = Math.max(0, dy);
  const angle = clamp((Math.atan2(up, forward) * 180) / Math.PI, 0, 85);
  return { angle, power, len };
}

/* ----------------------------- Vector artwork ----------------------------- */

function PigSvg({ r }: { r: number }) {
  return (
    <g>
      <circle cx={-r * 0.62} cy={-r * 0.74} r={r * 0.32} fill="#9EE64C" stroke="#14101C" strokeWidth={5} />
      <circle cx={r * 0.62} cy={-r * 0.74} r={r * 0.32} fill="#9EE64C" stroke="#14101C" strokeWidth={5} />
      <circle r={r} fill="#A6EA55" stroke="#14101C" strokeWidth={5.5} />
      <ellipse cx={0} cy={r * 0.24} rx={r * 0.46} ry={r * 0.32} fill="#D6FF9C" stroke="#14101C" strokeWidth={4} />
      <circle cx={-r * 0.16} cy={r * 0.24} r={r * 0.085} fill="#14101C" />
      <circle cx={r * 0.16} cy={r * 0.24} r={r * 0.085} fill="#14101C" />
      <circle cx={-r * 0.36} cy={-r * 0.2} r={r * 0.2} fill="#FFFDF8" stroke="#14101C" strokeWidth={3} />
      <circle cx={r * 0.36} cy={-r * 0.2} r={r * 0.2} fill="#FFFDF8" stroke="#14101C" strokeWidth={3} />
      <circle cx={-r * 0.3} cy={-r * 0.17} r={r * 0.09} fill="#14101C" />
      <circle cx={r * 0.42} cy={-r * 0.17} r={r * 0.09} fill="#14101C" />
      <path
        d={`M ${-r * 0.58} ${-r * 0.48} L ${-r * 0.16} ${-r * 0.36}`}
        stroke="#14101C"
        strokeWidth={4.5}
        strokeLinecap="round"
      />
      <path
        d={`M ${r * 0.58} ${-r * 0.48} L ${r * 0.16} ${-r * 0.36}`}
        stroke="#14101C"
        strokeWidth={4.5}
        strokeLinecap="round"
      />
    </g>
  );
}

function PieceBody({
  kind,
  shape,
  r,
  w,
  h,
}: {
  kind: SlingKind;
  shape: 'circle' | 'rect';
  r?: number;
  w?: number;
  h?: number;
}) {
  if (shape === 'circle') return <PigSvg r={r ?? 22} />;
  const ww = w ?? 20;
  const hh = h ?? 80;
  const isWood = kind !== 'stone';
  const fill = isWood ? '#FFB25C' : '#C9BDE8';
  const grain = isWood ? '#C97A2B' : '#8D7FC0';
  const radius = Math.min(9, Math.min(ww, hh) * 0.32);
  const horizontal = ww >= hh;
  return (
    <g>
      <rect
        x={-ww / 2}
        y={-hh / 2}
        width={ww}
        height={hh}
        rx={radius}
        fill={fill}
        stroke="#14101C"
        strokeWidth={6}
      />
      {horizontal ? (
        <path
          d={`M ${-ww / 2 + 10} ${-hh * 0.16} H ${ww / 2 - 10} M ${-ww / 2 + 10} ${hh * 0.16} H ${ww / 2 - 10}`}
          stroke={grain}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      ) : (
        <path
          d={`M ${-ww * 0.18} ${-hh / 2 + 10} V ${hh / 2 - 10} M ${ww * 0.18} ${-hh / 2 + 10} V ${hh / 2 - 10}`}
          stroke={grain}
          strokeWidth={3}
          strokeLinecap="round"
          fill="none"
        />
      )}
      {horizontal && ww >= 56 ? (
        <>
          <circle cx={-ww / 2 + 12} cy={0} r={3.2} fill="#14101C" opacity={0.65} />
          <circle cx={ww / 2 - 12} cy={0} r={3.2} fill="#14101C" opacity={0.65} />
        </>
      ) : null}
      {!horizontal && hh >= 56 ? (
        <>
          <circle cx={0} cy={-hh / 2 + 12} r={3} fill="#14101C" opacity={0.65} />
          <circle cx={0} cy={hh / 2 - 12} r={3} fill="#14101C" opacity={0.65} />
        </>
      ) : null}
      {ww >= 40 && hh >= 36 ? (
        <>
          <circle cx={-ww / 2 + 10} cy={-hh / 2 + 10} r={2.6} fill="#14101C" opacity={0.55} />
          <circle cx={ww / 2 - 10} cy={hh / 2 - 10} r={2.6} fill="#14101C" opacity={0.55} />
        </>
      ) : null}
    </g>
  );
}

function SlingPiece({ piece, x, y, rot = 0, opacity = 1 }: { piece: SlingObject; x: number; y: number; rot?: number; opacity?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`} opacity={opacity}>
      <PieceBody kind={piece.kind} shape={piece.shape} r={piece.r} w={piece.w} h={piece.h} />
    </g>
  );
}

function Bird({ x, y, rot = 0, scale = 1 }: { x: number; y: number; rot?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
      <path d="M -10 -12 L -21 -23 L -6 -20 Z" fill="#FF4D3D" stroke="#14101C" strokeWidth={4.5} strokeLinejoin="round" />
      <path d="M -12 2 L -25 9 L -10 13 Z" fill="#14101C" />
      <circle r={15} fill="#FF4D3D" stroke="#14101C" strokeWidth={5} />
      <path d="M -4 12 Q 4 18 12 10" fill="#FFF4E6" stroke="none" />
      <circle cx={4} cy={-3} r={4.6} fill="#FFFDF8" stroke="#14101C" strokeWidth={2.8} />
      <circle cx={12} cy={-3} r={4.2} fill="#FFFDF8" stroke="#14101C" strokeWidth={2.8} />
      <circle cx={6} cy={-3} r={2} fill="#14101C" />
      <circle cx={13.5} cy={-3} r={2} fill="#14101C" />
      <path d="M -2 -10 L 6 -8 M 10 -9 L 16 -10" stroke="#14101C" strokeWidth={3.6} strokeLinecap="round" />
      <path d="M 14 1 L 28 5 L 14 9 Z" fill="#FFE14D" stroke="#14101C" strokeWidth={3.6} strokeLinejoin="round" />
      <path d="M 0 -15 L 4 -25 L 9 -14" fill="none" stroke="#14101C" strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

interface FallPiece {
  key: string;
  id: string;
  kind: SlingKind;
  shape: 'circle' | 'rect';
  r?: number;
  w?: number;
  h?: number;
  x0: number;
  y0: number;
  vx: number;
  vy: number;
  rotV: number;
  delay: number;
  x: number;
  y: number;
  rot: number;
  opacity: number;
}

interface ShotAnim {
  id: number;
  path: number[];
  flightMs: number;
  startAt: number;
  knockedIds: string[];
  impactX: number;
  impactY: number;
  hitId: string | null;
  impacted: boolean;
  impactAt: number;
  endAt: number;
  pieces: FallPiece[];
}

export function FowlPlay({ room, game }: { room: PublicRoom; game: PublicSlingState }) {
  const youSlot = room.youSlot;
  const oppSlot = (youSlot === 1 ? 2 : 1) as Slot;
  const youPlayer = room.players.find((p) => p.slot === youSlot);
  const oppPlayer = room.players.find((p) => p.slot === oppSlot);
  const totalPigs = game.totalPigs;

  const [visible, setVisible] = useState<Set<string>>(() => new Set(game.alive));
  const [drag, setDrag] = useState<{ dx: number; dy: number } | null>(null);
  const dragRef = useRef<{ pointerId: number; sx: number; sy: number; dx: number; dy: number } | null>(null);
  const [pendingFire, setPendingFire] = useState(false);
  const [bird, setBird] = useState<{ x: number; y: number } | null>(null);
  const [falls, setFalls] = useState<FallPiece[]>([]);
  const [burst, setBurst] = useState<{ id: number; x: number; y: number; big: boolean } | null>(null);

  const animRef = useRef<ShotAnim | null>(null);
  const rafRef = useRef(0);
  const fireTimeoutRef = useRef<number | null>(null);
  const lastShotIdRef = useRef(game.lastShot?.id ?? 0);
  const lastRoundRef = useRef(game.roundIndex);
  const resultKeyRef = useRef('');

  const gameRef = useRef(game);
  gameRef.current = game;
  const layoutRef = useRef(game.layout);
  layoutRef.current = game.layout;
  const objMap = useMemo(() => new Map(game.layout.map((o) => [o.id, o])), [game.layout]);
  const objMapRef = useRef(objMap);
  objMapRef.current = objMap;

  const roundRemaining = useRemaining(game.roundRemainingMs, `${game.roundIndex}-${game.phase}`);
  const timeFrac =
    game.phase === 'play' ? clamp(roundRemaining / SLING_ROUND_MS, 0, 1) : 1;

  const visibleIds = useMemo(
    () => game.layout.filter((o) => visible.has(o.id)).map((o) => o.id),
    [game.layout, visible],
  );
  const standingPigs = useMemo(
    () => game.layout.filter((o) => o.kind === 'pig' && visible.has(o.id)).length,
    [game.layout, visible],
  );
  const ownKnocked = Math.max(0, totalPigs - standingPigs);
  const cleared = ownKnocked >= totalPigs;
  const solo = Boolean(game.solo);
  const waitingOut = !solo && game.phase === 'play' && game.done && !cleared;
  const canFire = game.phase === 'play' && !game.done && game.birdsLeft > 0 && !pendingFire;

  /* ------------------------------ Shot animation ----------------------------- */

  const syncVisibleToServer = () => {
    const alive = gameRef.current.alive;
    setVisible((prev) => (prev.size === alive.length && alive.every((id) => prev.has(id)) ? prev : new Set(alive)));
  };

  const triggerImpact = (a: ShotAnim, now: number) => {
    const map = objMapRef.current;
    const pieces: FallPiece[] = [];
    for (const id of a.knockedIds) {
      const o = map.get(id);
      if (!o) continue;
      const dx = o.x - a.impactX;
      const dy = o.y - a.impactY;
      const dl = Math.hypot(dx, dy) || 1;
      const h = hashStr(`${id}:${a.id}`);
      const speed = 90 + (h % 130);
      const vx = (dx / dl) * speed + ((h >> 2) % 2 === 0 ? 35 : -25);
      const vy = (dy / dl) * 60 - 190 - ((h >> 4) % 80);
      const rotV = (h % 2 === 0 ? 1 : -1) * (140 + ((h >> 6) % 160));
      pieces.push({
        key: `${a.id}-${id}`,
        id,
        kind: o.kind,
        shape: o.shape,
        r: o.r,
        w: o.w,
        h: o.h,
        x0: o.x,
        y0: o.y,
        vx,
        vy,
        rotV,
        delay: (h % 4) * 35,
        x: o.x,
        y: o.y,
        rot: 0,
        opacity: 1,
      });
    }
    a.pieces = pieces;
    a.endAt = now + (pieces.length ? FALL_MS + 100 : 320);
    setFalls(pieces);
    setBird(null);
    if (a.knockedIds.length) {
      setVisible((prev) => {
        const next = new Set(prev);
        for (const id of a.knockedIds) next.delete(id);
        return next;
      });
    }
    setBurst({ id: a.id, x: a.impactX, y: a.impactY, big: pieces.length > 0 });

    const pigHits = a.knockedIds.filter((id) => map.get(id)?.kind === 'pig').length;
    if (pigHits >= 2) {
      sfx.boom();
      sfx.correct();
      haptics.roundWin();
      burstConfetti({ big: false });
    } else if (pigHits === 1) {
      sfx.boom();
      sfx.correct();
      haptics.correct();
    } else if (pieces.length > 0) {
      sfx.boom();
      haptics.select();
    } else {
      sfx.thud();
      haptics.tap();
    }
  };

  const beginShotAnim = (shot: SlingShotInfo) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (fireTimeoutRef.current) {
      window.clearTimeout(fireTimeoutRef.current);
      fireTimeoutRef.current = null;
    }
    const points = Math.floor(shot.path.length / 2);
    const a: ShotAnim = {
      id: shot.id,
      path: shot.path,
      flightMs: shot.flightMs,
      startAt: performance.now(),
      knockedIds: shot.knockedIds,
      impactX: shot.impactX,
      impactY: shot.impactY,
      hitId: shot.hitId,
      impacted: false,
      impactAt: 0,
      endAt: 0,
      pieces: [],
    };
    animRef.current = a;
    setPendingFire(true);
    setBurst(null);
    setFalls([]);
    setBird({ x: shot.path[0] ?? SLING_ANCHOR_X, y: shot.path[1] ?? SLING_ANCHOR_Y });

    const loop = () => {
      const cur = animRef.current;
      if (!cur || cur.id !== a.id) return;
      const now = performance.now();
      const elapsed = now - cur.startAt;
      const prog = clamp(elapsed / cur.flightMs, 0, 1);
      if (!cur.impacted) {
        if (prog < 1) {
          const f = prog * (points - 1);
          const i0 = Math.floor(f);
          const i1 = Math.min(points - 1, i0 + 1);
          const fr = f - i0;
          setBird({
            x: cur.path[i0 * 2] + (cur.path[i1 * 2] - cur.path[i0 * 2]) * fr,
            y: cur.path[i0 * 2 + 1] + (cur.path[i1 * 2 + 1] - cur.path[i0 * 2 + 1]) * fr,
          });
        } else {
          cur.impacted = true;
          cur.impactAt = now;
          triggerImpact(cur, now);
        }
      } else {
        const since = now - cur.impactAt;
        if (cur.pieces.length) {
          setFalls(
            cur.pieces.map((f) => {
              const t = Math.max(0, since - f.delay) / 1000;
              return {
                ...f,
                x: f.x0 + f.vx * t,
                y: f.y0 + f.vy * t + 0.5 * 1500 * t * t,
                rot: f.rotV * t,
                opacity: clamp(1.15 - t * 0.8, 0, 1),
              };
            }),
          );
        }
        if (now >= cur.endAt) {
          animRef.current = null;
          rafRef.current = 0;
          setBird(null);
          setFalls([]);
          setBurst(null);
          setPendingFire(false);
          syncVisibleToServer();
          return;
        }
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  };

  // Start replaying our latest shot the moment the server confirms it.
  // Declared as a layout effect BEFORE the alive-sync effect below so the
  // pre-impact tower stays on screen until the bird lands (animRef marks it busy).
  useLayoutEffect(() => {
    if (game.phase !== 'play' || !game.lastShot) return;
    if (game.lastShot.id === lastShotIdRef.current) return;
    lastShotIdRef.current = game.lastShot.id;
    beginShotAnim(game.lastShot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.lastShot, game.phase]);

  // Round change or result phase: wipe local animation state.
  useLayoutEffect(() => {
    if (game.phase === 'play' && lastRoundRef.current === game.roundIndex) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    animRef.current = null;
    lastRoundRef.current = game.roundIndex;
    if (fireTimeoutRef.current) {
      window.clearTimeout(fireTimeoutRef.current);
      fireTimeoutRef.current = null;
    }
    dragRef.current = null;
    setPendingFire(false);
    setBird(null);
    setFalls([]);
    setBurst(null);
    setDrag(null);
    setVisible(new Set(game.alive));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.roundIndex, game.phase]);

  // Keep the board synced when nothing is mid-flight.
  useLayoutEffect(() => {
    if (game.phase !== 'play' || animRef.current) return;
    setVisible((prev) => {
      const alive = game.alive;
      if (prev.size === alive.length && alive.every((id) => prev.has(id))) return prev;
      return new Set(alive);
    });
  }, [game.alive, game.phase, game.roundIndex]);

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (fireTimeoutRef.current) window.clearTimeout(fireTimeoutRef.current);
    },
    [],
  );

  // Round result audio cue
  useEffect(() => {
    if (game.phase !== 'result' || !game.result) return;
    const key = `${game.roundIndex}-${game.result.winnerSlot ?? 'tie'}-${game.result.reason}-${game.roundsWon.join('-')}`;
    if (resultKeyRef.current === key) return;
    resultKeyRef.current = key;
    if (game.result.winnerSlot === youSlot) {
      sfx.roundWin();
      haptics.roundWin();
      burstConfetti({ big: false });
    } else if (game.result.winnerSlot === null) {
      sfx.tick();
      haptics.tap();
    } else {
      sfx.lose();
      haptics.lose();
    }
  }, [game.phase, game.result, game.roundIndex, game.roundsWon, youSlot]);

  /* ---------------------------------- Aiming --------------------------------- */

  const aim = drag && canFire ? aimFromPull(drag.dx, drag.dy) : null;

  const preview = useMemo(() => {
    if (!aim || aim.len < 6 || aim.power < 0.02) return null;
    const out = simulateSlingShot({ layout: game.layout, alive: game.alive, angle: aim.angle, power: aim.power });
    const points = Math.floor(out.path.length / 2);
    const flightSec = out.flightMs / 1000;
    const wantSec = Math.min(flightSec * 0.44, 0.62);
    const maxStep = Math.min(points - 1, Math.max(4, Math.round(wantSec * 120)));
    const stride = Math.max(3, Math.round(maxStep / 11));
    const dots: { x: number; y: number; late: boolean }[] = [];
    for (let s = stride; s <= maxStep; s += stride) {
      dots.push({ x: out.path[s * 2], y: out.path[s * 2 + 1], late: s > maxStep * 0.72 });
    }
    return dots;
  }, [aim?.angle, aim?.power, aim?.len, game.layout, game.alive]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canFire) return;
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
    if (cancelled || !canFire) return;
    const finalAim = aimFromPull(d.dx, d.dy);
    if (finalAim.len < AIM_MIN_PX || finalAim.power < 0.07) return;
    setPendingFire(true);
    sfx.launch();
    haptics.tap();
    socket.emit('game:action', {
      type: 'sling:fire',
      angle: Math.round(finalAim.angle * 10) / 10,
      power: Math.round(finalAim.power * 1000) / 1000,
    });
    if (fireTimeoutRef.current) window.clearTimeout(fireTimeoutRef.current);
    fireTimeoutRef.current = window.setTimeout(() => {
      if (animRef.current === null) setPendingFire(false);
    }, 1500);
  };

  // Loaded bird position while aiming (world units).
  const pullFactor = drag ? Math.min(1, 36 / Math.max(1, Math.hypot(drag.dx, drag.dy))) * 0.32 : 0;
  const loadedBird = drag
    ? {
        x: SLING_ANCHOR_X + clamp(drag.dx * pullFactor, -36, 36),
        y: SLING_ANCHOR_Y + clamp(drag.dy * pullFactor, -10, 38),
      }
    : { x: SLING_ANCHOR_X, y: SLING_ANCHOR_Y };

  /* --------------------------------- Rendering -------------------------------- */

  const result = game.phase === 'result' ? game.result : null;
  const winnerPlayer = result?.winnerSlot ? room.players.find((p) => p.slot === result.winnerSlot) : undefined;
  const youWon = result?.winnerSlot === youSlot;

  let helper: string;
  if (solo) {
    if (game.phase === 'result') helper = `Map ${game.roundIndex} cleared — next tower incoming…`;
    else if (cleared) helper = 'Tower toppled!';
    else if (game.done) helper = 'Out of birds — tallying your run…';
    else if (pendingFire) helper = drag ? 'Aim it…' : 'Bird in the air!';
    else helper = `Clear all ${totalPigs} pigs · 3 birds per map · 100 per pig + clear bonus`;
  } else if (game.phase === 'result') helper = 'Next round warming up…';
  else if (cleared) helper = 'Tower toppled!';
  else if (waitingOut) helper = `Out of birds — ${oppPlayer?.name ?? 'your rival'} is still flinging.`;
  else if (pendingFire) helper = drag ? 'Aim it…' : 'Bird in the air!';
  else if (game.oppDone) helper = `${oppPlayer?.name ?? 'Rival'} is done — pile on the pigs!`;
  else helper = 'Pull back anywhere & release to fling the bird.';

  return (
    <div className="screen game-screen sling-screen">
      <VersusHeader
        players={room.players}
        youSlot={youSlot}
        solo={solo}
        scores={solo ? [game.score ?? 0, 0] : game.roundsWon}
        centerTop={solo ? `MAP ${game.roundIndex} OF ${game.totalMaps ?? 3}` : `ROUND ${game.roundIndex} · FIRST TO ${SLING_TARGET_WINS}`}
        centerBottom={
          <div className={`mini-bar ${game.phase === 'play' && timeFrac < 0.25 ? 'is-low' : ''}`}>
            <i
              style={{
                width: `${timeFrac * 100}%`,
                background: game.phase === 'play' && timeFrac < 0.25 ? 'var(--coral)' : 'var(--bubblegum)',
              }}
            />
          </div>
        }
      />

      <main className="sling-main">
        <div className={`sling-strip ${solo ? 'is-solo' : ''}`}>
          <div className={`sling-side sling-side-p${youSlot} is-you`}>
            <span className={`sling-av av-p${youSlot}`}>{youPlayer?.icon}</span>
            <div className="sling-side-info">
              <span className="sling-side-name">YOU</span>
              <div className="sling-pips-row">
                <span className="sling-pips sling-pips-birds" aria-label={`${game.birdsLeft} birds left`}>
                  {Array.from({ length: SLING_BIRDS }, (_, i) => (
                    <i key={i} className={i < game.birdsLeft ? 'is-on' : ''} />
                  ))}
                </span>
                <span className="sling-pips sling-pips-pigs" aria-label={`${ownKnocked} of ${totalPigs} pigs knocked`}>
                  {Array.from({ length: totalPigs }, (_, i) => (
                    <i key={i} className={i < ownKnocked ? 'is-on' : ''} />
                  ))}
                </span>
              </div>
            </div>
          </div>

          {!solo && (
            <div className={`sling-side sling-side-p${oppSlot} ${game.oppDone ? 'is-finished' : ''}`}>
              <div className="sling-side-info">
                <span className="sling-side-name">
                  {game.oppDone && <em className="sling-done-tag">done</em>} {oppPlayer?.name ?? 'RIVAL'}
                </span>
                <div className="sling-pips-row">
                  <span className="sling-pips sling-pips-birds" aria-label={`rival has ${game.oppBirdsLeft} birds left`}>
                    {Array.from({ length: SLING_BIRDS }, (_, i) => (
                      <i key={i} className={i < game.oppBirdsLeft ? 'is-on' : ''} />
                    ))}
                  </span>
                  <span className="sling-pips sling-pips-pigs" aria-label={`rival knocked ${game.oppPigsKnocked} pigs`}>
                    {Array.from({ length: totalPigs }, (_, i) => (
                      <i key={i} className={i < game.oppPigsKnocked ? 'is-on' : ''} />
                    ))}
                  </span>
                </div>
              </div>
              <span className={`sling-av av-p${oppSlot}`}>{oppPlayer?.icon}</span>
            </div>
          )}
        </div>

        <div className="sling-field-outer">
          <div
            className={`sling-battlefield ${canFire ? 'is-ready' : ''} ${waitingOut ? 'is-waiting' : ''}`}
            data-phase={game.phase}
            data-round={game.roundIndex}
            data-birds={game.birdsLeft}
            data-opp-birds={game.oppBirdsLeft}
            data-pigs={ownKnocked}
            data-opp-pigs={game.oppPigsKnocked}
            data-done={game.done ? '1' : '0'}
            data-opp-done={game.oppDone ? '1' : '0'}
            data-pending={pendingFire ? '1' : '0'}
            data-solo={solo ? '1' : '0'}
            data-score={game.score ?? ''}
            data-maps={game.mapsCleared ?? ''}
            data-total-maps={game.totalMaps ?? ''}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={(e) => onPointerEnd(e, false)}
            onPointerCancel={(e) => onPointerEnd(e, true)}
          >
            <svg
              className="sling-svg"
              viewBox={`0 0 ${SLING_W} ${SLING_H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`Fowl Play tower, round ${game.roundIndex}`}
            >
              <defs>
                <linearGradient id="slingSky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#CFF2FF" />
                  <stop offset="48%" stopColor="#FFF0D8" />
                  <stop offset="100%" stopColor="#FFD8BC" />
                </linearGradient>
                <linearGradient id="slingGround" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#C8FF3D" />
                  <stop offset="100%" stopColor="#89DF25" />
                </linearGradient>
              </defs>

              <rect x={0} y={0} width={SLING_W} height={SLING_H} fill="url(#slingSky)" />

              {/* sun + clouds */}
              <circle cx={452} cy={128} r={50} fill="#FFE14D" stroke="#14101C" strokeWidth={5} />
              <circle cx={438} cy={115} r={12} fill="#FFF4E6" opacity={0.55} />
              <g fill="#FFFDF8" stroke="#14101C" strokeWidth={4}>
                <rect x={210} y={98} width={108} height={30} rx={15} />
                <rect x={244} y={76} width={58} height={30} rx={15} />
                <rect x={30} y={210} width={88} height={24} rx={12} />
                <rect x={56} y={194} width={46} height={26} rx={13} />
                <rect x={352} y={318} width={92} height={26} rx={13} />
                <rect x={378} y={302} width={44} height={24} rx={12} />
                <rect x={58} y={408} width={76} height={22} rx={11} />
              </g>
              <path
                d="M 200 300 q 9 -11 18 0 q 9 -11 18 0 M 270 350 q 7 -8 14 0 q 7 -8 14 0"
                stroke="#14101C"
                strokeWidth={4}
                strokeLinecap="round"
                fill="none"
                opacity={0.5}
              />

              {/* far hills */}
              <path d="M 0 742 C 100 660, 230 690, 330 734 S 470 760, 560 720 L 560 860 L 0 860 Z" fill="#E7F7C0" />
              <path d="M 0 772 C 110 716, 240 744, 350 768 S 490 786, 560 756 L 560 860 L 0 860 Z" fill="#D4F3A2" />

              {/* ground */}
              <path
                d={`M 0 ${SLING_GROUND_Y} H ${SLING_W} V ${SLING_H} H 0 Z`}
                fill="url(#slingGround)"
                stroke="#14101C"
                strokeWidth={6}
                strokeLinejoin="round"
              />
              {Array.from({ length: 8 }, (_, i) => {
                const gx = 40 + i * 68;
                return (
                  <path
                    key={i}
                    d={`M ${gx - 5} ${SLING_GROUND_Y + 9} l -3 -9 M ${gx} ${SLING_GROUND_Y + 9} l 0 -12 M ${gx + 5} ${SLING_GROUND_Y + 9} l 3 -9`}
                    stroke="rgba(20,16,28,0.34)"
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}
              {[
                [118, 828, '#FF3EA5'],
                [160, 846, '#FFE14D'],
                [284, 824, '#FFFDF8'],
                [330, 844, '#18C9FF'],
                [424, 832, '#FF3EA5'],
              ].map(([fx, fy, fc], i) => (
                <g key={i}>
                  <circle cx={fx as number} cy={fy as number} r={5} fill={fc as string} stroke="#14101C" strokeWidth={2.6} />
                </g>
              ))}

              {/* slingshot */}
              <g>
                <path
                  d={`M ${SLING_ANCHOR_X} ${SLING_GROUND_Y} L ${SLING_ANCHOR_X} 706 M ${SLING_ANCHOR_X} 708 L 66 660 M ${SLING_ANCHOR_X} 708 L 114 660`}
                  stroke="#14101C"
                  strokeWidth={22}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <path
                  d={`M ${SLING_ANCHOR_X} ${SLING_GROUND_Y} L ${SLING_ANCHOR_X} 706 M ${SLING_ANCHOR_X} 708 L 66 660 M ${SLING_ANCHOR_X} 708 L 114 660`}
                  stroke="#FF8A1F"
                  strokeWidth={13}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
                <path
                  d={`M ${SLING_ANCHOR_X} 784 L ${SLING_ANCHOR_X} 714`}
                  stroke="#FFD0A0"
                  strokeWidth={4}
                  strokeLinecap="round"
                  fill="none"
                />
                {canFire && (
                  <>
                    <line
                      x1={66}
                      y1={660}
                      x2={loadedBird.x}
                      y2={loadedBird.y}
                      stroke="#8F2419"
                      strokeWidth={6.5}
                      strokeLinecap="round"
                    />
                    <line
                      x1={114}
                      y1={660}
                      x2={loadedBird.x}
                      y2={loadedBird.y}
                      stroke="#8F2419"
                      strokeWidth={6.5}
                      strokeLinecap="round"
                    />
                    <Bird x={loadedBird.x} y={loadedBird.y} scale={1.04} />
                  </>
                )}
              </g>

              {/* tower pieces still standing */}
              {game.layout.map((o) =>
                visible.has(o.id) ? <SlingPiece key={o.id} piece={o} x={o.x} y={o.y} /> : null,
              )}

              {/* aim preview dots */}
              {preview && preview.length > 0 && (
                <g pointerEvents="none">
                  {preview.map((pt, i) => (
                    <circle
                      key={i}
                      cx={pt.x}
                      cy={pt.y}
                      r={i === preview.length - 1 ? 5.4 : 3.6}
                      fill={i % 2 === 0 ? '#14101C' : '#FF4D3D'}
                      opacity={pt.late ? 0.34 : 0.82}
                    />
                  ))}
                </g>
              )}

              {/* bird in flight */}
              {bird && pendingFire && <Bird x={bird.x} y={bird.y} scale={1.04} />}

              {/* impact burst */}
              {burst && (
                <g
                  key={`burst-${burst.id}`}
                  className={`sling-burst ${burst.big ? 'is-big' : ''}`}
                  transform={`translate(${burst.x} ${burst.y})`}
                  pointerEvents="none"
                >
                  <circle className="sling-burst-ring" r={26} fill="none" stroke="#FF4D3D" strokeWidth={7} />
                  <circle className="sling-burst-core" r={16} fill="#FFE14D" stroke="#14101C" strokeWidth={4.5} />
                  <path
                    className="sling-burst-star"
                    d="M 0 -44 L 10 -14 L 40 -15 L 16 5 L 25 35 L 0 17 L -25 35 L -16 5 L -40 -15 L -10 -14 Z"
                    fill="#C8FF3D"
                    stroke="#14101C"
                    strokeWidth={4.5}
                    strokeLinejoin="round"
                  />
                  <circle className="sling-burst-puff p1" cx={-22} cy={-20} r={10} fill="#FFF4E6" stroke="#14101C" strokeWidth={4} />
                  <circle className="sling-burst-puff p2" cx={22} cy={-24} r={8} fill="#FFF4E6" stroke="#14101C" strokeWidth={4} />
                </g>
              )}

              {/* falling pieces */}
              {falls.map((f) => (
                <g key={f.key} transform={`translate(${f.x} ${f.y}) rotate(${f.rot})`} opacity={f.opacity}>
                  <PieceBody kind={f.kind} shape={f.shape} r={f.r} w={f.w} h={f.h} />
                </g>
              ))}
            </svg>

            {aim && drag && canFire && aim.len >= 6 && (
              <span className="sling-aim-readout">
                {Math.round(aim.angle)}° · {Math.round(aim.power * 100)}%
              </span>
            )}

            {canFire && !drag && (
              <span className="sling-drag-hint" aria-hidden="true">
                DRAG BACK · RELEASE TO FLING
              </span>
            )}

            {waitingOut && (
              <div className="sling-wait">
                <span className="sticker sticker-butter rot-l">OUT OF BIRDS!</span>
                <p>
                  {ownKnocked}/{totalPigs} pigs down. {oppPlayer?.name ?? 'Your rival'} is still flinging
                  <span className="wait-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>

        <p className="sling-helper">{helper}</p>

        {solo && result && (
          <div className="echo-result-wrap sling-result-wrap">
            <motion.div
              className="echo-result-card is-win"
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              <span className="sticker sticker-acid rot-l">MAP {game.roundIndex} CLEARED!</span>
              <h2 className="echo-result-title">TOWER DOWN!</h2>
              <div className="echo-result-meta">
                <span className="echo-result-emoji">🐦</span>
                <span>
                  {game.score ?? 0} pts · {game.mapsCleared ?? 0} of {game.totalMaps ?? 3} maps
                </span>
              </div>
              <p className="echo-result-note">Next tower incoming…</p>
            </motion.div>
          </div>
        )}

        {!solo && result && (
          <div className="echo-result-wrap sling-result-wrap">
            <motion.div
              className={`echo-result-card ${youWon ? 'is-win' : result.tie ? 'is-tie' : 'is-lose'}`}
              initial={{ scale: 0.72, y: 18, opacity: 0, rotate: -2 }}
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 20 }}
            >
              {result.tie ? (
                <>
                  <span className="sticker sticker-violet rot-l">DEAD EVEN</span>
                  <h2 className="echo-result-title">DOUBLE FLOP!</h2>
                  <p className="echo-result-note">
                    Pigs {result.myPigs} — {result.oppPigs}, same birds spent. Replaying round {game.roundIndex}.
                  </p>
                </>
              ) : (
                <>
                  <span className={`sticker rot-l ${youWon ? 'sticker-acid' : 'sticker-cream'}`}>
                    {result.reason === 'cleared'
                      ? 'TOWER TOPPLED!'
                      : result.reason === 'time'
                        ? 'TIME UP!'
                        : 'MORE PIGS DOWN'}
                  </span>
                  <h2 className="echo-result-title">
                    {youWon ? 'ROUND YOURS!' : `${winnerPlayer?.name ?? 'RIVAL'} TAKES IT`}
                  </h2>
                  <div className="echo-result-meta">
                    <span className="echo-result-emoji">{winnerPlayer?.icon}</span>
                    <span>
                      Pigs {result.myPigs} — {result.oppPigs} · Rounds {game.roundsWon[0]}–{game.roundsWon[1]}
                    </span>
                  </div>
                  <p className="echo-result-note">Next tower incoming…</p>
                </>
              )}
            </motion.div>
          </div>
        )}
      </main>
    </div>
  );
}
