# Avoid the Killer — Application Map & Architecture Guide

> **Purpose of this document:** A complete, self-contained map of the **Avoid the Killer** web app for someone (or an AI agent) who **does not have access to the source files**. It explains what the app is, every screen and phase, how the UI looks and behaves, all game rules and edge cases, the matching engine, and the client/server architecture.

---

## 1. What the Application Is

**Avoid the Killer** is a Jackbox-style **TV + Phone** local party game for **4–10 players** (minimum 2 players to start, plus optional AI bots for solo testing).

### Core Loop
1. **Host opens the TV screen** (a laptop/browser hooked up to a TV) and creates a room with a 4-letter code + QR code.
2. **Players join on their phones** via the mobile browser (no install needed) on the same Wi-Fi network.
3. **Spin the Wheel:** The TV spins a wheel of players to pick this round's **Killer**.
4. **Read the Prompt:** Everyone sees a prompt tied to a short YouTube clip (e.g. *"Name a colour you see in the clip"*).
5. **Watch the Clip:** The TV plays a timestamp-bounded YouTube clip (typically 14–18 seconds).
6. **Secret Phone Answers:** All alive survivors **and** the Killer privately type **1 free-text answer** on their phones before the timer runs out.
7. **Reveal & Eliminate:** The TV slams the Killer's answer onto the screen. Any survivor whose answer matches the Killer's (including synonyms, plurals, and spelling typos) is **eliminated**. The Killer is always safe that round.
8. **Ghost Killers:** Eliminated players stay on the wheel and can still be picked as a **Ghost Killer** in later rounds.
9. **Endgame Narrowing:** As fewer players remain alive, the game automatically switches from wide-pool clips (many colours/objects) to medium-pool clips to **50/50 endgame clips** (only 2 valid answers) to force eliminations.
10. **Winner:** Last survivor standing wins.

### Tech Stack
- **Frontend:** React 19 + TypeScript + Vite (`http://localhost:5173` in dev), custom CSS design system (`src/index.css`), Lucide icons, HTML5 Canvas wheel, YouTube IFrame API, Web Audio API synthesized sound effects, `qrcode` library.
- **Backend:** Node.js + Express 5 + Socket.IO (`http://localhost:3001` in dev; serves built static files on a single port in production).
- **Persistence:** Rooms are stored **in-memory** on the server. Clip packs are persisted to a local JSON file (`data/clips.json`).

---

## 2. How to Run & Test

| Mode | Command | URLs |
|---|---|---|
| **Development** | `npm run dev` | Frontend: `http://localhost:5173` (proxies `/api` & `/socket.io` to backend `:3001`) |
| **Production** | `npm run build` then `NODE_ENV=production npm start` | Single server on `http://localhost:3001` (and prints the Wi-Fi LAN URL) |
| **Tests / Checks** | `npm test` / `npm run typecheck` | Vitest unit tests for answer matching & game state machine |

**Solo Testing Tips (no extra phones required):**
- On `/tv`, click **Open Phone Tab on This PC** to open a player controller in another tab, and click **+ Add Bot Player** to add AI players that automatically pick valid answers during the `ANSWER` phase.
- The TV host has **Skip** controls in every timed phase (`Skip to Prompt`, `Play Clip Now`, `Start Answers`, `End Timer & Reveal Now`, `Reveal Killer's Answer Now`) for rapid testing.

---

## 3. Site Map & Page-by-Page Breakdown

The app uses client-side History API routing with **4 top-level routes**:

| Route | Role | Target Device |
|---|---|---|
| `/` | **Home / Mode Launcher** | Any screen |
| `/tv` or `/tv/:roomCode` | **TV Host Screen** (shared game stage) | TV / Laptop / Desktop (16:9 widescreen) |
| `/play` or `/play?room=XXXX` or `/play/:roomCode` | **Phone Controller** (private player screen) | Mobile phone (portrait, `max-width: 480px`) |
| `/clips` | **Clip Pack Studio** (CRUD editor + tester) | Laptop / Desktop |

