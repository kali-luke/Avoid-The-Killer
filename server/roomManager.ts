import crypto from 'node:crypto';
import { ALL_CLIP_CATEGORIES } from '../shared/types.js';
import type {
  ClipCategory,
  ClipDefinition,
  ClipTier,
  EvaluatedAnswer,
  GamePhase,
  PlayerPublic,
  RoomSettings,
  RoomStatePublic,
  RoundSummary,
  WheelSpinState,
} from '../shared/types.js';
import { answersMatch, resolveAnswer } from '../shared/matching.js';
import type { ClipStore } from './clipStore.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const PLAYER_COLORS = [
  '#00e5ff', // Electric Cyan
  '#ff2a55', // Razor Crimson
  '#ffd166', // Acid Gold
  '#22c55e', // Toxic Emerald
  '#a855f7', // Neon Violet
  '#ff7b00', // Blaze Orange
  '#f472b6', // Hot Pink
  '#38bdf8', // Sky Laser
  '#a3e635', // Lime Volt
  '#fb7185', // Coral Flash
];

const PLAYER_AVATARS = ['🦊', '🐙', '🐯', '👽', '🤖', '🦄', '🐸', '🦖', '🦉', '🐲'];

const BOT_NAMES = ['Vex', 'Nova', 'Zara', 'Milo', 'Kira', 'Juno', 'Axel', 'Cleo', 'Echo', 'Rory'];

interface PlayerInternal extends PlayerPublic {
  socketId: string | null;
}

interface RoomInternal {
  code: string;
  hostSocketId: string | null;
  phase: GamePhase;
  roundNumber: number;
  settings: RoomSettings;
  players: PlayerInternal[];
  wheel: WheelSpinState | null;
  currentKillerId: string | null;
  lastKillerId: string | null;
  currentClip: ClipDefinition | null;
  usedClipIds: string[];
  submissions: Map<string, string>;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  roundSummary: RoundSummary | null;
  winnerId: string | null;
  history: RoomStatePublic['history'];
  timers: NodeJS.Timeout[];
  /** Snapshot of player alive/kills before current reveal, enabling clean host overrides */
  preRoundSnapshot: Map<string, { alive: boolean; eliminatedRound: number | null; kills: number }>;
}

export interface RoomManagerOptions {
  clipStore: ClipStore;
  onStateChange: (roomCode: string, state: RoomStatePublic) => void;
  wheelSpinMs?: number;
  wheelHoldMs?: number;
  promptDurationMs?: number;
  revealDelayMs?: number;
}

export class RoomManager {
  private rooms = new Map<string, RoomInternal>();
  private clipStore: ClipStore;
  private onStateChange: (roomCode: string, state: RoomStatePublic) => void;
  private wheelSpinMs: number;
  private wheelHoldMs: number;
  private promptDurationMs: number;
  private revealDelayMs: number;

  constructor(options: RoomManagerOptions) {
    this.clipStore = options.clipStore;
    this.onStateChange = options.onStateChange;
    this.wheelSpinMs = options.wheelSpinMs ?? 4600;
    this.wheelHoldMs = options.wheelHoldMs ?? 2000;
    this.promptDurationMs = options.promptDurationMs ?? 4500;
    this.revealDelayMs = options.revealDelayMs ?? 2400;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(2).toString('hex').toUpperCase();
  }

  private clearTimers(room: RoomInternal): void {
    for (const t of room.timers) clearTimeout(t);
    room.timers = [];
  }

  private schedule(room: RoomInternal, fn: () => void, ms: number): void {
    const t = setTimeout(() => {
      room.timers = room.timers.filter((item) => item !== t);
      fn();
    }, ms);
    room.timers.push(t);
  }

  private emit(room: RoomInternal): void {
    this.onStateChange(room.code, this.serializeRoom(room));
  }

