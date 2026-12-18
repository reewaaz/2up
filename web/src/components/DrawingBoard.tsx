import { memo, useCallback, useEffect, useRef } from 'react';
import type { DrawChunk, DrawStroke, DoodleSyncPayload } from '@shared/index';
import { socket } from '../lib/socket';

interface DrawingBoardProps {
  isDrawer: boolean;
  /** 0-based round index as a string — changing it wipes the board. */
  roundKey: string;
  disabled: boolean;
  color: string;
  size: number;
}

interface BoardSize {
  w: number;
  h: number;
  dpr: number;
}

function lineWidthFor(strokeSize: number, cssW: number): number {
  return Math.max(1.5, strokeSize * (Math.max(1, cssW) / 360));
}

function drawStrokeFull(ctx: CanvasRenderingContext2D, stroke: DrawStroke, w: number, h: number): void {
  const pts = stroke.points;
  if (pts.length < 2) return;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = lineWidthFor(stroke.size, w);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (pts.length === 2) {
    ctx.beginPath();
    ctx.arc(pts[0] * w, pts[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0] * w, pts[1] * h);
  for (let i = 2; i < pts.length; i += 2) {
    ctx.lineTo(pts[i] * w, pts[i + 1] * h);
  }
  ctx.stroke();
}

/**
 * Collaborative finger-drawing canvas.
 * The drawer draws locally and streams normalized stroke chunks (~22 Hz) to the
 * server, which relays them to the guesser and keeps a copy for reconnects.
 */
export const DrawingBoard = memo(function DrawingBoard({
  isDrawer,
  roundKey,
  disabled,
  color,
  size,
}: DrawingBoardProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<DrawStroke[]>([]);
  const sizeRef = useRef<BoardSize>({ w: 0, h: 0, dpr: 1 });
  const propsRef = useRef({ isDrawer, roundKey, disabled, color, size });
  propsRef.current = { isDrawer, roundKey, disabled, color, size };
  const roundRef = useRef(roundKey);
  roundRef.current = roundKey;
  const lastRoundRef = useRef(roundKey);
  const activeRef = useRef<{
    pointerId: number;
    stroke: DrawStroke;
    lastX: number;
    lastY: number;
    pending: number[];
    lastEmit: number;
  } | null>(null);

  const renderAll = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { w, h, dpr } = sizeRef.current;
    if (w <= 0 || h <= 0) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    for (const stroke of strokesRef.current) drawStrokeFull(ctx, stroke, w, h);
  }, []);

  // Canvas sizing + local pointer drawing.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      sizeRef.current = { w, h, dpr };
      renderAll();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const getPos = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width))),
        y: Math.min(1, Math.max(0, (clientY - rect.top) / Math.max(1, rect.height))),
      };
    };

    const emitChunk = (stroke: DrawStroke, points: number[]) => {
      if (!points.length) return;
      const chunk: DrawChunk = { id: stroke.id, color: stroke.color, size: stroke.size, points };
      // Reliable delivery (not volatile): polling / weak mobile connections must not drop strokes.
      socket.emit('doodle:draw', chunk);
    };

    const flush = () => {
      const active = activeRef.current;
      if (!active || !active.pending.length) return;
      emitChunk(active.stroke, active.pending);
      active.pending = [];
      active.lastEmit = performance.now();
    };

    function endStroke(pointerId?: number): void {
      const active = activeRef.current;
      if (!active) return;
      if (pointerId !== undefined && active.pointerId !== pointerId) return;
      flush();
      const pid = active.pointerId;
      activeRef.current = null;
      try {
        if (canvas && canvas.hasPointerCapture(pid)) canvas.releasePointerCapture(pid);
      } catch {
        /* ignore */
      }
    }

    const onDown = (e: PointerEvent) => {
      const p = propsRef.current;
      if (!p.isDrawer || p.disabled || activeRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      const pos = getPos(e.clientX, e.clientY);
      const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      const stroke: DrawStroke = { id, color: p.color, size: p.size, points: [pos.x, pos.y] };
      strokesRef.current.push(stroke);
      activeRef.current = {
        pointerId: e.pointerId,
        stroke,
        lastX: pos.x,
        lastY: pos.y,
        pending: [],
        lastEmit: performance.now(),
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      const ctx = canvas.getContext('2d');
      const { w, h, dpr } = sizeRef.current;
      if (ctx && w > 0) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = stroke.color;
        ctx.beginPath();
        ctx.arc(pos.x * w, pos.y * h, lineWidthFor(stroke.size, w) / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      emitChunk(stroke, [pos.x, pos.y]);
    };

    const onMove = (e: PointerEvent) => {
      const active = activeRef.current;
      if (!active || active.pointerId !== e.pointerId) return;
      if (propsRef.current.disabled) {
        endStroke(e.pointerId);
        return;
      }
      e.preventDefault();
      const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const samples: Array<{ clientX: number; clientY: number }> = coalesced.length ? coalesced : [e];
      const ctx = canvas.getContext('2d');
      const { w, h, dpr } = sizeRef.current;
      const pts = active.stroke.points;

      for (const sample of samples) {
        const pos = getPos(sample.clientX, sample.clientY);
        const dx = pos.x - active.lastX;
        const dy = pos.y - active.lastY;
        if (dx * dx + dy * dy < 4e-6) continue;
        pts.push(pos.x, pos.y);
        active.pending.push(pos.x, pos.y);
        if (ctx && w > 0) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.strokeStyle = active.stroke.color;
          ctx.lineWidth = lineWidthFor(active.stroke.size, w);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(active.lastX * w, active.lastY * h);
          ctx.lineTo(pos.x * w, pos.y * h);
          ctx.stroke();
        }
        active.lastX = pos.x;
        active.lastY = pos.y;
      }
      if (performance.now() - active.lastEmit >= 45) flush();
    };

    const onUp = (e: PointerEvent) => endStroke(e.pointerId);
    const onCancel = (e: PointerEvent) => endStroke(e.pointerId);

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onCancel);

    return () => {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      activeRef.current = null;
    };
  }, [renderAll]);

  // Wipe the board when a new round begins.
  useEffect(() => {
    if (lastRoundRef.current === roundKey) return;
    lastRoundRef.current = roundKey;
    activeRef.current = null;
    strokesRef.current = [];
    renderAll();
  }, [roundKey, renderAll]);

  // Remote strokes + undo/clear + sync-on-reconnect.
  useEffect(() => {
    const drawIncrement = (stroke: DrawStroke, fromIdx: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const { w, h, dpr } = sizeRef.current;
      if (!canvas || !ctx || w <= 0) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
      ctx.lineWidth = lineWidthFor(stroke.size, w);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pts = stroke.points;
      if (fromIdx === 0) {
        drawStrokeFull(ctx, stroke, w, h);
        return;
      }
      const newCount = pts.length - fromIdx;
      if (newCount <= 0) return;
      ctx.beginPath();
      ctx.moveTo(pts[fromIdx - 2] * w, pts[fromIdx - 1] * h);
      for (let i = fromIdx; i < pts.length; i += 2) {
        ctx.lineTo(pts[i] * w, pts[i + 1] * h);
      }
      ctx.stroke();
    };

    const onRemoteDraw = (chunk: DrawChunk) => {
      if (sizeRef.current.w <= 0) return;
      let stroke = strokesRef.current.find((s) => s.id === chunk.id);
      if (!stroke) {
        stroke = { id: chunk.id, color: chunk.color, size: chunk.size, points: [] };
        strokesRef.current.push(stroke);
      }
      const fromIdx = stroke.points.length;
      stroke.points.push(...chunk.points);
      drawIncrement(stroke, fromIdx);
    };

    const onUndo = ({ id }: { id: string }) => {
      const idx = strokesRef.current.findIndex((s) => s.id === id);
      if (idx === -1) return;
      strokesRef.current.splice(idx, 1);
      renderAll();
    };

    const onClear = () => {
      strokesRef.current = [];
      renderAll();
    };

    const onSync = (payload: DoodleSyncPayload) => {
      if (String(payload.round) !== roundRef.current) return;
      if (activeRef.current) return;
      strokesRef.current = payload.strokes.map((s) => ({
        id: s.id,
        color: s.color,
        size: s.size,
        points: [...s.points],
      }));
      renderAll();
    };

    socket.on('doodle:draw', onRemoteDraw);
    socket.on('doodle:undo', onUndo);
    socket.on('doodle:clear', onClear);
    socket.on('doodle:sync', onSync);
    socket.emit('doodle:requestSync');

    // Self-healing: while drawing is active, ask for the authoritative stroke
    // snapshot once a second. Any chunk that was lost or delayed on a flaky link
    // is repaired on the next sync, so the art can never stay blank.
    const syncTimer = window.setInterval(() => {
      if (!propsRef.current.disabled) socket.emit('doodle:requestSync');
    }, 1100);

    return () => {
      window.clearInterval(syncTimer);
      socket.off('doodle:draw', onRemoteDraw);
      socket.off('doodle:undo', onUndo);
      socket.off('doodle:clear', onClear);
      socket.off('doodle:sync', onSync);
    };
  }, [renderAll]);

  return (
    <div className="draw-wrap" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className={`draw-canvas ${isDrawer && !disabled ? 'is-drawing' : ''}`}
        aria-label="Drawing board"
      />
    </div>
  );
});