---

### Page 1: Home Launcher (`/`)
A centered landing page designed to route users quickly:
- **Top Badges:** `4–10 PLAYERS`, `TV + PHONES PARTY GAME`, `LAST SURVIVOR WINS`.
- **Hero Title:** Giant `AVOID THE KILLER` display heading (white-to-crimson gradient) + 2-line pitch.
- **3 Action Cards (responsive grid):**
  1. **Host on TV** (crimson accent) → navigates to `/tv`.
  2. **Join on Phone** (cyan accent) → navigates to `/play`.
  3. **Clip Pack Studio** (gold accent) → navigates to `/clips`.
- **Bottom Info Strip:** 3 short callouts explaining *Ghost Killers*, *Endgame Narrowing*, and *Solo Testing Ready*.

---

### Page 2: TV Host Screen (`/tv`, `/tv/:roomCode`)

Automatically creates a new 4-letter room on mount (or reattaches via `sessionStorage` / URL `:roomCode`).

**Persistent Top Bar (visible across all phases):**
- Left: `AVOID THE KILLER` logo, `ROOM XXXX` gold badge, `ROUND N` badge (once started), `X / Y ALIVE` cyan badge (once started).
- Right: `Clip Pack (N)` button (in Lobby only), Mute/Unmute SFX toggle button, `Exit` button (returns to `/` and clears saved room).

Below the top bar, the TV renders **7 distinct game phases**:

#### Phase 1: `LOBBY`
Two-column layout (`380px` left sidebar + fluid right stage; stacks on narrow screens):
- **Left Column — Join Card:**
  - `JOIN ON YOUR PHONE` label + giant monospace gold room code (e.g. `K7QM`).
  - Scannable white-framed QR code pointing to `http://<LAN-IP>:<port>/play?room=XXXX`.
  - Clickable/readable monospace LAN URL box.
  - `Open Phone Tab on This PC` button (opens `/play?room=XXXX` in a new tab).
- **Left Column — Game Settings Panel:**
  - **Answer Timer:** `15s` / `20s` (default) / `30s` segmented buttons.
  - **Ghost Killers:** Checkbox (default **ON**) — eliminated players stay on the wheel.
  - **Strict Valid Answers:** Checkbox (default **OFF**) — auto-eliminates answers not in the clip's valid list.
- **Right Column — Players Roster (`0 / 10`):**
  - Header with `+ Add Bot Player` button.
  - Empty state dashed box when 0 players, or responsive grid of colour-bordered player cards showing emoji avatar, name, status (`READY`, `AI BOT`, or `RECONNECTING…`), and a trash-can kick button.
  - Footer showing total clips loaded and crimson `START GAME` button (enabled at 2+ players).

#### Phase 2: `WHEEL`
- Centered stage with `ROUND N` badge and (if ghosts exist) `💀 ELIMINATED PLAYERS ARE STILL ON THE WHEEL` violet badge.
- **460×460 Animated HTML5 Canvas Wheel:**
  - Each eligible player gets an equal slice coloured with their player colour (eliminated Ghost Killers appear in dark violet with a `💀` prefix).
  - Gold rim pegs, center knife hub (`🔪`), crimson pointer arrow at top that physically kicks as slices pass under it, paired with Web Audio tick SFX.
  - Spins for **4.6 seconds** with quintic ease-out deceleration, then plays a heavy synth sting and slams a glowing result card below the wheel: `🔪 KILLER CHOSEN` (crimson) or `👻 GHOST KILLER CHOSEN` (violet) + player's avatar and name.
  - Holds for **2.0 seconds**, then auto-advances to `PROMPT`.
- Host control: `Skip to Prompt` button.

#### Phase 3: `PROMPT`
- Centered dramatic reveal of the upcoming question before the video starts.
- Badges: Tier indicator (`EARLY ROUND • WIDE POOL` cyan, `MIDGAME • NARROWING POOL` gold, or `ENDGAME • 50/50 POOL` crimson) + Killer badge.
- Large glowing cyan-bordered panel displaying `"<Prompt>"` in giant text + optional gold hint subtitle.
- Auto-advances to `CLIP` after **4.5 seconds** (countdown shown) + `Play Clip Now` skip button.

