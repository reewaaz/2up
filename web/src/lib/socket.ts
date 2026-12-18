import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@shared/index';

/**
 * Same-origin Socket.IO connection.
 * - Dev: Vite proxies /socket.io to the local server on :4000.
 * - Prod: the Node server serves the web build and Socket.IO from one origin.
 */
export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io({
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 450,
  reconnectionDelayMax: 3000,
  timeout: 10_000,
});
