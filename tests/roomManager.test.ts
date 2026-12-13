import { describe, expect, it } from 'vitest';
import type { ClipDefinition, RoomStatePublic } from '../shared/types.js';
import type { ClipStore } from '../server/clipStore.js';
import { RoomManager } from '../server/roomManager.js';

const MOCK_CLIPS: ClipDefinition[] = [
  {
    id: 'wide-1',
    title: 'Wide Clip',
    youtubeId: 'LXb3EKWsInQ',
    startSeconds: 0,
    endSeconds: 15,
    prompt: 'Name a colour',
    category: 'General Knowledge',
    tier: 'wide',
    validAnswers: [
      { canonical: 'Green', aliases: ['dark green', 'lime'] },
      { canonical: 'Red', aliases: ['crimson'] },
      { canonical: 'Blue', aliases: ['navy'] },
      { canonical: 'Yellow', aliases: ['gold'] },
      { canonical: 'Orange', aliases: [] },
      { canonical: 'Purple', aliases: [] },
      { canonical: 'Black', aliases: [] },
      { canonical: 'White', aliases: [] },
    ],
  },
  {
    id: 'med-1',
    title: 'Medium Clip',
    youtubeId: 'aqz-KE-bpKQ',
    startSeconds: 0,
    endSeconds: 15,
    prompt: 'Name an animal',
    category: 'Film & TV',
    tier: 'medium',
    validAnswers: [
      { canonical: 'Rabbit', aliases: ['bunny'] },
      { canonical: 'Squirrel', aliases: [] },
      { canonical: 'Bird', aliases: [] },
      { canonical: 'Butterfly', aliases: [] },
      { canonical: 'Chinchilla', aliases: [] },
    ],
  },
  {
    id: 'narrow-1',
    title: 'Endgame Tight Clip',
    youtubeId: 'SkVqJ1SGeL0',
    startSeconds: 0,
    endSeconds: 15,
    prompt: 'Name a creature or feature in this clip',
    category: 'Sports',
    tier: 'narrow',
    validAnswers: [
      { canonical: 'Llama', aliases: [] },
      { canonical: 'Penguin', aliases: [] },
      { canonical: 'Armadillo', aliases: [] },
    ],
  },
];

function createMockClipStore(clips: ClipDefinition[] = MOCK_CLIPS): ClipStore {
  return {
    list: () => clips.map((c) => ({ ...c })),
  } as unknown as ClipStore;
}