#### Phase 4: `CLIP`
- Compact top banner reminding everyone of the **Prompt** + who the **Killer** is.
- **16:9 YouTube IFrame Embed** (`YouTubeClipPlayer`):
  - Seeks to `startSeconds`, autoplays, polls playback position every 120ms, pauses precisely at `endSeconds`, and notifies the server to begin `ANSWER`.
  - **Autoplay fallback:** If the browser blocks unmuted autoplay, displays a blurred overlay with a pulsing crimson `PLAY CLIP` button.
  - **Error fallback:** If a YouTube video blocks embedding or fails, shows a clean warning with an `Open on YouTube ↗` link and `Continue to Answers` button.
- Bottom bar: cyan-to-crimson gradient progress bar, `Ns left` counter, host `Replay` button, and `Start Answers` button.

#### Phase 5: `ANSWER`
- Header: `SUBMIT ON YOUR PHONES NOW!` + prompt text.
- Giant monospace countdown timer (turns glowing crimson and plays urgent audio ticks in the last 5 seconds).
- **Live Lock-In Grid:** Displays cards for all alive survivors + the Killer (even if the Killer is a ghost). Each card shows avatar, name, role badge (`SURVIVOR` / `🔪 KILLER` / `👻 GHOST KILLER`), and live status (`Typing on phone…` vs glowing emerald/crimson `✓ LOCKED IN`). Answers stay hidden until reveal.
- Advances immediately to `REVEAL` once all required players lock in, or when the timer expires. Host also has `End Timer & Reveal Now`.

#### Phase 6: `REVEAL`
- **Top Killer Banner:**
  - Shows Killer badge + prompt.
  - **Suspense beat (2.4s):** Initially displays `LOCKING KILLER'S TARGET…` with a `Reveal Killer's Answer Now` skip button.
  - **Slam Reveal:** Plays a horror-style synth sting and reveals `THE KILLER CHOSE` in huge display type (showing canonical answer, plus original typed text if normalised, or timeout auto-pick notice).
- **Outcome Banner (appears after reveal):**
  - `💀 N PLAYER(S) ELIMINATED!` (crimson)
  - `🛡️ NOBODY MATCHED THE KILLER — EVERYONE SURVIVES!` (emerald)
  - `⚡ TOTAL WIPEOUT BY GHOST KILLER — SUDDEN DEATH! EVERYONE SURVIVES THIS ROUND!` (gold)
  - `🏆 ONLY ONE SURVIVOR REMAINS!` (gold)
- **Survivor Answer Cards Grid:**
  - One card per alive survivor (Killer is omitted from this grid since Killer is safe).
  - Once revealed, eliminated cards turn dark crimson with a shake animation + `💀 OUT` badge; safe cards get emerald border + `🛡️ SAFE` badge.
  - Shows player's raw typed answer, optional `→ Canonical` normalisation pill, `Unlisted` gold badge if not in clip's curated list, elimination reason (`Matched killer (canonical/fuzzy/exact)`, `Timed out`, or `Not a valid answer for clip`), and `Host Override` violet badge if manually toggled.
  - Every card has an `Override → Mark Safe` / `Override → Eliminate` button so the host can resolve disputes on the fly (recomputes alive status, kill counts, and winner immediately).
- Bottom CTA: `NEXT ROUND (N ALIVE) →` or `CROWN WINNER`.

#### Phase 7: `GAME_OVER`
- Floating gold trophy icon + `LAST SURVIVOR STANDING` + giant winner name & avatar + rounds survived count.
- **Match Standings & Most Deadly Killers** panel: all players sorted by kill count (`🔪 N`), showing who won (`🏆 WINNER`) and which round everyone else was eliminated (`Out Round N`).
- Bottom actions: `PLAY AGAIN` (restarts immediately with same players) and `Back to Lobby` (returns everyone to `LOBBY` to edit settings or add/remove players).

