# 2UP — two phones. one winner.

Head-to-head party games for two people on two phones. Share a link or a 4-letter room code, lock in, and settle it.

**Fourteen games — two phones or solo:**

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
| 💣 **Tank Tussle** | Turn-based artillery duel, best of 3. Drag back to set angle & power, lob shells over procedural hills with changing wind. Direct hits or splash damage; 20-second turns, 90-second rounds, HP tiebreak on time. Playable **solo vs CPU**. |
| 🐦 **Fowl Play** | Angry Birds-style tower-toppling race, first to 2. Both phones fling 3 birds at identical towers of pigs, wood & stone — hit a support and everything it holds tumbles. Most pigs down (then fewest birds used) wins the round. Also playable **solo** as a 3-map high-score chase (no CPU): 3 birds per map, 100 per pig plus a 500 clear bonus and 150 per unused bird. |
| 🫧 **Bubble Breaker** | 45-second score race on identical seeded 8×10 bubble boards. Tap any connected group of 2+ same-colour bubbles to pop them; bubbles fall and empty columns collapse. Big groups score big; most points wins (bubble count is the tiebreak). Also playable **solo** as a 45-second high-score run. |
| 🔢 **Merge Up** | 2048-style sliding tile puzzle on two independent boards (same 2-minute clock) — swipe, use arrow keys, or tap the on-screen pad to merge equal numbers; highest score wins (best tile breaks ties), or hit STOP to bank your run. Also playable **solo**. |
| 🎴 **Memory Match** | One shared 4×4 board of eight icon pairs, players alternate flipping two cards. A match stays face-up and keeps the turn; a miss flips back and passes the turn. Most pairs wins (fewer flips breaks ties). Hidden cards never leak to the client. Also playable **solo**. |
| 🔴 **Drop Four** | Connect Four duel on a 7×6 board, best of 3 rounds. Tap a column to drop a disc; first to line up four (any direction) takes the round, with full-board/timeout fallbacks. 15-second turn clock, 60-second round clock. |

Plus: **🎲 Surprise Me** random game picker for the host, a **series leader crown** on the winner screen once someone leads by 3+ wins, QR/link invites, rematch voting, pause-on-drop reconnect and a live "SERIES" tally across rematches and game swaps. Tank shells, tower collapses and bubble boards use deterministic simulations in `shared/src/arcade.ts` shared by the server (or browser host) and both phones, so trajectories and physics match frame-for-frame. Merge, Memory and Drop Four logic lives in pure shared helpers in `shared/src/party.ts`.

## 🎮 Solo arcade

Tap **PLAY SOLO** on the landing screen — no room code, no second phone. **Five games are solo-ready**:

- **Vs CPU (built-in bot rival):** **Tank Tussle**. The CPU plays slot 2 inside the authoritative engine and appears in the normal duel header, HP bars and final cards as 🤖 CPU; the series strip tracks You vs CPU across rematches (reset when you change game).
  - *Tank Tussle CPU:* scans legal angle/power arcs against the live terrain and wind; takes its best hit about 52% of the time, otherwise lands a near miss (sometimes small splash). It thinks for 1.0–1.6s before firing.
- **High-score runs:** **Fowl Play** (3-map solo chase — no CPU rival: clear each tower with 3 birds per map; 100 per pig, 500 clear bonus + 150 per unused bird; running out of birds or time ends the run), **Bubble Breaker**, **Merge Up** and **Memory Match** (also shown with a `1P` badge in duo lobbies) — finish a run or beat the clock and chase a **local personal best** stored in `localStorage` (`twoup.soloBest.v1`).

Solo runs use the same authoritative engine as duo play: `Room.solo` skips the second human seat, starts instantly (no countdown), and restarts immediately on **Run it back**. Score runs end on their natural finish (board cleared, out of birds, no moves left, STOP run, or the map clock) and show the **NICE RUN.** winner card with personal bests, while Tank duels use the full rival winner card. Only games flagged `solo: true` appear in Solo mode; the Node server and the serverless Pages host share the same rules. The primary PLAY button sits above the scrollable game list so mobile browser bottom bars can’t hide it.

**The whole app is a single-viewport shell with no vertical page scrolling:** landing, lobby, countdown, every game and both winner screens lock to `100dvh` with `body` overflow hidden. On the landing/entry screen the layout compacts on shorter phones (hero chips hide below 720px tall); the duo lobby keeps its header, matchup, lock-in button and leave link fixed while only the game-card picker scrolls inside its own panel.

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
- Presence: guests send a 2-second ping; the host pauses the game and holds the seat if a guest goes quiet. Guests rejoin with their `sessionStorage` secret.
- Resilience: brokers rotate the logical client id on reconnect and QoS 0 MQTT bursts can drop frames, so guests re-bind with the host after reconnecting and the host re-broadcasts the latest authoritative state once a second — a lost game-over or turn frame self-heals instead of freezing a phone.
- The host announces `room:closed` on leave/pagehide.
- Preview the static build locally with `node scripts/serve-docs.mjs` → http://127.0.0.1:4100/2up/.
- Redeploy after changes: `npm run build:pages`, commit `docs/`, push. GitHub Pages is configured to serve `/docs` from `main`.

