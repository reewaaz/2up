import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameId, PublicRoom } from '@shared/index';
import { socket } from './lib/socket';
import { loadSession, saveSession, type Profile, type StoredSession } from './lib/storage';
import { VibeScene } from './components/VibeScene';
import {
  BootScreen,
  OpponentAwayOverlay,
  ReconnectOverlay,
  RejoinSplash,
  Toast,
} from './components/Overlays';
import { Landing } from './screens/Landing';
import { Lobby } from './screens/Lobby';
import { SoloLobby } from './screens/SoloLobby';
import { Countdown } from './screens/Countdown';
import { GameScreen } from './screens/GameScreen';
import { Winner } from './screens/Winner';

function computeBackdrop(room: PublicRoom | null): string {
  if (!room) return 'none';
  if (room.phase === 'gameover') return 'ink';
  if (room.phase === 'playing' && room.game) {
    const g = room.game;
    if (g.gameId === 'tap') return 'tap';
    if (g.gameId === 'quickdraw') {
      if (g.phase === 'wait') return 'qd-wait';
      if (g.phase === 'go') return 'qd-go';
      const r = g.result;
      if (!r || r.reason === 'timeout') return 'qd-timeout';
      return r.winnerSlot === room.youSlot ? 'qd-win' : 'qd-lose';
    }
  }
  return 'none';
}

export default function App() {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession());
  const [room, setRoom] = useState<PublicRoom | null>(null);
  const [connected, setConnected] = useState<boolean>(socket.connected);
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      const stored = sessionRef.current;
      if (!stored) {
        setBooting(false);
        return;
      }
      socket.emit('room:rejoin', stored, (res) => {
        if (res.ok) {
          const next: StoredSession = { code: res.code, slot: res.slot, secret: res.secret };
          setSession(next);
          saveSession(next);
          sessionRef.current = next;
        } else {
          setSession(null);
          saveSession(null);
          sessionRef.current = null;
          setRoom(null);
          showToast('That room has closed. Start a new one!');
        }
        setBooting(false);
      });
    };

    const onDisconnect = () => {
      setConnected(false);
    };

    const onState = (state: PublicRoom) => {
      setRoom(state);
      setBooting(false);
    };

    const onRoomClosed = () => {
      sessionRef.current = null;
      setSession(null);
      saveSession(null);
      setRoom(null);
      setBooting(false);
      showToast('The host closed the room.');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('room:state', onState);
    socket.on('room:closed', onRoomClosed);

    if (socket.connected) {
      setConnected(true);
      onConnect();
    } else {
      socket.connect();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('room:state', onState);
      socket.off('room:closed', onRoomClosed);
    };
  }, [showToast]);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const createRoom = useCallback(
    (profile: Profile, solo = false) => {
      socket.emit('room:create', { ...profile, ...(solo ? { solo: true } : {}) }, (res) => {
        if (res.ok) {
          const next: StoredSession = { code: res.code, slot: res.slot, secret: res.secret };
          sessionRef.current = next;
          setSession(next);
          saveSession(next);
        } else {
          showToast(res.error);
        }
      });
    },
    [showToast],
  );

  const createSolo = useCallback(
    (profile: Profile) => {
      createRoom(profile, true);
    },
    [createRoom],
  );

  const joinRoom = useCallback(
    (code: string, profile: Profile) => {
      socket.emit('room:join', { code, ...profile }, (res) => {
        if (res.ok) {
          const next: StoredSession = { code: res.code, slot: res.slot, secret: res.secret };
          sessionRef.current = next;
          setSession(next);
          saveSession(next);
        } else {
          showToast(res.error);
        }
      });
    },
    [showToast],
  );

  const leaveRoom = useCallback(() => {
    socket.emit('room:leave');
    sessionRef.current = null;
    setSession(null);
    saveSession(null);
    setRoom(null);
  }, []);

  const setGame = useCallback((gameId: GameId) => {
    socket.emit('room:setGame', { gameId });
  }, []);
  const setReady = useCallback((ready: boolean) => {
    socket.emit('room:ready', { ready });
  }, []);
  const rematch = useCallback(() => {
    socket.emit('room:rematch');
  }, []);
  const changeGame = useCallback(() => {
    socket.emit('room:changeGame');
  }, []);

  const backdrop = computeBackdrop(room);
  const tapGame = room?.phase === 'playing' && room.game?.gameId === 'tap' ? room.game : null;
  const tapShare = tapGame ? (tapGame.taps[0] + 2) / (tapGame.taps[0] + tapGame.taps[1] + 4) : 0.5;
  const tapSplit = Math.round(Math.min(0.86, Math.max(0.14, tapShare)) * 100);
  const hideVibe =
    room?.phase === 'playing' && (room.gameId === 'tap' || room.gameId === 'quickdraw');

  const opponent = room?.players.find((p) => p.slot !== room.youSlot);
  const showAway = Boolean(connected && room && room.phase !== 'lobby' && opponent && !opponent.connected);

  let screen;
  if (room) {
    if (room.phase === 'lobby') {
      screen = room.solo ? (
        <SoloLobby
          room={room}
          onSetGame={setGame}
          onStart={() => setReady(true)}
          onLeave={leaveRoom}
        />
      ) : (
        <Lobby
          room={room}
          onSetGame={setGame}
          onReady={setReady}
          onLeave={leaveRoom}
          notify={showToast}
        />
      );
    } else if (room.phase === 'countdown') {
      screen = <Countdown room={room} />;
    } else if (room.phase === 'playing') {
      screen = <GameScreen room={room} />;
    } else {
      screen = (
        <Winner
          key={`${room.code}-${room.gameover?.gameId ?? 'game'}-${room.series[0]}-${room.series[1]}`}
          room={room}
          onRematch={rematch}
          onChangeGame={changeGame}
          onLeave={leaveRoom}
        />
      );
    }
  } else if (booting || session) {
    screen = connected ? <RejoinSplash /> : <BootScreen onRetry={() => socket.connect()} />;
  } else {
    screen = (
      <Landing connected={connected} onCreate={createRoom} onJoin={joinRoom} onSolo={createSolo} />
    );
  }

  return (
    <div className="app">
      <div className="bg-blobs" aria-hidden="true">
        <div className="blob blob-1" />
        <div className="blob blob-2" />
        <div className="blob blob-3" />
        <div className="blob blob-4" />
      </div>

      {backdrop === 'tap' && tapGame ? (
        <div className="backdrop backdrop-tap" aria-hidden="true">
          <div className="tap-side tap-side-p1" style={{ width: `${tapSplit}%` }} />
          <div className="tap-side tap-side-p2" />
        </div>
      ) : backdrop !== 'none' ? (
        <div className={`backdrop backdrop-${backdrop}`} aria-hidden="true" />
      ) : null}

      {!hideVibe && <VibeScene />}
      <div className="grain" aria-hidden="true" />

      <div className="app-layer">{screen}</div>

      <Toast message={toast} />
      {session && connected === false && room && <ReconnectOverlay code={room.code} />}
      {showAway && room && <OpponentAwayOverlay room={room} />}
    </div>
  );
}
