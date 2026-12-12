import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import type { RoomSettings, ServerInfo } from '../shared/types.js';
import { ClipStore } from './clipStore.js';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3001);
const isProduction = process.env.NODE_ENV === 'production';

function detectLanIp(): string | null {
  const nets = os.networkInterfaces();
  const preferred: string[] = [];
  const fallback: string[] = [];

  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        // Prefer typical Wi-Fi/Ethernet subnets over virtual Docker/WSL adapters
        if (/^(192\.168\.|10\.)/.test(addr.address) && !/vEthernet|WSL|Hyper-V|Docker/i.test(name)) {
          preferred.push(addr.address);
        } else {
          fallback.push(addr.address);
        }
      }
    }
  }
  return preferred[0] ?? fallback[0] ?? null;
}

const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const clipStore = new ClipStore();
const roomManager = new RoomManager({
  clipStore,
  onStateChange: (roomCode, state) => {
    io.to(roomCode).emit('room:state', state);
  },
});

// ---- REST API ----

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, clips: clipStore.list().length });
});

app.get('/api/server-info', (req, res) => {
  const externalUrl = process.env.RENDER_EXTERNAL_URL?.replace(/\/$/, '');
  const hostHeader = req.headers.host ?? `localhost:${PORT}`;
  const isLocalHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(hostHeader);
  const lanIp = isLocalHost && !externalUrl ? detectLanIp() : null;
  const reqPortMatch = hostHeader.match(/:(\d+)$/);
  const effectivePort = reqPortMatch ? Number(reqPortMatch[1]) : PORT;
  const joinBaseUrl = externalUrl
    ? externalUrl
    : lanIp
      ? `http://${lanIp}:${effectivePort}`
      : `${req.protocol}://${hostHeader}`;

  const info: ServerInfo = {
    lanIp,
    port: effectivePort,
    joinBaseUrl,
  };
  res.json(info);
});

app.get('/api/clips', (_req, res) => {
  res.json(clipStore.list());
});

app.post('/api/clips', (req, res) => {
  try {
    const created = clipStore.add(req.body);
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.put('/api/clips/:id', (req, res) => {
  try {
    const updated = clipStore.update(req.params.id, req.body);
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/clips/:id', (req, res) => {
  const removed = clipStore.remove(req.params.id);
  if (!removed) {
    res.status(404).json({ error: 'Clip not found' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/clips/import', (req, res) => {
  try {
    const clips = clipStore.replaceAll(req.body);
    res.json(clips);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ---- Socket.IO Events ----

io.on('connection', (socket) => {
  socket.on('tv:createRoom', (cb?: (res: { ok: boolean; state?: unknown; error?: string }) => void) => {
    try {
      const state = roomManager.createRoom(socket.id);
      socket.join(state.code);
      cb?.({ ok: true, state });
    } catch (err) {
      cb?.({ ok: false, error: (err as Error).message });
    }
  });

  socket.on(
    'tv:reattach',
    (
      payload: { code: string },
      cb?: (res: { ok: boolean; state?: unknown; error?: string }) => void
    ) => {
      const state = roomManager.reattachHost(payload.code, socket.id);
      if (!state) {
        cb?.({ ok: false, error: 'Room not found' });
        return;
      }
      socket.join(state.code);
      cb?.({ ok: true, state });
    }
  );

  socket.on('tv:updateSettings', (payload: { code: string; settings: Partial<RoomSettings> }) => {
    roomManager.updateSettings(payload.code, payload.settings);
  });

  socket.on(
    'tv:addBot',
    (
      payload: { code: string },
      cb?: (res: { ok: boolean; error?: string }) => void
    ) => {
      try {
        roomManager.addBot(payload.code);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: (err as Error).message });
      }
    }
  );

  socket.on('tv:removePlayer', (payload: { code: string; playerId: string }) => {
    roomManager.removePlayer(payload.code, payload.playerId);
  });

  socket.on(
    'tv:startGame',
    (
      payload: { code: string },
      cb?: (res: { ok: boolean; error?: string }) => void
    ) => {
      try {
        roomManager.startGame(payload.code);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: (err as Error).message });
      }
    }
  );

  socket.on('tv:clipEnded', (payload: { code: string }) => {
    roomManager.clipFinished(payload.code);
  });

  socket.on('tv:skipPhase', (payload: { code: string }) => {
    roomManager.hostSkipPhase(payload.code);
  });

  socket.on('tv:toggleOverride', (payload: { code: string; playerId: string }) => {
    roomManager.toggleHostOverride(payload.code, payload.playerId);
  });

  socket.on('tv:nextRound', (payload: { code: string }) => {
    roomManager.advanceFromReveal(payload.code);
  });

  socket.on('tv:returnToLobby', (payload: { code: string }) => {
    roomManager.returnToLobby(payload.code);
  });

  socket.on(
    'player:join',
    (
      payload: { code: string; name: string; playerId?: string },
      cb?: (res: { ok: boolean; player?: unknown; state?: unknown; error?: string }) => void
    ) => {
      try {
        const result = roomManager.joinPlayer(
          payload.code,
          payload.name,
          socket.id,
          payload.playerId
        );
        socket.join(result.state.code);
        cb?.({ ok: true, player: result.player, state: result.state });
      } catch (err) {
        cb?.({ ok: false, error: (err as Error).message });
      }
    }
  );

  socket.on(
    'player:submitAnswer',
    (
      payload: { code: string; playerId: string; answer: string },
      cb?: (res: { ok: boolean; error?: string }) => void
    ) => {
      try {
        roomManager.submitAnswer(payload.code, payload.playerId, payload.answer);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: (err as Error).message });
      }
    }
  );

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket.id);
  });
});

// ---- Production Static Assets ----
const distCandidates = [
  path.resolve(process.cwd(), 'dist'),
  path.resolve(__dirname, '..', '..', 'dist'),
];
const distDir = distCandidates.find((d) => fs.existsSync(d));

const isCompiledServer = __dirname.split(path.sep).includes('dist-server');

if (distDir && (isProduction || process.env.SERVE_STATIC === '1' || process.env.RENDER === 'true' || isCompiledServer)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const lanIp = detectLanIp();
  console.log(`\n🔪 AVOID THE KILLER server running!`);
  console.log(`   Local:   http://localhost:${PORT}`);
  if (lanIp) {
    console.log(`   Network: http://${lanIp}:${PORT}`);
  }
  console.log(`   Clips loaded: ${clipStore.list().length}\n`);
});