## Project layout

```
2up/
├─ shared/src/          Game types, socket protocol, constants, quiz + doodle + mind content, pure logic
│  ├─ types.ts
│  ├─ logic.ts          scoring helpers, fuzzy guess matching, hint patterns, prompt/quiz pickers
│  ├─ arcade.ts         Tank Tussle ballistics, Fowl Play topple sim, Bubble Breaker grid logic (server + client)
│  ├─ party.ts          Merge Up 2048 slides, Memory deck shuffle, Drop Four gravity + win lines
│  ├─ sling-data.ts     Three hand-built Fowl Play tower layouts with held/supported dependencies
│  ├─ quiz-data.ts      121 trivia seeds across 8 categories
│  ├─ doodle-data.ts    120 drawable prompts across 3 difficulty tiers
│  └─ mind-data.ts      40 preference prompts with 4 options each
├─ server/src/
│  ├─ room.ts           In-memory rooms, authoritative game state machines, paused tick loop
│  └─ index.ts          Express static host + Socket.IO wiring + /healthz
├─ web/src/
│  ├─ App.tsx           Socket lifecycle, session rejoin, screen switching, backdrops
│  ├─ screens/          Landing, SoloLobby, Lobby, Countdown, GameScreen, Winner
│  ├─ games/            QuizClash, DoodleDash, TapBattle, QuickDraw, MindMatch, ColorEcho, GridGrab, Showdown, TankTussle, FowlPlay, BubbleBreaker, MergeUp, MemoryMatch, DropFour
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
| `npm run test:wave4` | Drives Drop Four (two scripted rounds), Memory Match (shared board, hidden-card leak check), Merge Up (slides, swipe, STOP) plus the full solo flow for Bubble / Memory / Merge, personal bests and non-scroll checks at 390×844 and 360×640 |
| `npm run test:solo-cpu` | Solo acceptance: Tank Tussle best-of-3 vs the CPU bot + Fowl Play 3-map score chase (clear bonuses, perfect 3000 run, personal best, out-of-birds run end) + PLAY button pinned above the scrolling solo list |
| `npm run validate:shared` | Content + pure-logic integrity checks (quiz/doodle/mind pools, hints, fuzzy matching, catalog, Web Crypto helpers, terrain fairness, tower collapse closure, bubble gravity solver, merge slides, memory deck, Drop Four lines) |
| `node scripts/doodle-sync-test.mjs` | Two touch phones draw & solve two rounds; checks stroke sync in both directions (supports `DROP_B_DRAW=1` to prove self-healing) |
| `node scripts/serve-docs.mjs` | Preview the built `docs/` at http://127.0.0.1:4100/2up/ |

## Platform notes

- **Haptics:** use `navigator.vibrate`. Android Chrome supports it; iOS Safari blocks it, so the UI falls back to sound and visuals (the settings menu says so when unsupported). Both can be toggled in the settings menu and are remembered.
- **Safe-area guard:** some edge-to-edge in-app browsers report an oversized `env(safe-area-inset-top)` (100px+) that shoves the header down. `web/src/lib/safeArea.ts` measures the raw insets, preserves real notch values (≤64px top / ≤48px bottom, capped to 56/34px), and replaces absurd values with a 10px/6px pad; CSS `min(env(...))` acts as a no-JS fallback. Landing also compacts below 800px tall and hides the decorative game chips so the name card always fits on one screen.
- **Visible-viewport sizing:** in-app browser sheets can report `100dvh` as the full screen even though the visible webview is shorter (hiding game fields and controls under the bottom toolbar). `applyViewportHeight()` writes the real `innerHeight` / `visualViewport.height` (minimum of both) to `--app-height` on load, resize, orientation change and visual-viewport resize, and the app shell + every screen (`.app-layer .screen`) size from that variable. Game boards use container queries, so they shrink to keep the whole arena, helper text and buttons inside the visible webview. The same measurement toggles `html.vp-compact` (≤820px) so the landing header/cards compact even when CSS height media queries see a taller browser viewport, and the landing content is top-aligned directly under the topbar (no vertical-centering gap).
- **Soft keyboard:** focusing the name/code field adds `html.is-typing` (`web/src/lib/typingMode.ts`), which releases the landing into normal document flow so the browser can shrink/pan and the form scrolls above the keyboard; the viewport meta uses `interactive-widget=resizes-content`. Blurring restores the fixed one-screen layout and resets scroll.
- **Reduced motion:** the Three.js backdrop and CSS animations back off when `prefers-reduced-motion: reduce` is set.
- **No accounts, no tracking, no cookies.** Profile name/icon and preferences live in `localStorage`.
- **Performance:** the Three.js backdrop pauses when the tab is hidden and is unmounted during the two reflex games (which have their own lightweight WebGL orb / solid gradients).
