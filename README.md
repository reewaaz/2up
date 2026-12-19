# 2UP — two phones. one winner.

Head-to-head party games for two people on two phones. Share a link or a 4-letter room code, lock in, and settle it.

**Eleven games, one session rivalry:**

| Game | What happens |
| --- | --- |
| 🧠 **Quiz Clash** | 8 speed-trivia rounds from 121 general-knowledge questions. Same question on both phones, +100 for correct, up to +50 speed bonus, +50 streak bonus at 3+. |
| ✏️ **Doodle Dash** | 6 alternating draw-and-guess rounds from 120 prompts (easy / medium / hard). Live stroke streaming, progressive letter hints, fuzzy guess matching, self-healing sync. |
| ⚡ **Tap Battle** | Best-of-3 tap frenzy. A live tug-of-war backdrop, a 3D orb that squashes on every tap, and haptic buzzes. |
| 💥 **Quick Draw** | First to 5. Wait for green, tap first, don't false-start. Tracks reaction times in milliseconds. |
| 🔮 **Mind Match** | 8 alternating-reader rounds from 40 preference prompts. Picker secretly picks a fave (or lies); Reader predicts it. Read = +120 for Reader, fooled = +80 for Picker. |
| 🌈 **Color Echo** | Simon-style memory race, first to 3. Watch a glowing 4-pad sequence with musical notes, repeat it before your rival; lengths grow 3 → 4 → 5… Wrong pad = out for the round. |
| 🧩 **Grid Grab** | Turn-based 4×4 connect-3 duel, first to 2 rounds. Claim a tile per turn (9-second shot clock), line up three in a row; board-full/timeout falls back to tile count. |
| ✊ **Showdown** | Rock-paper-scissors, first to 3. Pick a hand before the 6-second timer, slam-in reveal, ties replay, AFK gives the round away. |
| 💣 **Tank Tussle** | Turn-based artillery duel, best of 3. Drag back to set angle & power, lob shells over procedural hills with changing wind. Direct hits or splash damage; 20-second turns, 90-second rounds, HP tiebreak on time. |
| 🐦 **Fowl Play** | Angry Birds-style tower-toppling race, first to 2. Both phones fling 3 birds at identical towers of pigs, wood & stone — hit a support and everything it holds tumbles. Most pigs down (then fewest birds used) wins the round. |
| 🫧 **Bubble Breaker** | 45-second score race on identical seeded 8×10 bubble boards. Tap any connected group of 2+ same-colour bubbles to pop them; bubbles fall and empty columns collapse. Big groups score big; most points wins (bubble count is the tiebreak). |

Plus: **🎲 Surprise Me** random game picker for the host, a **series leader crown** on the winner screen once someone leads by 3+ wins, QR/link invites, rematch voting, pause-on-drop reconnect and a live "SERIES" tally across rematches and game swaps. Tank shells, tower collapses and bubble boards use deterministic simulations in `shared/src/arcade.ts` shared by the server (or browser host) and both phones, so trajectories and physics match frame-for-frame.

Built for phones: portrait-first, safe-area aware, installable PWA, synthesized WebAudio sound, `navigator.vibrate` haptics, and a Three.js backdrop of glossy floating shapes. Scores persist across rematches and game swaps in a room ("SERIES · Alex 2 — 1 Sam").

## ▶ Play online now

**https://reewaaz.github.io/2up/**

Open it on both phones — no install, no accounts. One player taps **Start a room**, the other scans the QR / opens the invite link (or types the 4-letter code). The GitHub Pages build runs the zero-server online mode described below.

Two online modes share the same UI and rules:

| Mode | Where | How realtime works | Good to know |
| --- | --- | --- | --- |
| **Static online** (default live link) | GitHub Pages (`docs/`) | The host tab runs the authoritative `GameHub` in-browser; messages travel over the public EMQX MQTT broker (WSS). | Zero hosting cost, always awake. Host must keep the tab open (refresh closes the room). Guest refresh auto-rejoins. Slightly higher latency than a dedicated server — host has an edge in Quick Draw. Rooms are casual/public-topic; don't share secrets. |
| **Full server** (premium) | Render free web service | Authoritative Node + Socket.IO server; see one-click deploy below. | Best latency and fairness, both tabs can refresh/reconnect, pauses the game on drops. Sleeps after ~15 min idle. |

