import { io, type Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@shared/index';
import { staticOnline } from './staticOnline';

type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Same-origin Socket.IO connection for the Node server build.
 * - Dev: Vite proxies /socket.io to the local server on :4000.
 * - Node prod: one server hosts the web build and Socket.IO.
 */
const socketIo: GameSocket = io({
  autoConnect: false,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 450,
  reconnectionDelayMax: 3000,
  timeout: 10_000,
});

/**
 * Static-hosted builds (GitHub Pages) set VITE_STATIC_ONLINE=1 and use the
 * serverless transport instead: host-authoritative GameHub in the browser +
 * public WSS MQTT broker. It exposes the same socket-shaped API.
 */
export const socket: GameSocket =
  import.meta.env.VITE_STATIC_ONLINE === '1'
    ? (staticOnline as unknown as GameSocket)
    : socketIo;
