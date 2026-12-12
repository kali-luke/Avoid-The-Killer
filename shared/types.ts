export type ClipTier = 'wide' | 'medium' | 'narrow';

export type ClipCategory =
  | 'Sports'
  | 'Film & TV'
  | 'Music'
  | 'Viral & Memes'
  | 'YouTube & Gaming'
  | 'General Knowledge';

export const ALL_CLIP_CATEGORIES: ClipCategory[] = [
  'Sports',
  'Film & TV',
  'Music',
  'Viral & Memes',
  'YouTube & Gaming',
  'General Knowledge',
];

export interface ValidAnswerEntry {
  canonical: string;
  aliases: string[];
}

export interface ClipDefinition {
  id: string;
  title: string;
  youtubeId: string;
  startSeconds: number;
  endSeconds: number;
  prompt: string;
  hint?: string;
  category: ClipCategory;
  tier: ClipTier;
  validAnswers: ValidAnswerEntry[];
}

export type GamePhase =
  | 'LOBBY'
  | 'WHEEL'
  | 'PROMPT'
  | 'CLIP'
  | 'ANSWER'
  | 'REVEAL'
  | 'GAME_OVER';

export interface RoomSettings {
  answerSeconds: number;
  strictValidAnswers: boolean;
  allowGhostKillers: boolean;
  enabledCategories: ClipCategory[];
}

export interface PlayerPublic {
  id: string;
  name: string;
  color: string;
  avatar: string;
  alive: boolean;
  connected: boolean;
  isBot: boolean;
  eliminatedRound: number | null;
  kills: number;
  timesKiller: number;
  hasSubmitted: boolean;
}

export interface EvaluatedAnswer {
  playerId: string;
  playerName: string;
  rawAnswer: string;
  normalizedAnswer: string;
  canonicalAnswer: string | null;
  isValidForClip: boolean;
  timedOut: boolean;
  autoPicked: boolean;
  matchedKiller: boolean;
  eliminatedThisRound: boolean;
  eliminationReason: 'MATCHED_KILLER' | 'TIMED_OUT' | 'INVALID_ANSWER' | null;
  matchMethod: 'canonical' | 'fuzzy' | 'exact' | 'override' | null;
  hostOverridden: boolean;
}

export interface RoundSummary {
  roundNumber: number;
  clip: ClipDefinition;
  killerId: string;
  killerName: string;
  killerWasGhost: boolean;
  killerAnswer: EvaluatedAnswer;
  survivorAnswers: EvaluatedAnswer[];
  eliminatedIds: string[];
  outcome: 'ELIMINATIONS' | 'NO_MATCHES' | 'SUDDEN_DEATH_WIPEOUT' | 'WINNER';
  killerRevealed: boolean;
}

export interface WheelSpinState {
  /** Ordered player IDs on the wheel segments */
  segmentPlayerIds: string[];
  /** Index into segmentPlayerIds that the wheel lands on */
  targetIndex: number;
  killerId: string;
  killerWasGhost: boolean;
  spinStartedAt: number;
  spinDurationMs: number;
}

export interface RoomStatePublic {
  code: string;
  phase: GamePhase;
  roundNumber: number;
  settings: RoomSettings;
  players: PlayerPublic[];
  wheel: WheelSpinState | null;
  currentKillerId: string | null;
  currentClip: ClipDefinition | null;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  roundSummary: RoundSummary | null;
  winnerId: string | null;
  usedClipIds: string[];
  totalClipsAvailable: number;
  history: {
    roundNumber: number;
    killerName: string;
    killerAnswer: string;
    eliminatedNames: string[];
    prompt: string;
  }[];
}

export interface ServerInfo {
  lanIp: string | null;
  port: number;
  joinBaseUrl: string;
}
