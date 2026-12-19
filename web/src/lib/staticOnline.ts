import mqtt, { type MqttClient } from 'mqtt';
import {
  formatRoomCode,
  secureRandomString,
  type AuthAck,
  type CreateRoomPayload,
  type GameAction,
  type GameId,
  type ProfilePayload,
  type Slot,
} from '@shared/index';
import { GameHub, type Room } from '../../../server/src/room';

/**
 * Serverless online mode — used for the static GitHub Pages build.
 *
 * One player's browser (the host) runs the authoritative GameHub from the
 * same codebase as the Node server. Messages travel over a public MQTT broker
 * (EMQX, WSS). Guests only send intents; the host validates everything and
 * broadcasts personalized state, so the rules cannot be tampered with by the
 * guest browser. Trades vs. the Node server: no accounts or servers needed,
 * but the host tab must stay open and the host's own taps have less latency.
 */

const BROKER_URL = 'wss://broker.emqx.io:8084/mqtt';
const TOPIC_PREFIX = 'twoup-online/v2/';
const AUTH_TIMEOUT_MS = 4500;
const GUEST_TIMEOUT_MS = 7000;

const topicIn = (code: string): string => `${TOPIC_PREFIX}${code}/in`;
const topicOut = (code: string): string => `${TOPIC_PREFIX}${code}/out`;

type Listener = (...args: unknown[]) => void;
type AuthCallback = (res: AuthAck) => void;

interface InMessage {
  kind?: string;
  from?: string;
  slot?: Slot;
  secret?: string;
  profile?: Partial<ProfilePayload>;
  event?: string;
  data?: unknown;
}

interface OutMessage {
  to?: string;
  event?: string;
  data?: unknown;
}

interface FakeSocket {
  data: Record<string, unknown>;
  leave: (code?: string) => void;
}

function newClientId(): string {
  return 'c' + secureRandomString(12).replace(/[^a-zA-Z0-9]/g, 'x');
}

function mqttClientId(): string {
  // MQTT 3.1.1 recommends <= 23 chars; broker is MQTT 5 but stay conservative.
  return '2up_' + secureRandomString(10).replace(/[^a-zA-Z0-9]/g, 'y').slice(0, 16);
}

class StaticOnlineTransport {
  private readonly listeners = new Map<string, Set<Listener>>();
  private mqttClient: MqttClient | null = null;
  private mqttConnected = false;
  /** Logical id for this tab; rotated on every broker reconnect to disown stale packets. */
  private clientId = newClientId();

  /* ---- host side ---- */
  private hub: GameHub | null = null;
  private hostCode: string | null = null;
  private hostClientId = '';
  private hostWatchTimer: number | null = null;
  private readonly fakeSockets = new Map<string, FakeSocket>();
  private guestLastSeen: Partial<Record<Slot, number>> = {};
  private readonly onHostPageHide = (): void => {
    if (this.hostCode) {
      this.pub(topicOut(this.hostCode), { to: '*', event: 'room:closed', data: null });
    }
  };

  /* ---- guest side ---- */
  private guestRoomCode: string | null = null;
  private guestSession: { code: string; slot: Slot; secret: string } | null = null;
  private guestHeartbeatTimer: number | null = null;
  private readonly onGuestPageHide = (): void => {
    if (this.guestSession) {
      this.pub(topicIn(this.guestSession.code), { kind: 'bye', from: this.clientId });
    }
  };

  private pendingAuth: { resolve: (res: AuthAck) => void; timer: number } | null = null;

  /* ------------------------------------------------------------------ */
  /* Socket.IO-compatible surface                                        */
  /* ------------------------------------------------------------------ */

  get connected(): boolean {
    return this.mqttConnected;
  }

  get volatile(): { emit: (event: string, ...args: unknown[]) => void } {
    return { emit: (event, ...args) => this.emit(event, ...args) };
  }

