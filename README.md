# Avoid the Killer

A Jackbox-style TV + Phone party game for **4–10 players** (2+ to start, plus optional AI bots for instant solo testing).

Spin the wheel to pick a Killer, watch a YouTube clip on the TV, submit your answer privately on your phone — **match the Killer and you're eliminated.** Eliminated players stay on the wheel as **Ghost Killers**. Last survivor standing wins.

## Quick Start

```bash
npm install
npm run dev
```

- **TV Screen:** Open `http://localhost:5173` and click **Host on TV**.
- **Phones (same Wi-Fi):** Scan the QR code shown on the TV lobby, or open the LAN URL displayed under the room code.
- **Solo Testing:** Click **Open Phone Tab on This PC** and **+ Add Bot Player** in the TV lobby to test full rounds immediately.

## Production Single-Port Mode

```bash
npm run build
NODE_ENV=production npm start
```

Runs on `http://localhost:3001` (and prints your local Wi-Fi network URL for phones).

## Clip Pack Studio

Open `http://localhost:5173/clips` (or click **Clip Pack Studio** on the home screen) to:
- Add any YouTube video URL with exact `startSeconds` and `endSeconds` timestamps
- Preview clips live with the YouTube player
- Author canonical answers, synonyms/aliases, and round tiers (`wide`, `medium`, `narrow` for endgame 50/50s)
- Test messy player inputs live against the answer normaliser
- Export or import custom JSON clip packs (`data/clips.json`)

## Scripts

- `npm run dev` — Start Express/Socket.IO server (`:3001`) + Vite frontend (`:5173`)
- `npm run build` — Build frontend (`dist/`) and server (`dist-server/`)
- `npm run typecheck` — Typecheck frontend, shared, and server TypeScript
- `npm test` — Run unit tests (`tests/matching.test.ts`, `tests/roomManager.test.ts`)