describe('RoomManager game state machine', () => {
  it('runs a full round, eliminates matching survivors, keeps killer safe, and supports host override', () => {
    let latestState: RoomStatePublic | null = null;
    const manager = new RoomManager({
      clipStore: createMockClipStore(),
      onStateChange: (_code, state) => {
        latestState = state;
      },
      wheelSpinMs: 5000,
      wheelHoldMs: 5000,
      promptDurationMs: 5000,
      revealDelayMs: 5000,
    });

    const created = manager.createRoom('host-1');
    const code = created.code;

    const p1 = manager.joinPlayer(code, 'Alice', 's1').player;
    const p2 = manager.joinPlayer(code, 'Bob', 's2').player;
    const p3 = manager.joinPlayer(code, 'Charlie', 's3').player;
    const p4 = manager.joinPlayer(code, 'Dana', 's4').player;

    expect(() => manager.joinPlayer(code, 'alice', 's5')).toThrow(/already taken/i);

    manager.startGame(code);
    expect(latestState!.phase).toBe('WHEEL');
    // 4 players alive -> should prefer medium tier clip with >= 5 valid answers (N + 1)
    expect(latestState!.currentClip!.tier).toBe('medium');

    const killerId = latestState!.currentKillerId!;
    const allIds = [p1.id, p2.id, p3.id, p4.id];
    const survivors = allIds.filter((id) => id !== killerId);

    // Advance WHEEL -> PROMPT -> CLIP -> ANSWER
    manager.hostSkipPhase(code); // -> PROMPT
    expect(latestState!.phase).toBe('PROMPT');
    manager.hostSkipPhase(code); // -> CLIP
    expect(latestState!.phase).toBe('CLIP');
    manager.clipFinished(code); // -> ANSWER
    expect(latestState!.phase).toBe('ANSWER');

    // Killer picks "Rabbit", survivor[0] picks "bunny" (synonym match!), survivor[1] picks "rabit" (typo match!), survivor[2] picks "Bird" (safe)
    manager.submitAnswer(code, killerId, 'Rabbit');
    manager.submitAnswer(code, survivors[0], 'bunny');
    manager.submitAnswer(code, survivors[1], 'rabit');
    manager.submitAnswer(code, survivors[2], 'Bird');

    // Auto-resolves immediately once all submitted
    expect(latestState!.phase).toBe('REVEAL');
    const summary = latestState!.roundSummary!;
    expect(summary.outcome).toBe('ELIMINATIONS');
    expect(summary.eliminatedIds).toHaveLength(2);
    expect(summary.eliminatedIds).toContain(survivors[0]);
    expect(summary.eliminatedIds).toContain(survivors[1]);
    expect(summary.eliminatedIds).not.toContain(survivors[2]);
    expect(summary.eliminatedIds).not.toContain(killerId);

    // Killer is safe and got 2 kills
    const killerAfter = latestState!.players.find((p) => p.id === killerId)!;
    expect(killerAfter.alive).toBe(true);
    expect(killerAfter.kills).toBe(2);

    // Host overrides survivors[1] to mark them safe
    manager.toggleHostOverride(code, survivors[1]);
    expect(latestState!.roundSummary!.eliminatedIds).toEqual([survivors[0]]);
    expect(latestState!.players.find((p) => p.id === survivors[1])!.alive).toBe(true);

    // Override back to eliminated so only 2 alive remain -> next round should pick 'narrow' endgame clip!
    manager.toggleHostOverride(code, survivors[1]);
    expect(latestState!.players.filter((p) => p.alive)).toHaveLength(2);

    manager.advanceFromReveal(code);
    expect(latestState!.phase).toBe('WHEEL');
    expect(latestState!.roundNumber).toBe(2);
    // Eliminated players stay on the wheel (all 4 segments)
    expect(latestState!.wheel!.segmentPlayerIds).toHaveLength(4);
    // Endgame narrowing: 2 alive players -> picks 'narrow' clip with >= 3 answers!
    expect(latestState!.currentClip!.tier).toBe('narrow');
  });

  it('handles 0 matches cleanly and crowns winner when 1 player remains', () => {
    let latestState: RoomStatePublic | null = null;
    const manager = new RoomManager({
      clipStore: createMockClipStore(),
      onStateChange: (_code, state) => {
        latestState = state;
      },
    });

    const code = manager.createRoom('host-1').code;
    const p1 = manager.joinPlayer(code, 'Luke', 's1').player;
    const p2 = manager.joinPlayer(code, 'Sam', 's2').player;

    manager.startGame(code);
    expect(latestState!.currentClip!.tier).toBe('narrow');

    const killerId = latestState!.currentKillerId!;
    const survivorId = killerId === p1.id ? p2.id : p1.id;

    // Move to ANSWER
    manager.hostSkipPhase(code);
    manager.hostSkipPhase(code);
    manager.clipFinished(code);

    // Different answers -> 0 matches
    manager.submitAnswer(code, killerId, 'Llama');
    manager.submitAnswer(code, survivorId, 'Penguin');

    expect(latestState!.phase).toBe('REVEAL');
    expect(latestState!.roundSummary!.outcome).toBe('NO_MATCHES');
    expect(latestState!.players.filter((p) => p.alive)).toHaveLength(2);

    // Next round -> narrow clip already used, falls back to medium (animal) clip -> survivor matches killer -> GAME OVER!
    manager.advanceFromReveal(code);
    expect(latestState!.currentClip!.tier).toBe('medium');
    const killer2 = latestState!.currentKillerId!;
    const survivor2 = killer2 === p1.id ? p2.id : p1.id;
    manager.hostSkipPhase(code);
    manager.hostSkipPhase(code);
    manager.clipFinished(code);

    manager.submitAnswer(code, killer2, 'Rabbit');
    manager.submitAnswer(code, survivor2, 'bunny');

    expect(latestState!.phase).toBe('REVEAL');
    expect(latestState!.roundSummary!.outcome).toBe('WINNER');
    expect(latestState!.winnerId).toBe(killer2);

    manager.advanceFromReveal(code);
    expect(latestState!.phase).toBe('GAME_OVER');
    expect(latestState!.winnerId).toBe(killer2);
  });

  it('triggers SUDDEN_DEATH_WIPEOUT if a ghost killer matches all remaining alive players', () => {
    let latestState: RoomStatePublic | null = null;
    const manager = new RoomManager({
      clipStore: createMockClipStore(),
      onStateChange: (_code, state) => {
        latestState = state;
      },
    });

    const code = manager.createRoom('host-1').code;
    const p1 = manager.joinPlayer(code, 'A', 's1').player;
    const p2 = manager.joinPlayer(code, 'B', 's2').player;
    const p3 = manager.joinPlayer(code, 'C', 's3').player;

    manager.startGame(code);
    const killer1 = latestState!.currentKillerId!;
    const others1 = [p1.id, p2.id, p3.id].filter((id) => id !== killer1);

    // Round 1: eliminate exactly 1 player (others1[0])
    manager.hostSkipPhase(code);
    manager.hostSkipPhase(code);
    manager.clipFinished(code);
    manager.submitAnswer(code, killer1, 'Rabbit');
    manager.submitAnswer(code, others1[0], 'Rabbit');
    manager.submitAnswer(code, others1[1], 'Bird');
    expect(latestState!.players.find((p) => p.id === others1[0])!.alive).toBe(false);

    // Spin until the eliminated ghost player (others1[0]) is chosen as killer
    let ghostPicked = false;
    for (let attempt = 0; attempt < 25; attempt++) {
      manager.advanceFromReveal(code);
      if (latestState!.currentKillerId === others1[0]) {
        ghostPicked = true;
        break;
      }
      // Safe round so nobody dies
      const k = latestState!.currentKillerId!;
      const aliveOther = latestState!.players.find((p) => p.alive && p.id !== k)!;
      manager.hostSkipPhase(code);
      manager.hostSkipPhase(code);
      manager.clipFinished(code);
      manager.submitAnswer(code, k, 'UniqueKillerAnswer');
      manager.submitAnswer(code, aliveOther.id, 'UniqueSurvivorAnswer');
    }

    expect(ghostPicked).toBe(true);
    expect(latestState!.wheel!.killerWasGhost).toBe(true);

    // Both remaining alive players match the ghost killer!
    const aliveIds = latestState!.players.filter((p) => p.alive).map((p) => p.id);
    expect(aliveIds).toHaveLength(2);
    manager.hostSkipPhase(code);
    manager.hostSkipPhase(code);
    manager.clipFinished(code);
    manager.submitAnswer(code, others1[0], 'Llama');
    manager.submitAnswer(code, aliveIds[0], 'Llama');
    manager.submitAnswer(code, aliveIds[1], 'Llama');

    expect(latestState!.phase).toBe('REVEAL');
    expect(latestState!.roundSummary!.outcome).toBe('SUDDEN_DEATH_WIPEOUT');
    expect(latestState!.players.filter((p) => p.alive)).toHaveLength(2);
  });

  it('plays every distinct video before repeating, including after Play Again', () => {
    const clips = Array.from({ length: 18 }, (_, i) => ({
      ...MOCK_CLIPS[i % 3], id: `clip-${i}`, youtubeId: `v${String(i).padStart(10, '0')}`,
    }));
    const duplicate = { ...clips[0], id: 'alternate-cut' };
    const manager = new RoomManager({
      clipStore: createMockClipStore([...clips, duplicate]),
      onStateChange: () => {},
    });
    const { code } = manager.createRoom('host');
    const players = ['Ada', 'Bo'].map((name) => manager.joinPlayer(code, name, name).player);
    const ids = new Set<string>();
    const videos = new Set<string>();
    manager.startGame(code);
    for (let i = 0; i < clips.length; i++) {
      const clip = manager.getRoomState(code)!.currentClip!;
      expect(ids.has(clip.id)).toBe(false);
      expect(videos.has(clip.youtubeId)).toBe(false);
      ids.add(clip.id);
      videos.add(clip.youtubeId);
      manager.hostSkipPhase(code);
      manager.hostSkipPhase(code);
      manager.clipFinished(code);
      const finishGame = i === 8;
      for (const player of players) {
        manager.submitAnswer(code, player.id, finishGame ? 'same' : player.name);
      }
      manager.advanceFromReveal(code);
      if (finishGame) {
        expect(manager.getRoomState(code)!.phase).toBe('GAME_OVER');
        manager.returnToLobby(code);
        manager.startGame(code);
      }
    }
    expect(videos.has(manager.getRoomState(code)!.currentClip!.youtubeId)).toBe(true);
    manager.returnToLobby(code);
  });

  it('filters clips by enabledCategories and prevents disabling all categories', () => {
    let latestState: RoomStatePublic | null = null;
    const manager = new RoomManager({
      clipStore: createMockClipStore(),
      onStateChange: (_code, state) => {
        latestState = state;
      },
    });

    const code = manager.createRoom('host-1').code;
    manager.joinPlayer(code, 'P1', 's1');
    manager.joinPlayer(code, 'P2', 's2');

    // Default has all 6 categories enabled
    expect(latestState!.settings.enabledCategories).toHaveLength(6);

    // Attempting to set empty array is ignored (must keep >= 1 category)
    manager.updateSettings(code, { enabledCategories: [] });
    expect(latestState!.settings.enabledCategories).toHaveLength(6);

    // Restrict strictly to 'General Knowledge' (only wide-1 matches)
    manager.updateSettings(code, { enabledCategories: ['General Knowledge'] });
    expect(latestState!.settings.enabledCategories).toEqual(['General Knowledge']);

    manager.startGame(code);
    expect(latestState!.currentClip!.id).toBe('wide-1');
    expect(latestState!.currentClip!.category).toBe('General Knowledge');

    // If an enabled category has 0 matching clips in the pack, safely fall back to all clips
    manager.returnToLobby(code);
    manager.updateSettings(code, { enabledCategories: ['Music'] });
    manager.startGame(code);
    expect(latestState!.currentClip).not.toBeNull();
  });

  it('applies the N + 1 pool rule to avoid 50/50s and prefer clips with >= aliveCount + 1 answers', () => {
    const nPlusOneClips: ClipDefinition[] = [
      {
        id: 'narrow-two',
        title: 'Pure 50/50 Legacy Clip',
        youtubeId: 'SkVqJ1SGeL0',
        startSeconds: 0,
        endSeconds: 10,
        prompt: 'Pick one of two',
        category: 'Sports',
        tier: 'narrow',
        validAnswers: [
          { canonical: 'A', aliases: [] },
          { canonical: 'B', aliases: [] },
        ],
      },
      {
        id: 'narrow-three',
        title: 'Narrow 3-Answer Clip',
        youtubeId: 'LXb3EKWsInQ',
        startSeconds: 0,
        endSeconds: 10,
        prompt: 'Pick one of three',
        category: 'Sports',
        tier: 'narrow',
        validAnswers: [
          { canonical: 'A', aliases: [] },
          { canonical: 'B', aliases: [] },
          { canonical: 'C', aliases: [] },
        ],
      },
      {
        id: 'med-four',
        title: 'Medium 4-Answer Clip',
        youtubeId: 'aqz-KE-bpKQ',
        startSeconds: 0,
        endSeconds: 10,
        prompt: 'Pick one of four',
        category: 'Sports',
        tier: 'medium',
        validAnswers: [
          { canonical: 'A', aliases: [] },
          { canonical: 'B', aliases: [] },
          { canonical: 'C', aliases: [] },
          { canonical: 'D', aliases: [] },
        ],
      },
      {
        id: 'med-five',
        title: 'Medium 5-Answer Clip',
        youtubeId: 'jNQXAC9IVRw',
        startSeconds: 0,
        endSeconds: 10,
        prompt: 'Pick one of five',
        category: 'Sports',
        tier: 'medium',
        validAnswers: [
          { canonical: 'A', aliases: [] },
          { canonical: 'B', aliases: [] },
          { canonical: 'C', aliases: [] },
          { canonical: 'D', aliases: [] },
          { canonical: 'E', aliases: [] },
        ],
      },
    ];

    let latestState: RoomStatePublic | null = null;
    const manager = new RoomManager({
      clipStore: createMockClipStore(nPlusOneClips),
      onStateChange: (_code, state) => {
        latestState = state;
      },
    });

    // 2 alive players -> needs >= 3 answers, prefers narrow -> must pick narrow-three over narrow-two
    const code2 = manager.createRoom('host-2').code;
    manager.joinPlayer(code2, 'P1', 's1');
    manager.joinPlayer(code2, 'P2', 's2');
    manager.startGame(code2);
    expect(latestState!.currentClip!.id).toBe('narrow-three');

    // 4 alive players -> needs >= 5 answers, prefers medium -> must pick med-five over med-four
    const code4 = manager.createRoom('host-4').code;
    manager.joinPlayer(code4, 'P1', 'a1');
    manager.joinPlayer(code4, 'P2', 'a2');
    manager.joinPlayer(code4, 'P3', 'a3');
    manager.joinPlayer(code4, 'P4', 'a4');
    manager.startGame(code4);
    expect(latestState!.currentClip!.id).toBe('med-five');
  });
});