  serializeRoom(room: RoomInternal): RoomStatePublic {
    return {
      code: room.code,
      phase: room.phase,
      roundNumber: room.roundNumber,
      settings: {
        ...room.settings,
        enabledCategories: [...room.settings.enabledCategories],
      },
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        avatar: p.avatar,
        alive: p.alive,
        connected: p.connected,
        isBot: p.isBot,
        eliminatedRound: p.eliminatedRound,
        kills: p.kills,
        timesKiller: p.timesKiller,
        hasSubmitted: room.submissions.has(p.id),
      })),
      wheel: room.wheel ? { ...room.wheel, segmentPlayerIds: [...room.wheel.segmentPlayerIds] } : null,
      currentKillerId: room.currentKillerId,
      currentClip: room.currentClip,
      phaseStartedAt: room.phaseStartedAt,
      phaseEndsAt: room.phaseEndsAt,
      roundSummary: room.roundSummary,
      winnerId: room.winnerId,
      usedClipIds: [...room.usedClipIds],
      totalClipsAvailable: this.clipStore.list().length,
      history: [...room.history],
    };
  }

  getRoomState(code: string): RoomStatePublic | null {
    const room = this.rooms.get(code.toUpperCase());
    return room ? this.serializeRoom(room) : null;
  }

  createRoom(hostSocketId: string | null): RoomStatePublic {
    const code = this.generateCode();
    const room: RoomInternal = {
      code,
      hostSocketId,
      phase: 'LOBBY',
      roundNumber: 0,
      settings: {
        answerSeconds: 20,
        strictValidAnswers: false,
        allowGhostKillers: true,
        enabledCategories: [...ALL_CLIP_CATEGORIES],
      },
      players: [],
      wheel: null,
      currentKillerId: null,
      lastKillerId: null,
      currentClip: null,
      usedClipIds: [],
      submissions: new Map(),
      phaseStartedAt: Date.now(),
      phaseEndsAt: null,
      roundSummary: null,
      winnerId: null,
      history: [],
      timers: [],
      preRoundSnapshot: new Map(),
    };
    this.rooms.set(code, room);
    this.emit(room);
    return this.serializeRoom(room);
  }

  reattachHost(code: string, hostSocketId: string): RoomStatePublic | null {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return null;
    room.hostSocketId = hostSocketId;
    return this.serializeRoom(room);
  }

  joinPlayer(
    code: string,
    rawName: string,
    socketId: string | null,
    existingPlayerId?: string
  ): { player: PlayerPublic; state: RoomStatePublic } {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found. Check the 4-letter code on the TV.');

    // Reconnection by playerId
    if (existingPlayerId) {
      const existing = room.players.find((p) => p.id === existingPlayerId);
      if (existing) {
        existing.socketId = socketId;
        existing.connected = true;
        this.emit(room);
        return { player: this.toPublicPlayer(existing, room), state: this.serializeRoom(room) };
      }
    }

    const name = rawName.trim().slice(0, 16);
    if (!name) throw new Error('Please enter a player name.');

    // Reconnection by exact name if that player is disconnected
    const byName = room.players.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (byName) {
      if (!byName.connected && !byName.isBot) {
        byName.socketId = socketId;
        byName.connected = true;
        this.emit(room);
        return { player: this.toPublicPlayer(byName, room), state: this.serializeRoom(room) };
      }
      throw new Error(`"${name}" is already taken in this room.`);
    }

    if (room.phase !== 'LOBBY') {
      throw new Error('Game already in progress! Wait for the next match.');
    }

    if (room.players.length >= 10) {
      throw new Error('Room is full (max 10 players).');
    }

    const usedColors = new Set(room.players.map((p) => p.color));
    const color =
      PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
      PLAYER_COLORS[room.players.length % PLAYER_COLORS.length];

    const usedAvatars = new Set(room.players.map((p) => p.avatar));
    const avatar =
      PLAYER_AVATARS.find((a) => !usedAvatars.has(a)) ??
      PLAYER_AVATARS[room.players.length % PLAYER_AVATARS.length];

    const player: PlayerInternal = {
      id: crypto.randomUUID(),
      name,
      color,
      avatar,
      alive: true,
      connected: true,
      isBot: false,
      eliminatedRound: null,
      kills: 0,
      timesKiller: 0,
      hasSubmitted: false,
      socketId,
    };

    room.players.push(player);
    this.emit(room);
    return { player: this.toPublicPlayer(player, room), state: this.serializeRoom(room) };
  }

  addBot(code: string): PlayerPublic {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.phase !== 'LOBBY') throw new Error('Can only add bots in lobby');
    if (room.players.length >= 10) throw new Error('Room is full (max 10 players)');

    const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
    const baseName = BOT_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? `Bot ${room.players.length + 1}`;
    const { player } = this.joinPlayer(code, baseName, null);
    const internal = room.players.find((p) => p.id === player.id);
    if (internal) {
      internal.isBot = true;
      internal.connected = true;
    }
    this.emit(room);
    return this.toPublicPlayer(internal!, room);
  }

  removePlayer(code: string, playerId: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return;
    if (room.phase !== 'LOBBY') return;
    room.players = room.players.filter((p) => p.id !== playerId);
    this.emit(room);
  }

  handleDisconnect(socketId: string): void {
    for (const room of this.rooms.values()) {
      const player = room.players.find((p) => p.socketId === socketId);
      if (player) {
        player.connected = false;
        player.socketId = null;
        this.emit(room);
      }
      if (room.hostSocketId === socketId) {
        room.hostSocketId = null;
      }
    }
  }

  updateSettings(code: string, partial: Partial<RoomSettings>): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.phase !== 'LOBBY') return;

    if (typeof partial.answerSeconds === 'number') {
      room.settings.answerSeconds = Math.min(60, Math.max(10, Math.round(partial.answerSeconds)));
    }
    if (typeof partial.strictValidAnswers === 'boolean') {
      room.settings.strictValidAnswers = partial.strictValidAnswers;
    }
    if (typeof partial.allowGhostKillers === 'boolean') {
      room.settings.allowGhostKillers = partial.allowGhostKillers;
    }
    if (Array.isArray(partial.enabledCategories)) {
      const valid = Array.from(
        new Set(
          partial.enabledCategories.filter((c): c is ClipCategory =>
            ALL_CLIP_CATEGORIES.includes(c as ClipCategory)
          )
        )
      );
      if (valid.length >= 1) {
        room.settings.enabledCategories = valid;
      }
    }
    this.emit(room);
  }

  startGame(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) throw new Error('Room not found');
    if (room.players.length < 2) {
      throw new Error('Need at least 2 players to start (4–10 recommended).');
    }
    const clips = this.clipStore.list();
    if (clips.length === 0) {
      throw new Error('No clips available in clip pack. Add clips first.');
    }

    this.clearTimers(room);
    room.roundNumber = 0;
    room.usedClipIds = [];
    room.lastKillerId = null;
    room.winnerId = null;
    room.history = [];
    room.roundSummary = null;

    for (const p of room.players) {
      p.alive = true;
      p.eliminatedRound = null;
      p.kills = 0;
      p.timesKiller = 0;
    }

    this.startNextRound(room);
  }

  returnToLobby(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return;
    this.clearTimers(room);
    room.phase = 'LOBBY';
    room.roundNumber = 0;
    room.wheel = null;
    room.currentKillerId = null;
    room.currentClip = null;
    room.roundSummary = null;
    room.winnerId = null;
    room.submissions.clear();
    room.phaseEndsAt = null;
    for (const p of room.players) {
      p.alive = true;
      p.eliminatedRound = null;
      p.kills = 0;
      p.timesKiller = 0;
    }
    this.emit(room);
  }

  private pickClipForAliveCount(room: RoomInternal, aliveCount: number): ClipDefinition {
    const allClips = this.clipStore.list();
    if (allClips.length === 0) {
      throw new Error('Clip pack is empty');
    }

    // 1. Filter by enabled categories (falling back to all clips only if the filtered pool is empty)
    const enabledSet = new Set(room.settings.enabledCategories);
    const categoryPool = allClips.filter((c) => enabledSet.has(c.category));
    const eligiblePool = categoryPool.length > 0 ? categoryPool : allClips;

    let unused = eligiblePool.filter((c) => !room.usedClipIds.includes(c.id));
    if (unused.length === 0) {
      room.usedClipIds = [];
      unused = [...eligiblePool];
    }

    // 2. Apply the N + 1 Pool Rule alongside Endgame Narrowing
    const minDesiredAnswers = aliveCount + 1;
    const tierPriority: ClipTier[] =
      aliveCount >= 5
        ? ['wide', 'medium', 'narrow']
        : aliveCount >= 3
          ? ['medium', 'wide', 'narrow']
          : ['narrow', 'medium', 'wide'];

    // First pass: prefer clips matching tier priority AND validAnswers.length >= aliveCount + 1
    for (const tier of tierPriority) {
      const matching = unused.filter(
        (c) => c.tier === tier && c.validAnswers.length >= minDesiredAnswers
      );
      if (matching.length > 0) {
        const chosen = matching[Math.floor(Math.random() * matching.length)];
        room.usedClipIds.push(chosen.id);
        return chosen;
      }
    }

    // Second pass: relax N + 1 requirement if no clip meets it, keeping tier priority
    for (const tier of tierPriority) {
      const matching = unused.filter((c) => c.tier === tier);
      if (matching.length > 0) {
        const chosen = matching[Math.floor(Math.random() * matching.length)];
        room.usedClipIds.push(chosen.id);
        return chosen;
      }
    }

    const fallback = unused[Math.floor(Math.random() * unused.length)];
    room.usedClipIds.push(fallback.id);
    return fallback;
  }

  private startNextRound(room: RoomInternal): void {
    this.clearTimers(room);

    const alivePlayers = room.players.filter((p) => p.alive);
    if (alivePlayers.length <= 1) {
      room.winnerId = alivePlayers[0]?.id ?? null;
      room.phase = 'GAME_OVER';
      room.phaseStartedAt = Date.now();
      room.phaseEndsAt = null;
      this.emit(room);
      return;
    }

    room.roundNumber += 1;
    room.submissions.clear();
    room.roundSummary = null;

    // Build wheel segment list (eliminated players stay on wheel when allowGhostKillers is on)
    const wheelPool = room.settings.allowGhostKillers
      ? [...room.players]
      : room.players.filter((p) => p.alive);

    // Pick killer fairly, avoiding immediate repeat when pool >= 3
    let candidateIndices = wheelPool.map((_, i) => i);
    if (wheelPool.length >= 3 && room.lastKillerId) {
      const filtered = candidateIndices.filter((i) => wheelPool[i].id !== room.lastKillerId);
      if (filtered.length > 0) candidateIndices = filtered;
    }

    const targetIndex = candidateIndices[Math.floor(Math.random() * candidateIndices.length)];
    const killer = wheelPool[targetIndex];
    killer.timesKiller += 1;
    room.currentKillerId = killer.id;
    room.lastKillerId = killer.id;

    // Pick clip scaled to remaining alive count (Endgame Narrowing)
    room.currentClip = this.pickClipForAliveCount(room, alivePlayers.length);

    const now = Date.now();
    room.phase = 'WHEEL';
    room.phaseStartedAt = now;
    room.phaseEndsAt = now + this.wheelSpinMs + this.wheelHoldMs;
    room.wheel = {
      segmentPlayerIds: wheelPool.map((p) => p.id),
      targetIndex,
      killerId: killer.id,
      killerWasGhost: !killer.alive,
      spinStartedAt: now,
      spinDurationMs: this.wheelSpinMs,
    };

    this.emit(room);

    this.schedule(room, () => {
      if (room.phase === 'WHEEL') {
        this.enterPromptPhase(room);
      }
    }, this.wheelSpinMs + this.wheelHoldMs);
  }

  private enterPromptPhase(room: RoomInternal): void {
    this.clearTimers(room);
    const now = Date.now();
    room.phase = 'PROMPT';
    room.phaseStartedAt = now;
    room.phaseEndsAt = now + this.promptDurationMs;
    this.emit(room);

    this.schedule(room, () => {
      if (room.phase === 'PROMPT') {
        this.enterClipPhase(room);
      }
    }, this.promptDurationMs);
  }

  private enterClipPhase(room: RoomInternal): void {
    this.clearTimers(room);
    const now = Date.now();
    room.phase = 'CLIP';
    room.phaseStartedAt = now;
    room.phaseEndsAt = null;
    this.emit(room);
  }

  clipFinished(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.phase !== 'CLIP') return;
    this.enterAnswerPhase(room);
  }

  hostSkipPhase(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room) return;
    if (room.phase === 'WHEEL') {
      this.enterPromptPhase(room);
    } else if (room.phase === 'PROMPT') {
      this.enterClipPhase(room);
    } else if (room.phase === 'CLIP') {
      this.enterAnswerPhase(room);
    } else if (room.phase === 'ANSWER') {
      this.resolveRound(room);
    } else if (room.phase === 'REVEAL' && room.roundSummary && !room.roundSummary.killerRevealed) {
      room.roundSummary = { ...room.roundSummary, killerRevealed: true };
      this.emit(room);
    }
  }

  private getRequiredSubmitterIds(room: RoomInternal): string[] {
    const ids = new Set<string>();
    for (const p of room.players) {
      if (p.alive) ids.add(p.id);
    }
    if (room.currentKillerId) {
      ids.add(room.currentKillerId);
    }
    return Array.from(ids);
  }

  private enterAnswerPhase(room: RoomInternal): void {
    this.clearTimers(room);
    const now = Date.now();
    const durationMs = room.settings.answerSeconds * 1000;
    room.phase = 'ANSWER';
    room.phaseStartedAt = now;
    room.phaseEndsAt = now + durationMs;
    room.submissions.clear();
    this.emit(room);

    // Schedule bot submissions for instant solo testing
    const requiredIds = this.getRequiredSubmitterIds(room);
    const clip = room.currentClip;
    for (const pid of requiredIds) {
      const player = room.players.find((p) => p.id === pid);
      if (player?.isBot && clip) {
        const delayMs = 1500 + Math.floor(Math.random() * Math.min(3500, durationMs - 2000));
        this.schedule(room, () => {
          if (room.phase !== 'ANSWER' || room.submissions.has(player.id)) return;
          const pool = clip.validAnswers;
          const pick =
            pool.length > 0
              ? pool[Math.floor(Math.random() * pool.length)].canonical
              : 'Blue';
          this.submitAnswer(room.code, player.id, pick);
        }, Math.max(800, delayMs));
      }
    }

    this.schedule(room, () => {
      if (room.phase === 'ANSWER') {
        this.resolveRound(room);
      }
    }, durationMs);
  }

  submitAnswer(code: string, playerId: string, rawAnswer: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.phase !== 'ANSWER') return;

    const requiredIds = this.getRequiredSubmitterIds(room);
    if (!requiredIds.includes(playerId)) return;

    const cleaned = rawAnswer.trim().slice(0, 60);
    if (!cleaned) return;

    room.submissions.set(playerId, cleaned);
    this.emit(room);

    const allSubmitted = requiredIds.every((id) => room.submissions.has(id));
    if (allSubmitted) {
      this.resolveRound(room);
    }
  }

  private resolveRound(room: RoomInternal): void {
    this.clearTimers(room);
    const clip = room.currentClip;
    const killer = room.players.find((p) => p.id === room.currentKillerId);
    if (!clip || !killer) return;

    // Save pre-round snapshot so host overrides during REVEAL can cleanly recompute state
    room.preRoundSnapshot = new Map();
    for (const p of room.players) {
      room.preRoundSnapshot.set(p.id, {
        alive: p.alive,
        eliminatedRound: p.eliminatedRound,
        kills: p.kills,
      });
    }

    // Resolve killer's answer (auto-pick if killer timed out)
    const rawKillerSubmission = room.submissions.get(killer.id);
    const killerTimedOut = !rawKillerSubmission;
    const killerText =
      rawKillerSubmission ??
      (clip.validAnswers.length > 0
        ? clip.validAnswers[Math.floor(Math.random() * clip.validAnswers.length)].canonical
        : 'Pass');

    const killerResolved = resolveAnswer(killerText, clip.validAnswers);
    const killerEval: EvaluatedAnswer = {
      playerId: killer.id,
      playerName: killer.name,
      rawAnswer: killerText,
      normalizedAnswer: killerResolved.normalized,
      canonicalAnswer: killerResolved.canonical,
      isValidForClip: killerResolved.isValidForClip,
      timedOut: killerTimedOut,
      autoPicked: killerTimedOut,
      matchedKiller: false,
      eliminatedThisRound: false,
      eliminationReason: null,
      matchMethod: null,
      hostOverridden: false,
    };

    // Evaluate all alive survivors (excluding killer, because killer is safe this round)
    const survivors = room.players.filter((p) => p.alive && p.id !== killer.id);
    const survivorEvals: EvaluatedAnswer[] = survivors.map((p) => {
      const raw = room.submissions.get(p.id);
      if (!raw) {
        return {
          playerId: p.id,
          playerName: p.name,
          rawAnswer: '',
          normalizedAnswer: '',
          canonicalAnswer: null,
          isValidForClip: false,
          timedOut: true,
          autoPicked: false,
          matchedKiller: false,
          eliminatedThisRound: true,
          eliminationReason: 'TIMED_OUT',
          matchMethod: null,
          hostOverridden: false,
        };
      }

      const resolved = resolveAnswer(raw, clip.validAnswers);
      const match = answersMatch(resolved, killerResolved);

      if (match.matched) {
        return {
          playerId: p.id,
          playerName: p.name,
          rawAnswer: raw,
          normalizedAnswer: resolved.normalized,
          canonicalAnswer: resolved.canonical,
          isValidForClip: resolved.isValidForClip,
          timedOut: false,
          autoPicked: false,
          matchedKiller: true,
          eliminatedThisRound: true,
          eliminationReason: 'MATCHED_KILLER',
          matchMethod: match.method,
          hostOverridden: false,
        };
      }

      if (room.settings.strictValidAnswers && !resolved.isValidForClip) {
        return {
          playerId: p.id,
          playerName: p.name,
          rawAnswer: raw,
          normalizedAnswer: resolved.normalized,
          canonicalAnswer: resolved.canonical,
          isValidForClip: false,
          timedOut: false,
          autoPicked: false,
          matchedKiller: false,
          eliminatedThisRound: true,
          eliminationReason: 'INVALID_ANSWER',
          matchMethod: null,
          hostOverridden: false,
        };
      }

      return {
        playerId: p.id,
        playerName: p.name,
        rawAnswer: raw,
        normalizedAnswer: resolved.normalized,
        canonicalAnswer: resolved.canonical,
        isValidForClip: resolved.isValidForClip,
        timedOut: false,
        autoPicked: false,
        matchedKiller: false,
        eliminatedThisRound: false,
        eliminationReason: null,
        matchMethod: null,
        hostOverridden: false,
      };
    });

    this.applyEvaluationOutcome(room, clip, killer, killerEval, survivorEvals, false);

    const now = Date.now();
    room.phase = 'REVEAL';
    room.phaseStartedAt = now;
    room.phaseEndsAt = null;
    this.emit(room);

    // Suspense beat before slamming the killer's answer onto the TV
    this.schedule(room, () => {
      if (room.phase === 'REVEAL' && room.roundSummary && !room.roundSummary.killerRevealed) {
        room.roundSummary = { ...room.roundSummary, killerRevealed: true };
        this.emit(room);
      }
    }, this.revealDelayMs);
  }

  private applyEvaluationOutcome(
    room: RoomInternal,
    clip: ClipDefinition,
    killer: PlayerInternal,
    killerEval: EvaluatedAnswer,
    survivorEvals: EvaluatedAnswer[],
    killerRevealed: boolean
  ): void {
    // Restore pre-round snapshot first (makes host overrides idempotent and bug-free)
    for (const p of room.players) {
      const snap = room.preRoundSnapshot.get(p.id);
      if (snap) {
        p.alive = snap.alive;
        p.eliminatedRound = snap.eliminatedRound;
        p.kills = snap.kills;
      }
    }

    const killerWasGhost = !killer.alive;
    const proposedEliminatedIds = survivorEvals
      .filter((e) => e.eliminatedThisRound)
      .map((e) => e.playerId);

    const aliveBeforeCount = room.players.filter((p) => p.alive).length;
    const wouldRemainAlive = aliveBeforeCount - proposedEliminatedIds.length;

    let outcome: RoundSummary['outcome'] = 'NO_MATCHES';
    let finalEliminatedIds: string[] = [];

    if (wouldRemainAlive <= 0 && proposedEliminatedIds.length > 0) {
      // Total wipeout by a ghost killer — Sudden Death! Keep everyone alive for a rematch round.
      outcome = 'SUDDEN_DEATH_WIPEOUT';
      finalEliminatedIds = [];
      for (const e of survivorEvals) {
        e.eliminatedThisRound = false;
      }
    } else if (proposedEliminatedIds.length > 0) {
      finalEliminatedIds = proposedEliminatedIds;
      for (const id of finalEliminatedIds) {
        const player = room.players.find((p) => p.id === id);
        if (player) {
          player.alive = false;
          player.eliminatedRound = room.roundNumber;
        }
      }
      const matchedCount = survivorEvals.filter(
        (e) => e.eliminatedThisRound && e.eliminationReason === 'MATCHED_KILLER'
      ).length;
      killer.kills += matchedCount;

      const aliveAfter = room.players.filter((p) => p.alive);
      if (aliveAfter.length === 1) {
        outcome = 'WINNER';
        room.winnerId = aliveAfter[0].id;
      } else {
        outcome = 'ELIMINATIONS';
        room.winnerId = null;
      }
    } else {
      outcome = 'NO_MATCHES';
      room.winnerId = null;
    }

    room.roundSummary = {
      roundNumber: room.roundNumber,
      clip,
      killerId: killer.id,
      killerName: killer.name,
      killerWasGhost,
      killerAnswer: killerEval,
      survivorAnswers: survivorEvals,
      eliminatedIds: finalEliminatedIds,
      outcome,
      killerRevealed,
    };
  }

  toggleHostOverride(code: string, targetPlayerId: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.phase !== 'REVEAL' || !room.roundSummary) return;

    const killer = room.players.find((p) => p.id === room.roundSummary!.killerId);
    if (!killer) return;

    const updatedEvals = room.roundSummary.survivorAnswers.map((e) => {
      if (e.playerId !== targetPlayerId) return { ...e };
      const nextElim = !e.eliminatedThisRound;
      return {
        ...e,
        eliminatedThisRound: nextElim,
        matchedKiller: nextElim,
        eliminationReason: nextElim ? ('MATCHED_KILLER' as const) : null,
        matchMethod: nextElim ? ('override' as const) : null,
        hostOverridden: true,
      };
    });

    this.applyEvaluationOutcome(
      room,
      room.roundSummary.clip,
      killer,
      room.roundSummary.killerAnswer,
      updatedEvals,
      true
    );
    this.emit(room);
  }

  advanceFromReveal(code: string): void {
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.phase !== 'REVEAL' || !room.roundSummary) return;

    // Record round in match history
    const summary = room.roundSummary;
    const elimNames = summary.eliminatedIds
      .map((id) => room.players.find((p) => p.id === id)?.name)
      .filter((n): n is string => Boolean(n));

    room.history.push({
      roundNumber: summary.roundNumber,
      killerName: summary.killerName,
      killerAnswer: summary.killerAnswer.canonicalAnswer ?? summary.killerAnswer.rawAnswer,
      eliminatedNames: elimNames,
      prompt: summary.clip.prompt,
    });

    const alive = room.players.filter((p) => p.alive);
    if (alive.length <= 1) {
      room.winnerId = alive[0]?.id ?? null;
      room.phase = 'GAME_OVER';
      room.phaseStartedAt = Date.now();
      room.phaseEndsAt = null;
      this.emit(room);
      return;
    }

    this.startNextRound(room);
  }

  private toPublicPlayer(p: PlayerInternal, room: RoomInternal): PlayerPublic {
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      alive: p.alive,
      connected: p.connected,
      isBot: p.isBot,
      eliminatedRound: p.eliminatedRound,
      kills: p.kills,
      timesKiller: p.timesKiller,
      hasSubmitted: room.submissions.has(p.id),
    };
  }
}