---

## Run locally

```bash
npm install
npm run dev
```

- Web (Vite): http://localhost:5173
- Socket.IO server: http://localhost:4000 (Vite proxies `/socket.io` to it)

Open the site in two browser tabs or on two phones on the same Wi-Fi (`http://<your-lan-ip>:5173`). To test with two tabs in the same browser, the session lives in `sessionStorage`, so each tab is its own player.

### Production build (single service)

```bash
npm run build
npm start
```

This builds the web app into `dist-web/` and bundles the server into `server/dist/index.js`. The server then serves the web app and Socket.IO from one origin on `PORT` (default `4000`):

- http://localhost:4000
- Health check: `/healthz`

## Deploy for free (public link)

The app is designed as **one Node web service** — no database, no separate frontend host.

### One-click blueprint (repo already pushed)

Open **https://render.com/deploy?repo=https://github.com/reewaaz/2up**

Sign in with GitHub when prompted, approve access to the `2up` repo, and Render reads `render.yaml` automatically (free plan, Node runtime, health check at `/healthz`). After the first build finishes you get a permanent `https://<service>.onrender.com` link.

### Manual setup

1. Push this folder to a GitHub repository.
2. On [Render](https://render.com): **New → Web Service**, pick the repo. Render can also read `render.yaml`.
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Health check path: `/healthz`
   - Instance type: Free
3. Open the `https://<your-service>.onrender.com` URL on both phones and share the room link or QR code.

**Free-tier notes**

- Render's free instance sleeps after ~15 minutes of inactivity; the first request after that takes roughly 30–60 seconds to wake. A free uptime monitor (e.g. UptimeRobot or cron-job.org) pinging `/healthz` every 10 minutes keeps it warm.
- Everything is in-memory: rooms vanish on restart, which is fine for casual sessions.
- HTTPS/WSS is provided by Render automatically. No CORS setup is needed because the web app and Socket.IO share one origin.
- Render's blueprint schema occasionally changes; if `render.yaml` isn't recognized, set the build/start commands above manually.

## How online play works

- **Rooms:** 4-letter codes (no ambiguous `I/O/0/1`), plus shareable `/?room=CODE` links and a QR code.
- **Server-authoritative:** timers, answers (correct answers never reach the client before reveal), tap counts, and reaction times are all computed on the server over Socket.IO.
- **Pause & reconnect:** if a player drops mid-game, the game clock pauses and their seat is held for 30 seconds. Refreshing the tab rejoins automatically via a secret stored in `sessionStorage`. After 30 s the seat opens up and the room returns to the lobby.
- **Drawing sync:** the drawer streams normalized stroke chunks (~22 Hz) as reliable (non-volatile) events. The guesser's canvas also pulls the authoritative stroke snapshot once a second while drawing, so lost or delayed chunks on flaky connections self-heal — the art can never stay blank.
- **Rematch & series:** both players tap "Run it back" to restart the same game; "Change game" returns to the lobby with the series score intact.

### Serverless online mode (GitHub Pages)

Built with `npm run build:pages` into `docs/` (`VITE_STATIC_ONLINE=1`, base `/2up/`) and served by GitHub Pages.

- `web/src/lib/staticOnline.ts` exposes the same socket-shaped API the UI already uses, backed by MQTT topics (`twoup-online/v2/<CODE>/in|out`).
- The host instantiates the exact same `GameHub` class from `server/src/room.ts` in the browser; guest browsers only send intents (`join`, actions, drawing chunks) and receive validated, personalized state. Rules cannot be bypassed by the guest.
- Presence: guests send a 2-second ping; the host pauses the game and holds the seat if a guest goes quiet. Guests rejoin with their `sessionStorage` secret. The host announces `room:closed` on leave/pagehide.
- Preview the static build locally with `node scripts/serve-docs.mjs` → http://127.0.0.1:4100/2up/.
- Redeploy after changes: `npm run build:pages`, commit `docs/`, push. GitHub Pages is configured to serve `/docs` from `main`.

## Project layout

```
2up/
├─ shared/src/          Game types, socket protocol, constants, quiz + doodle + mind content, pure logic
│  ├─ types.ts
│  ├─ logic.ts          scoring helpers, fuzzy guess matching, hint patterns, prompt/quiz pickers
│  ├─ arcade.ts         Tank Tussle ballistics, Fowl Play topple sim, Bubble Breaker grid logic (server + client)
│  ├─ sling-data.ts     Three hand-built Fowl Play tower layouts with held/supported dependencies
│  ├─ quiz-data.ts      121 trivia seeds across 8 categories
│  ├─ doodle-data.ts    120 drawable prompts across 3 difficulty tiers
│  └─ mind-data.ts      40 preference prompts with 4 options each
├─ server/src/
│  ├─ room.ts           In-memory rooms, authoritative game state machines, paused tick loop
│  └─ index.ts          Express static host + Socket.IO wiring + /healthz
├─ web/src/
│  ├─ App.tsx           Socket lifecycle, session rejoin, screen switching, backdrops
│  ├─ screens/          Landing, Lobby, Countdown, GameScreen, Winner
│  ├─ games/            QuizClash, DoodleDash, TapBattle, QuickDraw, MindMatch, ColorEcho, GridGrab, Showdown, TankTussle, FowlPlay, BubbleBreaker
│  ├─ components/       VibeScene (three.js backdrop), TapOrb, DrawingBoard, VersusHeader, …
│  ├─ lib/              socket (Socket.IO / serverless switch), staticOnline (MQTT host-authoritative), sound synth, haptics, prefs, storage, hooks
│  └─ styles.css        Full design system (no CSS framework)
├─ docs/                Built static site served by GitHub Pages
├─ scripts/             e2e + sync + QA scripts (Playwright against system Chrome), build/serve pages, icons
├─ render.yaml          Free Render blueprint
└─ package.json
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite + server with hot reload |
| `npm run build` | Build web (`dist-web/`) and server (`server/dist/`) |
| `npm start` | Serve production build from one port |
| `npm run build:pages` | Build the static GitHub Pages version into `docs/` (serverless MQTT transport, base `/2up/`) |
| `npm run typecheck` | Strict TypeScript check across shared/server/web |
| `npm run test:e2e` | Full two-phone Playwright run (needs the server running and system Chrome) |
| `npm run test:new-games` | Drives the first arcade wave end-to-end (Surprise Me, Mind Match, Color Echo, Grid Grab, Showdown, series crown) |
| `npm run test:arcade` | Drives the physics/puzzle wave end-to-end (Tank Tussle best-of-3 with computed artillery shots, Fowl Play two-shot tower clears, Bubble Breaker full dual-board pop race) — supports `ONLY=bubble,tank,sling` |
| `npm run validate:shared` | Content + pure-logic integrity checks (quiz/doodle/mind pools, hints, fuzzy matching, catalog, Web Crypto helpers, terrain fairness, tower collapse closure, bubble gravity solver) |
| `node scripts/doodle-sync-test.mjs` | Two touch phones draw & solve two rounds; checks stroke sync in both directions (supports `DROP_B_DRAW=1` to prove self-healing) |
| `node scripts/serve-docs.mjs` | Preview the built `docs/` at http://127.0.0.1:4100/2up/ |

## Platform notes

- **Haptics:** use `navigator.vibrate`. Android Chrome supports it; iOS Safari blocks it, so the UI falls back to sound and visuals (the settings menu says so when unsupported). Both can be toggled in the settings menu and are remembered.
- **Reduced motion:** the Three.js backdrop and CSS animations back off when `prefers-reduced-motion: reduce` is set.
- **No accounts, no tracking, no cookies.** Profile name/icon and preferences live in `localStorage`.
- **Performance:** the Three.js backdrop pauses when the tab is hidden and is unmounted during the two reflex games (which have their own lightweight WebGL orb / solid gradients).
