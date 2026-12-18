import { ICON_CHOICES, type Slot } from '@shared/index';

export interface StoredSession {
  code: string;
  slot: Slot;
  secret: string;
}

const SESSION_KEY = '2up.session';
const PROFILE_KEY = '2up.profile';

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof data.code === 'string' &&
      (data.slot === 1 || data.slot === 2) &&
      typeof data.secret === 'string'
    ) {
      return { code: data.code, slot: data.slot, secret: data.secret };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function saveSession(session: StoredSession | null): void {
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export interface Profile {
  name: string;
  icon: string;
}

export function randomIcon(): string {
  return ICON_CHOICES[Math.floor(Math.random() * ICON_CHOICES.length)];
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const data = JSON.parse(raw) as Partial<Profile>;
      return {
        name: typeof data.name === 'string' ? data.name.slice(0, 14) : '',
        icon:
          typeof data.icon === 'string' && (ICON_CHOICES as readonly string[]).includes(data.icon)
            ? data.icon
            : randomIcon(),
      };
    }
  } catch {
    /* ignore */
  }
  return { name: '', icon: randomIcon() };
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* ignore */
  }
}

/** Room code from an invite link like /?room=ABCD. */
export function roomCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  } catch {
    return '';
  }
}

export function clearRoomFromUrl(): void {
  try {
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  } catch {
    /* ignore */
  }
}