---

### Page 3: Phone Controller (`/play`, `/play?room=XXXX`)

Designed specifically for portrait mobile screens (`max-width: 480px`, `100dvh`).

#### Unjoined State (Join Form)
- `AVOID THE KILLER` header + `Phone Controller` subtitle.
- 4-character uppercase `ROOM CODE` input (auto-filled if opened from QR code `?room=XXXX`).
- `YOUR NAME` input (max 16 chars).
- `JOIN GAME` crimson button + `Back to Home`.
- Stores `{ code, playerId, name }` in `sessionStorage` so refreshing or brief Wi-Fi drops automatically reconnect the player to their seat.

#### Joined State — Persistent Compact Header
- Left: player avatar, name, `ROOM XXXX`.
- Right: `ALIVE` (emerald) or `💀 GHOST` (violet) status badge + `Leave` button (in Lobby only).

#### Phone View per Phase
- **`LOBBY`:** Big avatar confirmation (`YOU'RE IN!`), player count badge, "Look at the TV screen."
- **`WHEEL`:** While spinning → `🎡 EYES ON THE TV!`. Once the spin finishes (client-synced to `spinStartedAt + spinDurationMs`) → reveals role-specific alert:
  - Killer: crimson/violet glowing card `🔪 YOU ARE THE KILLER!` / `👻 YOU ARE THE GHOST KILLER!` ("You're safe this round. Pick an answer that traps other players!").
  - Alive Survivor: cyan card `🛡️ AVOID THE KILLER!`.
  - Eliminated Spectator: `👻 SPECTATING THIS ROUND`.
- **`PROMPT` / `CLIP`:** Top role reminder banner + large card showing the prompt and hint so players can re-read the prompt while watching the TV.
- **`ANSWER`:**
  - Role badge + countdown seconds + shrinking progress bar (crimson for Killer, cyan for Survivor).
  - Prompt reminder box.
  - **If alive or Killer:** Free-text input (auto-focused, max 60 chars) + full-width `LOCK IN ANSWER` button. Once submitted, switches to a green/crimson `ANSWER LOCKED IN` confirmation showing their submitted text.
  - **If eliminated & not Killer:** `💀 Sitting this round out` card.
- **`REVEAL`:**
  - Before Killer answer slams → `🥁 LOOK AT THE TV!`.
  - After reveal:
    - Killer sees `🔪 YOU CAUGHT N!` / `NOBODY MATCHED YOU!` / `TOTAL WIPEOUT — SUDDEN DEATH!`.
    - Survivors see either crimson shaking `💀 ELIMINATED!` (reminding them they can still spin as Ghost Killer) or emerald `🛡️ YOU SURVIVED!`.
- **`GAME_OVER`:** Gold `🏆 YOU WON!` (if winner) or `GAME OVER` naming the winner, plus personal stats (`🔪 N KILLS`, `KILLER N×`).

---

### Page 4: Clip Pack Studio (`/clips`)

A full browser-based authoring tool backed directly by `data/clips.json`:
- **Top Bar:** Clip count badge, `Export JSON`, `Import JSON` (replaces pack), `Host Game` (`/tv`), `Home` (`/`).
- **Left Sidebar:** `+ New YouTube Clip` button + scrollable list of all clips with tier badge (`wide` / `medium` / `narrow`), timestamp range (`35s–51s`), title, and prompt.
- **Right Editor Panel:**
  - Title, Round Tier dropdown (`wide`, `medium`, `narrow`), YouTube URL or 11-char ID input, `START (SEC)`, `END (SEC)`, and live `Preview` button (mounts inline `YouTubeClipPlayer` to verify timestamps & embeddability).
  - Prompt text + optional Subtitle/Hint.
  - Dynamic table of **Canonical Answers** and **Comma-separated Aliases/Synonyms**.
  - **Live Test Normaliser Sandbox:** Type messy player inputs (e.g. `"dark gren"`, `"a bunny"`) and immediately see which canonical answer it resolves to.
  - `Save Clip` & `Delete` buttons (writes directly to `data/clips.json` on disk).