  on(event: string, fn: Listener): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn);
    return this;
  }

  off(event: string, fn?: Listener): this {
    if (!fn) this.listeners.delete(event);
    else this.listeners.get(event)?.delete(fn);
    return this;
  }

  connect(): void {
    if (!this.mqttClient) {
      this.ensureClient();
      return;
    }
    if (!this.mqttClient.connected && !this.mqttClient.reconnecting) {
      this.mqttClient.reconnect();
    }
  }

  emit(event: string, ...args: unknown[]): void {
    let ack: ((res: unknown) => void) | undefined;
    if (args.length && typeof args[args.length - 1] === 'function') {
      ack = args.pop() as (res: unknown) => void;
    }
    const data = args[0];
    this.handleEmit(event, data, ack);
  }

  private dispatch(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(...args);
      } catch (err) {
        console.error(err);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Broker plumbing                                                     */
  /* ------------------------------------------------------------------ */

  private ensureClient(): void {
    if (this.mqttClient) return;
    const client = mqtt.connect(BROKER_URL, {
      clientId: mqttClientId(),
      keepalive: 20,
      clean: true,
      reconnectPeriod: 1500,
      connectTimeout: 15000,
    });
    this.mqttClient = client;
    client.on('connect', () => {
      void this.onBrokerConnect();
    });
    client.on('close', () => this.onBrokerDisconnect());
    client.on('offline', () => this.onBrokerDisconnect());
    client.on('message', (topic, payload) => this.onBrokerMessage(topic, payload.toString()));
    client.on('error', () => {
      /* mqtt.js retries automatically; the UI reflects `connected` */
    });
  }

  private async onBrokerConnect(): Promise<void> {
    this.mqttConnected = true;
    this.clientId = newClientId();
    try {
      if (this.hostCode && this.hub) {
        this.hostClientId = this.clientId;
        const room = this.hub.getRoom(this.hostCode);
        const hostPlayer = room?.players[0];
        if (hostPlayer) hostPlayer.socketId = this.hostClientId;
        this.fakeSockets.set(this.hostClientId, { data: {}, leave: () => {} });
        await this.subscribe(topicIn(this.hostCode));
      } else if (this.guestRoomCode ?? this.guestSession?.code) {
        const code = (this.guestRoomCode ?? this.guestSession?.code) as string;
        await this.subscribe(topicOut(code));
        // Our logical id rotates on reconnect; re-bind this tab with the host
        // so personalized state broadcasts keep reaching us.
        const session = this.guestSession;
        if (session && session.code === code) {
          this.pub(topicIn(code), {
            kind: 'rejoin',
            from: this.clientId,
            slot: session.slot,
            secret: session.secret,
          });
        }
      }
    } catch {
      /* ignore subscribe errors; rejoin/retry handles it */
    }
    this.dispatch('connect');
  }

  private onBrokerDisconnect(): void {
    if (!this.mqttConnected) return;
    this.mqttConnected = false;
    this.dispatch('disconnect');
  }

  private subscribe(topic: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const client = this.mqttClient;
      if (!client) {
        reject(new Error('No broker client'));
        return;
      }
      client.subscribe(topic, { qos: 0 }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  /** Runs immediately when the broker is connected, otherwise waits briefly for (re)connect. */
  private whenConnected(action: () => void, onTimeout?: () => void, timeoutMs = 7000): void {
    if (this.mqttConnected) {
      action();
      return;
    }
    let settled = false;
    const cleanup = (): void => {
      window.clearTimeout(timer);
      this.off('connect', onConnect);
    };
    const onConnect = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      action();
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      onTimeout?.();
    }, timeoutMs);
    this.on('connect', onConnect);
    this.connect();
  }

  private pub(topic: string, message: InMessage | OutMessage): void {
    this.mqttClient?.publish(topic, JSON.stringify(message), { qos: 0 });
  }

  private onBrokerMessage(topic: string, raw: string): void {
    let message: InMessage & OutMessage;
    try {
      message = JSON.parse(raw) as InMessage & OutMessage;
    } catch {
      return;
    }
    if (!message || typeof message !== 'object') return;

    if (this.hostCode && topic === topicIn(this.hostCode)) {
      this.handleHostIncoming(message as InMessage);
    } else if (this.guestRoomCode && topic === topicOut(this.guestRoomCode)) {
      this.handleGuestIncoming(message as OutMessage);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Host: runs GameHub locally                                          */
  /* ------------------------------------------------------------------ */

  private makeIoShim(): unknown {
    const deliver = (event: string, payload: unknown, target: string): void => {
      const code = this.hostCode;
      if (!code) return;
      if (target === code) {
        this.dispatch(event, payload);
        this.pub(topicOut(code), { to: '*', event, data: payload });
      } else if (target === this.hostClientId) {
        this.dispatch(event, payload);
      } else {
        this.pub(topicOut(code), { to: target, event, data: payload });
      }
    };
    return {
      to: (target: string) => ({
        emit: (event: string, payload: unknown) => deliver(event, payload, target),
        volatile: { emit: (event: string, payload: unknown) => deliver(event, payload, target) },
      }),
      sockets: { sockets: this.fakeSockets },
    };
  }

  private hostCreate(profile: CreateRoomPayload, ack?: AuthCallback): void {
    if (!this.mqttConnected) {
      this.whenConnected(
        () => this.hostCreate(profile, ack),
        () => ack?.({ ok: false, error: 'Couldn’t reach the online relay — check your connection and try again.' }),
      );
      return;
    }
    this.closeHostRoom(false);
    this.guestLeave(false);

    const hub = new GameHub(this.makeIoShim() as ConstructorParameters<typeof GameHub>[0]);
    const res = hub.createRoom(profile ?? { name: '', icon: '👾' });
    if ('error' in res) {
      ack?.({ ok: false, error: res.error });
      return;
    }
    hub.start();
    this.hub = hub;
    this.hostCode = res.room.code;
    this.hostClientId = this.clientId;
    this.guestLastSeen = {};
    this.fakeSockets.clear();
    this.fakeSockets.set(this.hostClientId, { data: {}, leave: () => {} });

    const hostPlayer = res.player;
    hostPlayer.socketId = this.hostClientId;
    hostPlayer.connected = true;

    void this.subscribe(topicIn(res.room.code)).catch(() => {});
    window.addEventListener('pagehide', this.onHostPageHide);
    this.hostWatchTimer = window.setInterval(() => this.watchGuests(), 1000);

    hub.playerAttached(res.room, hostPlayer);
    ack?.({ ok: true, code: res.room.code, slot: 1, secret: hostPlayer.secret });
  }

  private watchGuests(): void {
    const hub = this.hub;
    const code = this.hostCode;
    if (!hub || !code) return;
    const room = hub.getRoom(code);
    if (!room) return;
    const now = Date.now();
    for (const slot of [1, 2] as const) {
      const player = room.players[slot - 1];
      if (!player || !player.connected) continue;
      const seen = this.guestLastSeen[slot];
      if (!seen) continue;
      if (now - seen > GUEST_TIMEOUT_MS) {
        hub.playerDisconnected(room, slot);
      }
    }
    // Public MQTT is QoS 0 and can drop a burst of state frames; re-send the
    // authoritative state once a second so guests (and a lost game-over / turn
    // frame in particular) always self-heal.
    const fresh = hub.getRoom(code);
    if (fresh) hub.broadcast(fresh);
  }

  private sendAuth(to: string, res: AuthAck): void {
    if (!this.hostCode) return;
    this.pub(topicOut(this.hostCode), { to, event: 'auth', data: res });
  }

  private handleHostIncoming(msg: InMessage): void {
    const hub = this.hub;
    const code = this.hostCode;
    if (!hub || !code) return;
    const from = typeof msg.from === 'string' ? msg.from : '';
    if (!from) return;

    if (msg.kind === 'join') {
      const res = hub.joinRoom(code, msg.profile ?? {});
      if ('error' in res) {
        this.sendAuth(from, { ok: false, error: res.error });
        return;
      }
      const player = res.player;
      player.socketId = from;
      player.connected = true;
      player.disconnectedAt = null;
      this.fakeSockets.set(from, { data: {}, leave: () => {} });
      this.guestLastSeen[player.slot] = Date.now();
      this.sendAuth(from, { ok: true, code, slot: player.slot, secret: player.secret });
      hub.playerAttached(res.room, player);
      if (res.room.phase === 'playing' && res.room.game?.gameId === 'doodle') {
        hub.sendDoodleSync(res.room, from);
      }
      return;
    }

    if (msg.kind === 'rejoin') {
      const res = hub.rejoinRoom(code, msg.slot, msg.secret);
      if ('error' in res) {
        this.sendAuth(from, { ok: false, error: 'That room has closed.' });
        return;
      }
      const player = res.player;
      player.socketId = from;
      player.connected = true;
      player.disconnectedAt = null;
      this.fakeSockets.set(from, { data: {}, leave: () => {} });
      this.guestLastSeen[player.slot] = Date.now();
      this.sendAuth(from, { ok: true, code, slot: player.slot, secret: player.secret });
      hub.playerAttached(res.room, player);
      if (res.room.phase === 'playing' && res.room.game?.gameId === 'doodle') {
        hub.sendDoodleSync(res.room, from);
      }
      return;
    }

    const room = hub.getRoom(code);
    if (!room) return;
    const player = room.players.find((p) => p && p.socketId === from);
    if (!player) return;

    if (msg.kind === 'ping') {
      this.guestLastSeen[player.slot] = Date.now();
      return;
    }
    if (msg.kind === 'bye') {
      this.fakeSockets.delete(from);
      hub.leaveRoom(room, player.slot);
      delete this.guestLastSeen[player.slot];
      return;
    }
    if (msg.kind === 'event' && typeof msg.event === 'string') {
      this.guestLastSeen[player.slot] = Date.now();
      this.applyRoomEvent(room, player.slot, msg.event, msg.data);
    }
  }

  private applyRoomEvent(room: Room, slot: Slot, event: string, data: unknown): void {
    const hub = this.hub;
    if (!hub) return;
    switch (event) {
      case 'room:setGame':
        hub.setGame(room, slot, (data as { gameId?: GameId } | undefined)?.gameId);
        break;
      case 'room:ready':
        hub.setReady(room, slot, Boolean((data as { ready?: boolean } | undefined)?.ready));
        break;
      case 'room:rematch':
        hub.requestRematch(room, slot);
        break;
      case 'room:changeGame':
        hub.changeGame(room);
        break;
      case 'room:leave': {
        const player = room.players[slot - 1];
        if (player?.socketId) this.fakeSockets.delete(player.socketId);
        hub.leaveRoom(room, slot);
        delete this.guestLastSeen[slot];
        break;
      }
      case 'game:action':
        hub.handleAction(room, slot, data as GameAction);
        break;
      case 'doodle:draw':
        hub.handleDrawChunk(room, slot, data);
        break;
      case 'doodle:undo':
        hub.handleUndo(room, slot);
        break;
      case 'doodle:clear':
        hub.handleClear(room, slot);
        break;
      case 'doodle:requestSync': {
        const player = room.players[slot - 1];
        if (player?.socketId) hub.sendDoodleSync(room, player.socketId);
        break;
      }
      default:
        break;
    }
  }

  private hostEmitSelf(event: string, data: unknown): void {
    const hub = this.hub;
    const room = this.hostCode ? hub?.getRoom(this.hostCode) : undefined;
    if (!hub || !room) return;
    this.applyRoomEvent(room, 1, event, data);
  }

  private closeHostRoom(notifyGuests: boolean): void {
    if (this.hostWatchTimer !== null) {
      window.clearInterval(this.hostWatchTimer);
      this.hostWatchTimer = null;
    }
    window.removeEventListener('pagehide', this.onHostPageHide);
    const code = this.hostCode;
    if (code && notifyGuests) {
      this.pub(topicOut(code), { to: '*', event: 'room:closed', data: null });
    }
    if (code) this.mqttClient?.unsubscribe(topicIn(code));
    if (this.hub) {
      this.hub.stop();
      this.hub = null;
    }
    this.hostCode = null;
    this.hostClientId = '';
    this.guestLastSeen = {};
    this.fakeSockets.clear();
  }

  /* ------------------------------------------------------------------ */
  /* Guest: sends intents to the host                                    */
  /* ------------------------------------------------------------------ */

  private awaitAuth(callback: AuthCallback, timeoutError?: string): void {
    if (this.pendingAuth) {
      window.clearTimeout(this.pendingAuth.timer);
      this.pendingAuth.resolve({ ok: false, error: 'Cancelled.' });
      this.pendingAuth = null;
    }
    const timer = window.setTimeout(() => {
      if (!this.pendingAuth) return;
      this.pendingAuth = null;
      callback({
        ok: false,
        error: timeoutError ?? 'No answer from that room. Check the code, or ask the host to reopen it.',
      });
    }, AUTH_TIMEOUT_MS);
    this.pendingAuth = { resolve: callback, timer };
  }

  private setGuestSession(session: { code: string; slot: Slot; secret: string }): void {
    this.guestSession = session;
    window.addEventListener('pagehide', this.onGuestPageHide);
    if (this.guestHeartbeatTimer !== null) window.clearInterval(this.guestHeartbeatTimer);
    this.guestHeartbeatTimer = window.setInterval(() => {
      if (this.guestSession && this.mqttConnected) {
        this.pub(topicIn(this.guestSession.code), { kind: 'ping', from: this.clientId });
      }
    }, 2000);
  }

  private resetGuest(): void {
    if (this.guestHeartbeatTimer !== null) {
      window.clearInterval(this.guestHeartbeatTimer);
      this.guestHeartbeatTimer = null;
    }
    window.removeEventListener('pagehide', this.onGuestPageHide);
    this.guestSession = null;
    this.guestRoomCode = null;
  }

  private guestJoin(rawCode: string, payload: ProfilePayload, ack?: AuthCallback): void {
    const code = formatRoomCode(String(rawCode ?? '')).slice(0, 4);
    if (code.length !== 4) {
      ack?.({ ok: false, error: 'Room codes are 4 characters. Check the invite link or ask your rival.' });
      return;
    }
    if (!this.mqttConnected || !this.mqttClient) {
      this.whenConnected(
        () => this.guestJoin(rawCode, payload, ack),
        () => ack?.({ ok: false, error: 'Couldn’t reach the online relay — check your connection and try again.' }),
      );
      return;
    }
    this.guestLeave(false);
    this.guestRoomCode = code;
    const from = this.clientId;
    void this.subscribe(topicOut(code))
      .then(() => {
        this.pub(topicIn(code), {
          kind: 'join',
          from,
          profile: { name: payload?.name, icon: payload?.icon },
        });
        this.awaitAuth((res) => {
          if (res.ok) this.setGuestSession({ code: res.code, slot: res.slot, secret: res.secret });
          ack?.(res);
        });
      })
      .catch(() => ack?.({ ok: false, error: 'Connection hiccup — try again.' }));
  }

  private guestRejoin(session: { code: string; slot: Slot; secret: string }, ack?: AuthCallback): void {
    const code = formatRoomCode(String(session?.code ?? '')).slice(0, 4);
    if (code.length !== 4 || !session.secret) {
      ack?.({ ok: false, error: 'That room has closed.' });
      return;
    }
    if (!this.mqttConnected || !this.mqttClient) {
      this.whenConnected(
        () => this.guestRejoin(session, ack),
        () => ack?.({ ok: false, error: 'Still reconnecting…' }),
      );
      return;
    }
    this.guestLeave(false);
    this.guestRoomCode = code;
    const from = this.clientId;
    void this.subscribe(topicOut(code))
      .then(() => {
        this.pub(topicIn(code), { kind: 'rejoin', from, slot: session.slot, secret: session.secret });
        this.awaitAuth(
          (res) => {
            if (res.ok) this.setGuestSession({ code: res.code, slot: res.slot, secret: res.secret });
            ack?.(res);
          },
          'That room has closed.',
        );
      })
      .catch(() => ack?.({ ok: false, error: 'That room has closed.' }));
  }

  private guestSendEvent(event: string, data: unknown): void {
    const session = this.guestSession;
    if (!session) return;
    if (event === 'room:leave') {
      this.guestLeave(true);
      return;
    }
    this.pub(topicIn(session.code), { kind: 'event', from: this.clientId, event, data });
  }

  private guestLeave(notifyHost: boolean): void {
    const code = this.guestSession?.code ?? this.guestRoomCode;
    if (code) {
      if (notifyHost) this.pub(topicIn(code), { kind: 'bye', from: this.clientId });
      this.mqttClient?.unsubscribe(topicOut(code));
    }
    this.resetGuest();
  }

  private handleGuestIncoming(msg: OutMessage): void {
    if (msg.event === 'auth') {
      if (msg.to !== this.clientId) return;
      const pending = this.pendingAuth;
      if (!pending) return;
      window.clearTimeout(pending.timer);
      this.pendingAuth = null;
      pending.resolve(msg.data as AuthAck);
      return;
    }
    if (msg.to !== '*' && msg.to !== this.clientId) return;
    if (msg.event === 'room:closed') {
      this.guestLeave(false);
      this.dispatch('room:closed');
      return;
    }
    if (typeof msg.event === 'string') this.dispatch(msg.event, msg.data);
  }

  /* ------------------------------------------------------------------ */
  /* Incoming API calls                                                  */
  /* ------------------------------------------------------------------ */

  private handleEmit(event: string, data: unknown, ack?: (res: unknown) => void): void {
    switch (event) {
      case 'room:create':
        this.hostCreate((data ?? { name: '', icon: '👾' }) as CreateRoomPayload, ack as AuthCallback | undefined);
        return;
      case 'room:join': {
        const payload = (data ?? {}) as ProfilePayload & { code?: string };
        this.guestJoin(String(payload.code ?? ''), payload, ack as AuthCallback | undefined);
        return;
      }
      case 'room:rejoin': {
        const session = (data ?? {}) as { code: string; slot: Slot; secret: string };
        if (
          this.hostCode &&
          this.hub &&
          formatRoomCode(String(session.code ?? '')) === this.hostCode &&
          session.slot === 1
        ) {
          const hostPlayer = this.hub.getRoom(this.hostCode)?.players[0];
          ack?.({
            ok: true,
            code: this.hostCode,
            slot: 1,
            secret: hostPlayer?.secret ?? session.secret,
          });
          return;
        }
        this.guestRejoin(session, ack as AuthCallback | undefined);
        return;
      }
      case 'room:leave':
        if (this.hostCode && this.hub) this.closeHostRoom(true);
        else if (this.guestSession) this.guestLeave(true);
        return;
      default:
        if (this.hostCode && this.hub) this.hostEmitSelf(event, data);
        else if (this.guestSession) this.guestSendEvent(event, data);
    }
  }
}

export const staticOnline = new StaticOnlineTransport();
