import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type DefaultEventsMap } from 'socket.io';
import type {
  ClientToServerEvents,
  ServerToClientEvents,
  Slot,
} from '../../shared/src/index.ts';
import { GameHub, type Room, type ServerPlayer, type SocketData } from './room.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 4000;

type IO = Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>;
type IOSocket = Parameters<Parameters<IO['on']>[1]>[0];

let hub!: GameHub;

const app = express();
app.disable('x-powered-by');
app.get('/healthz', (_req, res) => {
  res.json({ ok: true, service: '2up', upSeconds: Math.round(process.uptime()), rooms: hub.rooms.size });
});

const webDist = [path.resolve(__dirname, '../../dist-web'), path.resolve(process.cwd(), 'dist-web')].find((dir) =>
  fs.existsSync(path.join(dir, 'index.html')),
);
if (webDist) {
  app.use(
    express.static(webDist, {
      index: false,
      maxAge: '1h',
    }),
  );
  app.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(webDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res
      .type('text/plain')
      .send('2UP server is running. Run `npm run dev` to start the web app, or `npm run build && npm start`.');
  });
}

const server = http.createServer(app);
const io: IO = new Server<ClientToServerEvents, ServerToClientEvents, DefaultEventsMap, SocketData>(server, {
  serveClient: false,
  pingInterval: 10_000,
  pingTimeout: 8_000,
  maxHttpBufferSize: 20_000,
});

hub = new GameHub(io);
hub.start();

function bindSocket(socket: IOSocket, room: Room, player: ServerPlayer): void {
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.slot = player.slot;
  player.socketId = socket.id;
  player.connected = true;
  player.disconnectedAt = null;
  hub.playerAttached(room, player);
  if (room.phase === 'playing' && room.game?.gameId === 'doodle') {
    hub.sendDoodleSync(room, socket.id);
  }
}

io.on('connection', (socket) => {
  const getCtx = (): { room: Room; player: ServerPlayer; slot: Slot } | null => {
    const code = socket.data.roomCode;
    const slot = socket.data.slot;
    if (!code || !slot) return null;
    const room = hub.getRoom(code);
    if (!room) return null;
    const player = room.players[slot - 1];
    if (!player || player.socketId !== socket.id) return null;
    return { room, player, slot };
  };

  const leaveCurrent = (): void => {
    const ctx = getCtx();
    if (ctx) {
      hub.leaveRoom(ctx.room, ctx.player.slot);
    } else {
      delete socket.data.roomCode;
      delete socket.data.slot;
    }
  };

  socket.on('room:create', (payload, ack) => {
    leaveCurrent();
    const res = hub.createRoom(payload && typeof payload === 'object' ? payload : {});
    if ('error' in res) {
      ack?.({ ok: false, error: res.error });
      return;
    }
    bindSocket(socket, res.room, res.player);
    ack?.({ ok: true, code: res.room.code, slot: res.player.slot, secret: res.player.secret });
  });

  socket.on('room:join', (payload, ack) => {
    const safe = payload && typeof payload === 'object' ? payload : ({ code: '' } as never);
    const code = safe.code;
    leaveCurrent();
    const res = hub.joinRoom(code, safe);
    if ('error' in res) {
      ack?.({ ok: false, error: res.error });
      return;
    }
    bindSocket(socket, res.room, res.player);
    ack?.({ ok: true, code: res.room.code, slot: res.player.slot, secret: res.player.secret });
  });

  socket.on('room:rejoin', (payload, ack) => {
    const safe = payload && typeof payload === 'object' ? payload : ({ code: '' } as never);
    const res = hub.rejoinRoom(safe.code, safe.slot, safe.secret);
    if ('error' in res) {
      ack?.({ ok: false, error: res.error });
      return;
    }
    bindSocket(socket, res.room, res.player);
    ack?.({ ok: true, code: res.room.code, slot: res.player.slot, secret: res.player.secret });
  });

  socket.on('room:setGame', (payload) => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.setGame(ctx.room, ctx.player.slot, payload?.gameId);
  });

  socket.on('room:ready', (payload) => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.setReady(ctx.room, ctx.player.slot, Boolean(payload?.ready));
  });

  socket.on('room:rematch', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.requestRematch(ctx.room, ctx.player.slot);
  });

  socket.on('room:changeGame', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.changeGame(ctx.room);
  });

  socket.on('room:leave', () => {
    leaveCurrent();
  });

  socket.on('game:action', (payload) => {
    const ctx = getCtx();
    if (!ctx || !payload || typeof payload !== 'object') return;
    hub.handleAction(ctx.room, ctx.player.slot, payload);
  });

  socket.on('doodle:draw', (chunk) => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.handleDrawChunk(ctx.room, ctx.player.slot, chunk);
  });

  // Stroke chunks already carry their stroke id; nothing else to persist.
  socket.on('doodle:end', () => {});

  socket.on('doodle:undo', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.handleUndo(ctx.room, ctx.player.slot);
  });

  socket.on('doodle:clear', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.handleClear(ctx.room, ctx.player.slot);
  });

  socket.on('doodle:requestSync', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.sendDoodleSync(ctx.room, socket.id);
  });

  socket.on('disconnect', () => {
    const ctx = getCtx();
    if (!ctx) return;
    hub.playerDisconnected(ctx.room, ctx.player.slot);
  });
});

server.listen(PORT, () => {
  console.log(`[2up] server listening on http://localhost:${PORT}`);
  console.log(`[2up] static web app: ${webDist ?? 'not built yet (use npm run dev)'}`);
});