---

## 4. Visual Design System & Audio

> Helpful context if you are planning visual or UX changes.

### Aesthetic Direction
Currently styled as a **dark neon thriller / game-show stage** (high-contrast dark backgrounds so it looks crisp on a living room TV in dim lighting, with bright semantic accents for instant readability from across a couch).

### Colour Tokens (`src/index.css`)
| Role | Hex | Usage |
|---|---|---|
| Deep Background | `#090910` | Page canvas with subtle radial crimson (top) & cyan (bottom-right) ambient glows |
| Card Surface | `#181828` → `#12121e` | Gradient dark panels with subtle `rgba(255,255,255,0.09)` borders |
| Razor Crimson | `#ff2a55` | Killer identity, primary CTAs, eliminations, urgent timers |
| Electric Cyan | `#00e5ff` | Survivor identity, prompts, phone join actions, `wide` tier |
| Acid Gold | `#ffd166` | Room codes, winner/trophy highlights, `medium` tier, warnings |
| Toxic Emerald | `#22c55e` | Safe/survived states, locked-in survivor confirmation |
| Neon Violet | `#a855f7` | Ghost Killers (eliminated players still on the wheel), host overrides |

### Typography (Google Fonts)
- **Display / Impact:** `Bebas Neue` (uppercase titles, giant reveal words, room headers)
- **Headings / UI:** `Space Grotesk` (prompts, player names, section headers)
- **Body:** `Inter` (descriptions, settings, labels)
- **Monospace:** `JetBrains Mono` (room codes, timers, timestamps, URLs)

### Player Identity
Up to 10 players automatically receive unique colours from a 10-colour neon palette and unique emoji avatars (`🦊 🐙 🐯 👽 🤖 🦄 🐸 🦖 🦉 🐲`).

### Synthesized Web Audio SFX (`src/lib/sound.ts`)
Zero external audio files; everything is generated live via Web Audio API oscillators (with a TV mute toggle):
- `wheelTick` (pitch-modulated clicks per wheel peg)
- `killerChosen` (heavy bass drop + warning chord)
- `promptAppear` (rising chime)
- `lockIn` (phone answer confirmation chime)
- `countdownTick` (last 5 seconds, higher pitch at ≤ 3s)
- `revealSting` (dramatic horror chord)
- `eliminated` / `survived` / `victory` (outcome stings & fanfare)

---

## 5. Game Rules, State Machine & Edge Cases

### Phase Flow & Timers
```
LOBBY ──(Host starts, ≥2 players)──▶ WHEEL (4.6s spin + 2.0s hold)
  ▲                                        │
  │                                        ▼
  │                                  PROMPT (4.5s)
  │                                        │
  │                                        ▼
  │                                  CLIP (YouTube start→end)
  │                                        │
  │                                        ▼
  │                                 ANSWER (15s/20s/30s or all submitted)
  │                                        │
  │                                        ▼
  │                                 REVEAL (2.4s suspense → host clicks Next)
  │                                    │       │
  │                      (>1 alive) ───┘       └─── (≤1 alive)
  │                          │                         │
  │                          ▼                         ▼
  └────(Back to Lobby)───[next round]              GAME_OVER
```

### Key Rules & Edge Cases Handled
1. **Endgame Narrowing (Clip Selection):**
   - `5+` players alive → prefers `wide` → `medium` → `narrow`.
   - `3–4` players alive → prefers `medium` → `wide` → `narrow`.
   - `2` players alive → prefers `narrow` (50/50s) → `medium` → `wide`.
   - Tracks `usedClipIds` per match so clips don't repeat until the entire pack is exhausted.
2. **Killer Fairness & Ghost Killers:**
   - When `allowGhostKillers` is ON (default), all players (alive + dead) appear on the wheel.
   - Avoids picking the exact same Killer two rounds in a row whenever the wheel has ≥ 3 players.
   - The Killer is always safe that round (cannot be eliminated while acting as Killer).
3. **Multiple Matches:** If the Killer matches multiple survivors, **all** matching survivors are eliminated at once (unless that would leave 0 alive).
4. **Sudden Death Wipeout Guard:** If a **Ghost Killer** matches *every* remaining alive player (which would leave 0 survivors), nobody is eliminated; the round is flagged `SUDDEN_DEATH_WIPEOUT` and everyone plays another round.
5. **Zero Matches:** If nobody matches the Killer, nobody is eliminated (`NO_MATCHES`) and the game moves to the next round with a fresh wheel spin and clip.
6. **Timeouts:**
   - Survivor fails to submit before timer ends → eliminated (`TIMED_OUT`).
   - Killer fails to submit → server auto-picks a random canonical answer from the clip's `validAnswers` pool so the round still plays out.
7. **Host Overrides:** During `REVEAL`, the server stores a pre-round snapshot (`alive`, `eliminatedRound`, `kills`). Clicking Override on any survivor card cleanly recomputes the entire round outcome from that snapshot, so overrides can be toggled back and forth without corrupting kill counts or winner detection.
8. **Disconnection & Rejoin:** Players disconnecting mid-game are marked `connected: false` but remain in the match; rejoining via session or the same name reattaches them seamlessly.

---

## 6. Smart Answer Matching Engine (`shared/matching.ts`)

Every submitted free-text answer passes through a 4-stage resolution pipeline against the current clip's curated `validAnswers` (`{ canonical, aliases[] }`):

1. **Text Normalisation:** Lowercases, strips accents/diacritics, removes apostrophes & punctuation, collapses whitespace, and strips leading filler words (`a`, `an`, `the`, `colour`, `color`). Also generates a singularized form (`flowers` → `flower`, `berries` → `berry`).
2. **Exact / Alias Match:** Checks normalised and singularized forms against every `canonical` and `alias` entry for the clip (handles synonyms like `"crimson"` → `Red`, `"gray"` → `Grey`, `"girl"` → `Female`).
3. **Modifier Phrase Match:** For multi-word answers (e.g. `"bright red"`, `"big fluffy rabbit"`), checks if tokens uniquely match **exactly one** canonical answer. If it mentions two different canonicals (e.g. `"blue green"`), it refuses to guess and marks it unlisted.
4. **Typo-Tolerant Fuzzy Match (Levenshtein):**
   - Length ≥ 6: up to edit distance 2 (`"turqoise"` → `Blue`).
   - Length 4–5 (or 3 vs 4): up to edit distance 1 (`"gren"` → `Green`, `"yello"` → `Yellow`).
   - Short words (≤ 3 chars): edit distance 0 (prevents false positives like `"bed"` matching `"red"`).
   - Ties broken slightly in favour of matching first & last characters (`"gren"` resolves to `Green` over `Grey`).
5. **Comparing Survivor vs Killer:**
   - If both resolved to a canonical answer → match iff canonicals are equal (`method: 'canonical'`).
   - If either is unlisted free-text → falls back to direct exact/singular (`'exact'`) or fuzzy (`'fuzzy'`) comparison between the two strings.

---

## 7. Starter Clip Pack (`data/clips.json`)

The app ships with **15 verified embeddable YouTube clips** (Blender Open Movies, Costa Rica 4K wildlife, Me at the Zoo):

| Tier | Count | Example Prompts | Pool Size |
|---|---|---|---|
| **Wide** (Early: 5–10 alive) | 6 clips | *"Name a colour you see in the clip"*, *"Name an animal or creature you see"*, *"Name a thing or object you see"*, *"Name a colour on someone's clothes or gear"* | 10–12 canonical answers each |
| **Medium** (Mid: 3–4 alive) | 5 clips | *"Name an animal you see"*, *"Name something visible in the landscape"*, *"Name a piece of clothing, gear, or feature on the girl"* | 5–7 canonical answers each |
| **Narrow** (Endgame: 2 alive) | 4 clips | *"Llama or Penguin?"*, *"Human or Dog?"*, *"Name a gender of a character shown"*, *"Human or Robot?"* | **2 canonical answers (50/50)** |

---

## 8. Technical Architecture Reference

### File Structure
```
Avoid the Killer/
├── data/clips.json                 # Editable JSON clip pack (15 starter clips)
├── shared/
│   ├── types.ts                    # Shared TypeScript interfaces (RoomStatePublic, ClipDefinition, etc.)
│   └── matching.ts                 # Normalisation, synonym & Levenshtein matching engine
├── server/
│   ├── index.ts                    # Express REST API + Socket.IO server + LAN IP detection
│   ├── roomManager.ts              # Authoritative game state machine, timers, bots, overrides
│   └── clipStore.ts                # Loads, validates & saves data/clips.json
├── src/
│   ├── main.tsx & App.tsx          # Entry point & route switcher (/, /tv, /play, /clips)
│   ├── index.css                   # Design system tokens, buttons, cards, animations, responsive grids
│   ├── lib/socket.ts               # Singleton Socket.IO client
│   ├── lib/sound.ts                # Web Audio API SFX synthesizer
│   ├── components/
│   │   ├── KillerWheel.tsx         # HTML5 Canvas spinning wheel with tick SFX
│   │   ├── YouTubeClipPlayer.tsx   # YouTube IFrame API wrapper with exact start/end bounds
│   │   └── QrCodeBox.tsx           # Client-side QR code generator
│   └── pages/
│       ├── HomePage.tsx            # Launcher page
│       ├── TvHostPage.tsx          # TV screen (all 7 phases)
│       ├── PhonePlayerPage.tsx     # Mobile controller (join + all 7 phases)
│       └── ClipEditorPage.tsx      # Clip Pack Studio
└── tests/
    ├── matching.test.ts            # Unit tests for answer normalisation & matching
    └── roomManager.test.ts         # Unit tests for full round flow, endgame narrowing & wipeout guard
```

### REST Endpoints
- `GET /api/server-info` — returns `{ lanIp, port, joinBaseUrl }` for TV QR code generation.
- `GET /api/clips` — lists all clips in `data/clips.json`.
- `POST /api/clips` — validates & adds a clip.
- `PUT /api/clips/:id` — updates an existing clip.
- `DELETE /api/clips/:id` — removes a clip.
- `POST /api/clips/import` — replaces the entire clip pack with a validated JSON array.

### Socket.IO Events
- **Server → Clients (room broadcast):** `room:state` (pushes full `RoomStatePublic` snapshot on every mutation).
- **TV Host → Server:** `tv:createRoom`, `tv:reattach`, `tv:updateSettings`, `tv:addBot`, `tv:removePlayer`, `tv:startGame`, `tv:clipEnded`, `tv:skipPhase`, `tv:toggleOverride`, `tv:nextRound`, `tv:returnToLobby`.
- **Phone Player → Server:** `player:join`, `player:submitAnswer`.

---

## 9. Current MVP Scope & Known Limitations

Keep these in mind when proposing visual, UX, or gameplay changes:
- **In-memory rooms:** Restarting the Node server wipes active rooms (players must start a new room).
- **No accounts / auth:** Anyone on the local network can open `/clips` or join a room with the 4-letter code (intentional for frictionless living-room play).
- **1 answer per round:** Currently single-input per round (no multi-answer rounds like "name 4 colours" yet).
- **YouTube embed caveats:** Clips rely on internet access and YouTube videos allowing third-party embedding; browser autoplay policies may require one host click (`PLAY CLIP` overlay) before unmuted playback works.
- **No lobby avatars/colour customization yet:** Avatars and colours are auto-assigned in join order.
- **No persistent match stats/history across sessions:** Only tracked per active room.
- **TV screen is authoritative for clip playback:** Phones do not play the YouTube video — everyone watches the shared TV screen.
