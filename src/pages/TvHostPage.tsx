import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Volume2,
  VolumeX,
  Home,
  Bot,
  Play,
  SkipForward,
  Skull,
  ShieldCheck,
  Trophy,
  RotateCcw,
  Trash2,
  Eye,
  ExternalLink,
  Plus,
  SlidersHorizontal,
  Check,
} from 'lucide-react';
import { ALL_CLIP_CATEGORIES } from '../../shared/types';
import type { ClipCategory, ClipTier, RoomStatePublic, ServerInfo } from '../../shared/types';
import { getSocket } from '../lib/socket';
import { sound } from '../lib/sound';
import { getCategoryMeta } from '../lib/categories';
import { QrCodeBox } from '../components/QrCodeBox';
import { KillerRoller } from '../components/KillerRoller';
import { YouTubeClipPlayer, type YouTubeClipPlayerHandle } from '../components/YouTubeClipPlayer';

interface TvHostPageProps {
  initialRoomCode?: string;
  onNavigate: (path: string) => void;
}

const TILE_TILTS = [-1.4, 1.1, -0.8, 1.5, -1.2, 0.9, -1.5, 1.2, -0.9, 1.3];

const PLAYER_TILE_PALETTE = [
  { bg: '#22D3EE', text: '#111118' }, // Electric Cyan
  { bg: '#FF2A55', text: '#FFFDF7' }, // Razor Crimson
  { bg: '#FACC15', text: '#111118' }, // Acid Gold
  { bg: '#4ADE80', text: '#111118' }, // Toxic Emerald
  { bg: '#C084FC', text: '#111118' }, // Vivid Violet
  { bg: '#FB923C', text: '#111118' }, // Blaze Orange
  { bg: '#F472B6', text: '#111118' }, // Hot Pink
  { bg: '#38BDF8', text: '#111118' }, // Sky Laser
  { bg: '#A3E635', text: '#111118' }, // Lime Volt
  { bg: '#FB7185', text: '#111118' }, // Coral Flash
];

function tierLabel(tier: ClipTier): { text: string; badgeClass: string; stageClass: string } {
  if (tier === 'narrow') {
    return {
      text: '🔥 ENDGAME • TIGHT POOL',
      badgeClass: 'sticker-gold',
      stageClass: 'stage-crimson',
    };
  }
  if (tier === 'medium') {
    return {
      text: '⚡ MIDGAME • NARROWING POOL',
      badgeClass: 'sticker-ink',
      stageClass: 'stage-gold',
    };
  }
  return {
    text: '🌈 EARLY ROUND • WIDE POOL',
    badgeClass: 'sticker-gold',
    stageClass: 'stage-cyan',
  };
}

export function TvHostPage({ initialRoomCode, onNavigate }: TvHostPageProps) {
  const [room, setRoom] = useState<RoomStatePublic | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(sound.muted);
  const [nowMs, setNowMs] = useState(Date.now());
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const categoriesRef = useRef<HTMLDivElement | null>(null);
  const clipPlayerRef = useRef<YouTubeClipPlayerHandle | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevKillerRevealedRef = useRef<boolean>(false);
  const lastCountdownSecRef = useRef<number | null>(null);

  // Close categories popover on outside click or Escape
  useEffect(() => {
    if (!categoriesOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (categoriesRef.current && !categoriesRef.current.contains(e.target as Node)) {
        setCategoriesOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCategoriesOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [categoriesOpen]);

  // Fetch LAN IP info for QR code
  useEffect(() => {
    fetch('/api/server-info')
      .then((r) => r.json())
      .then((data: ServerInfo) => setServerInfo(data))
      .catch(() => {});
  }, []);

  // Connect & create or reattach room
  useEffect(() => {
    const socket = getSocket();

    const handleState = (next: RoomStatePublic) => {
      setRoom(next);
      setError(null);
    };

    socket.on('room:state', handleState);

    const storedCode = initialRoomCode || sessionStorage.getItem('atk_tv_room');

    const createFresh = () => {
      socket.emit('tv:createRoom', (res: { ok: boolean; state?: RoomStatePublic; error?: string }) => {
        if (res.ok && res.state) {
          setRoom(res.state);
          sessionStorage.setItem('atk_tv_room', res.state.code);
          window.history.replaceState({}, '', `/tv/${res.state.code}`);
        } else {
          setError(res.error ?? 'Failed to create room');
        }
      });
    };

    if (storedCode) {
      socket.emit(
        'tv:reattach',
        { code: storedCode },
        (res: { ok: boolean; state?: RoomStatePublic }) => {
          if (res.ok && res.state) {
            setRoom(res.state);
            sessionStorage.setItem('atk_tv_room', res.state.code);
          } else {
            createFresh();
          }
        }
      );
    } else {
      createFresh();
    }

    return () => {
      socket.off('room:state', handleState);
    };
  }, [initialRoomCode]);

  // Live clock for countdown bars
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 120);
    return () => clearInterval(interval);
  }, []);

  // Sound cues on transitions
  useEffect(() => {
    if (!room) return;
    if (prevPhaseRef.current !== room.phase) {
      prevPhaseRef.current = room.phase;
      lastCountdownSecRef.current = null;
      if (room.phase === 'PROMPT') sound.promptAppear();
      if (room.phase === 'GAME_OVER') sound.victory();
    }

    const revealed = Boolean(room.roundSummary?.killerRevealed);
    if (room.phase === 'REVEAL' && revealed && !prevKillerRevealedRef.current) {
      sound.revealSting();
      const hadElim = (room.roundSummary?.eliminatedIds.length ?? 0) > 0;
      setTimeout(() => {
        if (hadElim) sound.eliminated();
        else sound.survived();
      }, 450);
    }
    prevKillerRevealedRef.current = revealed;
  }, [room]);

  // Countdown tick in last 5 seconds of ANSWER
  const secondsLeft = useMemo(() => {
    if (!room?.phaseEndsAt) return null;
    return Math.max(0, Math.ceil((room.phaseEndsAt - nowMs) / 1000));
  }, [room?.phaseEndsAt, nowMs]);

  useEffect(() => {
    if (room?.phase === 'ANSWER' && secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 5) {
      if (lastCountdownSecRef.current !== secondsLeft) {
        lastCountdownSecRef.current = secondsLeft;
        sound.countdownTick(secondsLeft <= 3);
      }
    }
  }, [room?.phase, secondsLeft]);

  const joinUrl = useMemo(() => {
    if (!room) return '';
    const proto = window.location.protocol;
    const port = window.location.port ? `:${window.location.port}` : '';
    const host =
      serverInfo?.lanIp &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? `${serverInfo.lanIp}${port}`
        : window.location.host;
    return `${proto}//${host}/play?room=${room.code}`;
  }, [room, serverInfo]);

  const toggleMute = () => {
    sound.muted = !sound.muted;
    setMuted(sound.muted);
  };

  const socket = getSocket();

  const handleAddBot = () => {
    if (!room) return;
    socket.emit('tv:addBot', { code: room.code }, (res: { ok: boolean; error?: string }) => {
      if (!res.ok && res.error) setError(res.error);
    });
  };

  const handleStartGame = () => {
    if (!room) return;
    socket.emit('tv:startGame', { code: room.code }, (res: { ok: boolean; error?: string }) => {
      if (!res.ok && res.error) setError(res.error);
    });
  };

  const handleNewRoom = () => {
    sessionStorage.removeItem('atk_tv_room');
    onNavigate('/');
  };

  if (!room) {
    return (
      <div className="stage-wrap stage-cobalt">
        <div className="home-shell">
          <div className="game-card" style={{ padding: '2rem 2.5rem', textAlign: 'center' }}>
            <div className="display-title" style={{ fontSize: '2.2rem', marginBottom: '0.4rem' }}>
              SETTING UP TV STAGE…
            </div>
            {error && (
              <div className="sticker-badge sticker-crimson" style={{ marginTop: '0.6rem' }}>
                {error}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Phase-driven stage background
  const stageClass = (() => {
    if (room.phase === 'PROMPT' && room.currentClip) {
      return tierLabel(room.currentClip.tier).stageClass;
    }
    if (room.phase === 'CLIP') return 'stage-theater';
    if (room.phase === 'ANSWER') {
      return (secondsLeft ?? 99) <= 5 ? 'stage-crimson' : 'stage-cobalt';
    }
    if (room.phase === 'REVEAL') {
      return room.roundSummary?.killerRevealed ? 'stage-crimson' : 'stage-cobalt';
    }
    if (room.phase === 'GAME_OVER') return 'stage-gold';
    return 'stage-cobalt';
  })();

  const alivePlayers = room.players.filter((p) => p.alive);
  const currentKiller = room.players.find((p) => p.id === room.currentKillerId) ?? null;
  const enabledCategories =
    room.settings.enabledCategories && room.settings.enabledCategories.length > 0
      ? room.settings.enabledCategories
      : ALL_CLIP_CATEGORIES;

  const handleToggleCategory = (cat: ClipCategory) => {
    const isEnabled = enabledCategories.includes(cat);
    if (isEnabled && enabledCategories.length <= 1) {
      return; // Must keep at least 1 category enabled
    }
    const next = isEnabled
      ? enabledCategories.filter((c) => c !== cat)
      : [...enabledCategories, cat];
    socket.emit('tv:updateSettings', {
      code: room.code,
      settings: { enabledCategories: next },
    });
  };

  const handleSelectAllCategories = () => {
    socket.emit('tv:updateSettings', {
      code: room.code,
      settings: { enabledCategories: [...ALL_CLIP_CATEGORIES] },
    });
  };

  const isActiveGamePhase = room.phase !== 'LOBBY';

  return (
    <div className={`stage-wrap ${stageClass}`}>
      <div
        className={`tv-shell${
          room.phase === 'LOBBY'
            ? ' tv-shell-lobby'
            : room.phase === 'WHEEL' ||
                room.phase === 'CLIP' ||
                room.phase === 'ANSWER' ||
                room.phase === 'REVEAL'
              ? ' tv-shell-stage'
              : ''
        }`}
      >
        {/* Chunky Game-Show Top Bar */}
        {isActiveGamePhase ? (
          <header className="tv-topbar tv-topbar-active">
            <div className="tv-topbar-left">
              <div
                className="display-title"
                style={{
                  fontSize: '2.2rem',
                  color: 'var(--crimson)',
                  WebkitTextStroke: '1.2px var(--ink)',
                  textShadow: '2px 2px 0 var(--ink)',
                  lineHeight: 0.9,
                }}
              >
                AVOID THE KILLER
              </div>
              <span className="sticker-badge sticker-gold mono">ROOM {room.code}</span>
            </div>

            <div className="tv-topbar-center">
              {room.roundNumber > 0 && (
                <span className="sticker-badge sticker-ink tv-topbar-stat">
                  ROUND {room.roundNumber}
                </span>
              )}
              {room.players.length > 0 && (
                <span className="sticker-badge sticker-cyan tv-topbar-stat">
                  {alivePlayers.length} / {room.players.length} ALIVE
                </span>
              )}
            </div>

            <div className="tv-topbar-right">
              <button
                type="button"
                className="game-btn game-btn-cream game-btn-sm"
                onClick={toggleMute}
                title={muted ? 'Unmute SFX' : 'Mute SFX'}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={handleNewRoom}>
                <Home size={16} /> Exit
              </button>
            </div>
          </header>
        ) : (
          <header className="tv-topbar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div
                className="display-title"
                style={{
                  fontSize: '2.2rem',
                  color: 'var(--crimson)',
                  WebkitTextStroke: '1.2px var(--ink)',
                  textShadow: '2px 2px 0 var(--ink)',
                  lineHeight: 0.9,
                }}
              >
                AVOID THE KILLER
              </div>
              <span className="sticker-badge sticker-gold mono">ROOM {room.code}</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="game-btn game-btn-cream game-btn-sm"
                onClick={toggleMute}
                title={muted ? 'Unmute SFX' : 'Mute SFX'}
              >
                {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={handleNewRoom}>
                <Home size={16} /> Exit
              </button>
            </div>
          </header>
        )}

        {error && (
          <div
            className="game-card-sm anim-shake"
            style={{
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
              background: 'var(--crimson)',
              color: '#fffdf7',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
            }}
          >
            <span className="heading">{error}</span>
            <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {/* ================= PHASE: LOBBY ================= */}
        {room.phase === 'LOBBY' && (
          <div className="lobby-grid">
            {/* Left Column: Full-Height Join Card ONLY */}
            <div className="game-card lobby-join-card">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
                <span className="sticker-badge sticker-crimson">📱 JOIN ON YOUR PHONE</span>
                <div className="room-code-banner">
                  <div className="room-code-big">{room.code}</div>
                </div>
              </div>

              <div className="lobby-qr-wrap">
                <QrCodeBox url={joinUrl} size={240} />
              </div>

              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="mono lobby-url-pill" title={joinUrl}>
                  {joinUrl}
                </div>

                <a
                  href={`/play?room=${room.code}`}
                  target="_blank"
                  rel="noreferrer"
                  className="game-btn game-btn-cream game-btn-sm"
                  style={{ width: '100%' }}
                >
                  <ExternalLink size={14} /> Open Phone Tab on This PC
                </a>
              </div>
            </div>

            {/* Right Column: 10-Slot Players Lobby + Bottom Control Strip */}
            <div className="lobby-right-col">
              {/* Top Card: Players Lobby (5x2 Permanent 10-Slot Grid) */}
              <div className="game-card lobby-players-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexShrink: 0, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                      <h2 className="display-title" style={{ margin: 0, fontSize: 'clamp(1.9rem, 3.2vh, 2.5rem)' }}>
                        PLAYERS LOBBY
                      </h2>
                      <span className="sticker-badge sticker-cyan mono">
                        {room.players.length} / 10
                      </span>
                    </div>
                    <div style={{ color: 'var(--ink-muted)', fontSize: '0.86rem', fontWeight: 600, marginTop: '0.15rem' }}>
                      4–10 players recommended • 2+ players to launch
                    </div>
                  </div>

                  <button
                    type="button"
                    className="game-btn game-btn-cream game-btn-sm"
                    onClick={handleAddBot}
                    disabled={room.players.length >= 10}
                  >
                    <Bot size={15} /> + Add Bot Player
                  </button>
                </div>

                <div className="lobby-slots-grid">
                  {Array.from({ length: 10 }, (_, idx) => {
                    const p = room.players[idx];
                    if (!p) {
                      return (
                        <div key={`empty-${idx}`} className="lobby-slot-empty">
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              border: '2px dashed rgba(17, 17, 24, 0.24)',
                              display: 'grid',
                              placeItems: 'center',
                            }}
                          >
                            <Plus size={16} strokeWidth={2.5} />
                          </div>
                          <span
                            className="heading"
                            style={{
                              fontSize: '0.72rem',
                              letterSpacing: '0.07em',
                              textTransform: 'uppercase',
                              opacity: 0.75,
                            }}
                          >
                            Slot {idx + 1}
                          </span>
                        </div>
                      );
                    }

                    const palette = PLAYER_TILE_PALETTE[idx % PLAYER_TILE_PALETTE.length];
                    const tilt = TILE_TILTS[idx % TILE_TILTS.length];
                    return (
                      <div
                        key={p.id}
                        className="lobby-slot-filled anim-pop"
                        style={{
                          background: palette.bg,
                          color: palette.text,
                          transform: `rotate(${tilt}deg)`,
                        }}
                      >
                        <button
                          type="button"
                          className="game-btn game-btn-cream game-btn-sm"
                          style={{
                            position: 'absolute',
                            top: 6,
                            right: 6,
                            padding: '0.26rem 0.34rem',
                            borderWidth: 2,
                            boxShadow: '0 2px 0 var(--ink)',
                          }}
                          onClick={() => socket.emit('tv:removePlayer', { code: room.code, playerId: p.id })}
                          title="Remove player"
                        >
                          <Trash2 size={12} />
                        </button>

                        <div className="lobby-slot-avatar">{p.avatar}</div>

                        <div
                          className="heading"
                          style={{
                            fontSize: 'clamp(0.92rem, 1.5vh, 1.15rem)',
                            maxWidth: '100%',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            padding: '0 0.2rem',
                          }}
                        >
                          {p.name}
                        </div>

                        <div
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            letterSpacing: '0.06em',
                            opacity: 0.92,
                          }}
                        >
                          {p.isBot ? '🤖 AI BOT' : p.connected ? '✓ READY' : '⏳ REJOINING…'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Card: Horizontal Control Strip */}
              <div className="game-card lobby-control-strip">
                <div className="lobby-control-items">
                  {/* Answer Timer */}
                  <div className="lobby-control-group">
                    <span className="lobby-control-label">Answer Timer</span>
                    <div style={{ display: 'flex', gap: '0.32rem' }}>
                      {[15, 20, 30].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`game-btn game-btn-sm ${
                            room.settings.answerSeconds === sec ? 'game-btn-gold' : 'game-btn-cream'
                          }`}
                          style={{ padding: '0.38rem 0.62rem', fontSize: '0.78rem' }}
                          onClick={() =>
                            socket.emit('tv:updateSettings', {
                              code: room.code,
                              settings: { answerSeconds: sec },
                            })
                          }
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ghost Killers */}
                  <div className="lobby-control-group">
                    <span className="lobby-control-label">Ghost Killers</span>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Ghost Killers"
                      aria-checked={room.settings.allowGhostKillers}
                      data-checked={room.settings.allowGhostKillers}
                      className="game-toggle"
                      onClick={() =>
                        socket.emit('tv:updateSettings', {
                          code: room.code,
                          settings: { allowGhostKillers: !room.settings.allowGhostKillers },
                        })
                      }
                    >
                      <span className="game-toggle-thumb" />
                    </button>
                  </div>

                  {/* Strict Valid Answers */}
                  <div className="lobby-control-group">
                    <span className="lobby-control-label">Strict Valid Answers</span>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Strict Valid Answers"
                      aria-checked={room.settings.strictValidAnswers}
                      data-checked={room.settings.strictValidAnswers}
                      className="game-toggle"
                      onClick={() =>
                        socket.emit('tv:updateSettings', {
                          code: room.code,
                          settings: { strictValidAnswers: !room.settings.strictValidAnswers },
                        })
                      }
                    >
                      <span className="game-toggle-thumb" />
                    </button>
                  </div>

                  {/* Categories Popover Trigger */}
                  <div className="lobby-control-group">
                    <span className="lobby-control-label">Clip Categories</span>
                    <div className="lobby-categories-anchor" ref={categoriesRef}>
                      <button
                        type="button"
                        className={`game-btn game-btn-sm ${
                          enabledCategories.length < ALL_CLIP_CATEGORIES.length
                            ? 'game-btn-gold'
                            : 'game-btn-cream'
                        }`}
                        style={{ padding: '0.38rem 0.72rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                        onClick={() => setCategoriesOpen((open) => !open)}
                        aria-expanded={categoriesOpen}
                      >
                        <SlidersHorizontal size={13} /> Categories ({enabledCategories.length}/{ALL_CLIP_CATEGORIES.length})
                      </button>

                      {categoriesOpen && (
                        <div className="game-card-sm category-popover anim-pop">
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <span className="heading" style={{ fontSize: '0.88rem', color: 'var(--ink)' }}>
                              CLIP CATEGORIES ({room.totalClipsAvailable} CLIPS)
                            </span>
                            {enabledCategories.length < ALL_CLIP_CATEGORIES.length && (
                              <button
                                type="button"
                                className="game-btn game-btn-cyan game-btn-sm"
                                style={{ padding: '0.2rem 0.55rem', fontSize: '0.7rem' }}
                                onClick={handleSelectAllCategories}
                              >
                                All
                              </button>
                            )}
                          </div>

                          <div className="category-popover-grid">
                            {ALL_CLIP_CATEGORIES.map((cat) => {
                              const meta = getCategoryMeta(cat);
                              const isOn = enabledCategories.includes(cat);
                              const isLastEnabled = isOn && enabledCategories.length === 1;
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  className="category-toggle-row"
                                  data-enabled={isOn}
                                  disabled={isLastEnabled}
                                  title={isLastEnabled ? 'At least 1 category must stay enabled' : undefined}
                                  onClick={() => handleToggleCategory(cat)}
                                >
                                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                    <span>{meta.emoji}</span>
                                    <span>{cat}</span>
                                  </span>
                                  <span
                                    style={{
                                      width: 22,
                                      height: 22,
                                      borderRadius: 7,
                                      border: '2px solid var(--ink)',
                                      background: isOn ? 'var(--emerald)' : '#ffffff',
                                      display: 'grid',
                                      placeItems: 'center',
                                      flexShrink: 0,
                                    }}
                                  >
                                    {isOn && <Check size={13} strokeWidth={3} />}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', fontWeight: 600 }}>
                            Keep at least 1 category enabled.
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Primary CTA */}
                <button
                  type="button"
                  className="game-btn game-btn-crimson"
                  disabled={room.players.length < 2}
                  onClick={handleStartGame}
                  style={{
                    padding: '0.88rem 1.45rem',
                    fontSize: '1.05rem',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  <Play size={19} fill="currentColor" /> START GAME!
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= PHASE: WHEEL (CS:GO Case-Opening Roller) ================= */}
        {room.phase === 'WHEEL' && room.wheel && (
          <div className="tv-phase-stage">
            <div className="tv-stage-hero tv-stage-hero-wheel">
              {room.players.some((p) => !p.alive) && room.settings.allowGhostKillers && (
                <div style={{ display: 'flex', gap: '0.7rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <span className="sticker-badge sticker-violet sticker-tilt-r">
                    💀 ELIMINATED PLAYERS ARE STILL IN THE ROLL!
                  </span>
                </div>
              )}
              <div
                className="game-logo"
                style={{ fontSize: 'clamp(2.5rem, 5.2vh, 4rem)', lineHeight: 0.95 }}
              >
                WHO IS THE KILLER?
              </div>
            </div>

            <div className="tv-stage-middle">
              <KillerRoller wheel={room.wheel} players={room.players} />
            </div>

            <div className="tv-stage-footer">
              <button
                type="button"
                className="game-btn game-btn-cream game-btn-sm"
                onClick={() => socket.emit('tv:skipPhase', { code: room.code })}
              >
                <SkipForward size={15} /> Skip to Topic
              </button>
            </div>
          </div>
        )}

        {/* ================= PHASE: PROMPT ================= */}
        {room.phase === 'PROMPT' && room.currentClip && (() => {
          const catMeta = getCategoryMeta(room.currentClip.category);
          return (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', gap: '1.65rem' }}>
              <div style={{ display: 'flex', gap: '0.8rem', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' }}>
                <span className={`sticker-badge ${catMeta.badgeClass} sticker-tilt-l`} style={{ fontSize: '0.94rem', padding: '0.48rem 1.15rem' }}>
                  {catMeta.emoji} {catMeta.label}
                </span>
                {currentKiller && (
                  <span className={`sticker-badge ${!currentKiller.alive ? 'sticker-violet' : 'sticker-crimson'} sticker-tilt-r`} style={{ fontSize: '0.94rem', padding: '0.48rem 1.15rem' }}>
                    {!currentKiller.alive ? '👻 GHOST KILLER: ' : '🔪 KILLER: '}
                    {currentKiller.avatar} {currentKiller.name}
                  </span>
                )}
              </div>

              <div
                className="game-card anim-slam"
                style={{
                  maxWidth: 960,
                  width: '100%',
                  padding: '2.75rem 2.5rem',
                  transform: 'rotate(-0.6deg)',
                }}
              >
                <div
                  className="heading"
                  style={{
                    fontSize: '0.86rem',
                    letterSpacing: '0.16em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-muted)',
                    marginBottom: '0.9rem',
                  }}
                >
                  👀 WATCH CLOSELY • THIS ROUND&apos;S TOPIC
                </div>
                <div
                  className="heading"
                  style={{
                    fontSize: 'clamp(2.4rem, 5.2vw, 4.2rem)',
                    lineHeight: 1.08,
                    color: 'var(--ink)',
                  }}
                >
                  &ldquo;{room.currentClip.prompt}&rdquo;
                </div>
                {room.currentClip.hint && (
                  <p
                    style={{
                      margin: '1.15rem auto 0',
                      maxWidth: 720,
                      color: 'var(--ink-muted)',
                      fontSize: '1.08rem',
                      fontWeight: 600,
                      lineHeight: 1.4,
                    }}
                  >
                    💡 {room.currentClip.hint}
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <span className="sticker-badge sticker-cream mono" style={{ fontSize: '1.05rem', padding: '0.5rem 1.1rem' }}>
                  🎬 CLIP STARTS IN {secondsLeft ?? 0}s…
                </span>
                <button
                  type="button"
                  className="game-btn game-btn-gold game-btn-sm"
                  onClick={() => socket.emit('tv:skipPhase', { code: room.code })}
                >
                  <SkipForward size={15} /> Play Clip Now
                </button>
              </div>
            </div>
          );
        })()}

        {/* ================= PHASE: CLIP (9:16 YouTube Shorts Stage) ================= */}
        {room.phase === 'CLIP' && room.currentClip && (() => {
          const catMeta = getCategoryMeta(room.currentClip.category);
          const killerIsGhost = Boolean(currentKiller && !currentKiller.alive);
          return (
            <div className="tv-phase-stage clip-shorts-layout">
              {/* Top Zone: Full-Width Topic Header */}
              <div className="game-card-sm clip-topic-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <span className="sticker-badge sticker-cyan" style={{ fontSize: '0.72rem', padding: '0.24rem 0.68rem' }}>
                    TOPIC
                  </span>
                  <span className={`sticker-badge ${catMeta.badgeClass}`} style={{ fontSize: '0.72rem', padding: '0.24rem 0.68rem' }}>
                    {catMeta.emoji} {catMeta.label}
                  </span>
                </div>
                <div
                  className="heading"
                  style={{
                    fontSize: 'clamp(1.35rem, 2.5vw, 2.05rem)',
                    color: 'var(--ink)',
                    lineHeight: 1.15,
                  }}
                >
                  {room.currentClip.prompt}
                </div>
              </div>

              {/* Main Stage: Left Killer Spotlight | Center 9:16 Shorts | Right Host Controls */}
              <div className="clip-shorts-stage">
                {/* Left Panel: Unmistakable Killer Spotlight Card */}
                <div className="clip-side-col">
                  {currentKiller && (
                    <div
                      className={`game-card clip-killer-spotlight${
                        killerIsGhost ? ' clip-killer-spotlight-ghost' : ''
                      } anim-pop`}
                    >
                      <div className="clip-killer-spotlight-eyebrow">
                        {killerIsGhost ? '👻 GHOST KILLER' : '🔪 THIS ROUND\'S KILLER'}
                      </div>
                      <div className="clip-killer-spotlight-avatar">{currentKiller.avatar}</div>
                      <div className="display-title clip-killer-spotlight-name">
                        {currentKiller.name}
                      </div>
                      <p className="clip-killer-spotlight-sub">
                        Do NOT match their answer!
                      </p>
                    </div>
                  )}
                </div>

                {/* Center Panel: 9:16 Vertical YouTube Shorts Bezel */}
                <div className="clip-shorts-center">
                  <YouTubeClipPlayer
                    ref={clipPlayerRef}
                    youtubeId={room.currentClip.youtubeId}
                    startSeconds={room.currentClip.startSeconds}
                    endSeconds={room.currentClip.endSeconds}
                    autoPlay
                    aspectRatio="9/16"
                    hideFooterCard
                    onEnded={() => socket.emit('tv:clipEnded', { code: room.code })}
                    onSkip={() => socket.emit('tv:clipEnded', { code: room.code })}
                  />
                </div>

                {/* Right Panel: Clean Stacked Host Controls */}
                <div className="clip-side-col">
                  <div className="game-card clip-controls-card">
                    <div className="clip-controls-eyebrow">HOST CONTROLS</div>
                    <button
                      type="button"
                      className="game-btn game-btn-cream"
                      style={{ width: '100%' }}
                      onClick={() => clipPlayerRef.current?.replay()}
                    >
                      <RotateCcw size={18} /> REPLAY CLIP
                    </button>
                    <button
                      type="button"
                      className="game-btn game-btn-cyan game-btn-lg"
                      style={{ width: '100%', padding: '1rem 1.2rem', fontSize: '1.08rem' }}
                      onClick={() => socket.emit('tv:clipEnded', { code: room.code })}
                    >
                      START ANSWERS →
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ================= PHASE: ANSWER ================= */}
        {room.phase === 'ANSWER' && room.currentClip && (() => {
          const activeAnswerPlayers = room.players.filter(
            (p) => p.alive || p.id === room.currentKillerId
          );
          const isCompact = activeAnswerPlayers.length >= 5;

          return (
            <div className="tv-phase-stage">
              {/* Top Hero Zone: Topic + Countdown */}
              <div className="tv-stage-hero tv-stage-hero-answer">
                <span
                  className="sticker-badge sticker-gold sticker-tilt-l"
                  style={{ fontSize: '0.88rem', padding: '0.38rem 0.95rem' }}
                >
                  📱 SUBMIT ON YOUR PHONES NOW!
                </span>
                <div
                  className="game-logo"
                  style={{
                    fontSize: 'clamp(2.05rem, 4.2vh, 3.55rem)',
                    maxWidth: 980,
                    lineHeight: 0.96,
                  }}
                >
                  {room.currentClip.prompt}
                </div>

                <div
                  className={`game-card mono ${(secondsLeft ?? 99) <= 5 ? 'anim-urgent' : ''}`}
                  style={{
                    padding: '0.48rem 1.9rem',
                    background: (secondsLeft ?? 99) <= 5 ? 'var(--gold)' : 'var(--card-light)',
                    color: (secondsLeft ?? 99) <= 5 ? 'var(--crimson-deep)' : 'var(--ink)',
                    fontSize: 'clamp(2.4rem, 5.2vh, 4.4rem)',
                    fontWeight: 800,
                    lineHeight: 1,
                    borderRadius: 999,
                  }}
                >
                  {secondsLeft ?? 0}s
                </div>
              </div>

              {/* Middle Stage: Centered Dynamic Live Lock-In Cards */}
              <div className="tv-stage-middle">
                <div className={`tv-cards-flex${isCompact ? ' tv-cards-flex-compact' : ''}`}>
                  {activeAnswerPlayers.map((p) => {
                    const isKiller = p.id === room.currentKillerId;
                    const isGhost = isKiller && !p.alive;
                    const statusBg = p.hasSubmitted
                      ? isGhost
                        ? 'var(--violet)'
                        : isKiller
                          ? 'var(--crimson)'
                          : 'var(--emerald)'
                      : 'var(--card-warm)';
                    const statusColor =
                      p.hasSubmitted && isKiller ? '#fffdf7' : 'var(--ink)';

                    return (
                      <div
                        key={p.id}
                        className={`game-card-sm tv-card-slot answer-card${
                          isGhost
                            ? ' answer-card-ghost'
                            : isKiller
                              ? ' answer-card-killer'
                              : ''
                        }${p.hasSubmitted ? ' anim-pop' : ''}`}
                      >
                        <div className="answer-card-body">
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '0.5rem',
                            }}
                          >
                            <div className="answer-card-avatar">{p.avatar}</div>
                            {isKiller ? (
                              <span
                                className={`sticker-badge ${
                                  isGhost ? 'sticker-violet' : 'sticker-crimson'
                                }`}
                                style={{ fontSize: isCompact ? '0.7rem' : '0.76rem' }}
                              >
                                {isGhost ? '👻 GHOST KILLER' : '🔪 KILLER'}
                              </span>
                            ) : (
                              <span
                                className="sticker-badge sticker-cyan"
                                style={{ fontSize: isCompact ? '0.7rem' : '0.76rem' }}
                              >
                                SURVIVOR
                              </span>
                            )}
                          </div>

                          <div
                            className="heading"
                            style={{
                              fontSize: isCompact
                                ? 'clamp(1.15rem, 1.9vh, 1.4rem)'
                                : 'clamp(1.35rem, 2.4vh, 1.75rem)',
                              color: 'var(--ink)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {p.name}
                          </div>
                        </div>

                        <div
                          className="answer-status-bar"
                          style={{
                            background: statusBg,
                            color: statusColor,
                          }}
                        >
                          {p.hasSubmitted ? '✓ LOCKED IN!' : '✏️ TYPING…'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Footer Bar */}
              <div className="tv-stage-footer">
                <button
                  type="button"
                  className="game-btn game-btn-cream game-btn-sm"
                  onClick={() => socket.emit('tv:skipPhase', { code: room.code })}
                >
                  <SkipForward size={15} /> End Timer &amp; Reveal Now
                </button>
              </div>
            </div>
          );
        })()}

        {/* ================= PHASE: REVEAL ================= */}
        {room.phase === 'REVEAL' && room.roundSummary && (() => {
          const summary = room.roundSummary;
          const isCompact = summary.survivorAnswers.length >= 5;

          return (
            <div className="tv-phase-stage">
              {/* Top Hero Zone: Compact Killer Reveal Banner + Outcome Pill */}
              <div className="tv-stage-hero">
                <div
                  className={`game-card reveal-killer-banner ${
                    summary.killerRevealed ? 'anim-slam' : ''
                  }`}
                  style={{
                    background: summary.killerRevealed ? 'var(--card-light)' : 'var(--card-warm)',
                  }}
                >
                  {!summary.killerRevealed ? (
                    <div style={{ padding: '0.25rem 0' }}>
                      <div
                        className="heading"
                        style={{
                          fontSize: '0.86rem',
                          letterSpacing: '0.14em',
                          color: summary.killerWasGhost ? 'var(--violet-deep)' : 'var(--crimson-deep)',
                          textTransform: 'uppercase',
                          marginBottom: '0.3rem',
                        }}
                      >
                        {summary.killerWasGhost ? '👻 GHOST KILLER' : '🔪 KILLER'} • {summary.killerName}
                      </div>
                      <div
                        className="display-title"
                        style={{ fontSize: 'clamp(2.2rem, 4.4vh, 3.2rem)', color: 'var(--ink)' }}
                      >
                        🥁 LOCKING KILLER&apos;S TARGET…
                      </div>
                      <div
                        style={{
                          color: 'var(--ink-muted)',
                          fontSize: '0.94rem',
                          fontWeight: 600,
                          marginTop: '0.3rem',
                        }}
                      >
                        {summary.clip.prompt}
                      </div>
                      <button
                        type="button"
                        className="game-btn game-btn-crimson game-btn-sm"
                        style={{ marginTop: '0.7rem' }}
                        onClick={() => socket.emit('tv:skipPhase', { code: room.code })}
                      >
                        <Eye size={15} /> Reveal Killer&apos;s Answer Now
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div
                        className="heading"
                        style={{
                          fontSize: '0.92rem',
                          letterSpacing: '0.14em',
                          color: summary.killerWasGhost ? 'var(--violet-deep)' : 'var(--crimson-deep)',
                          textTransform: 'uppercase',
                        }}
                      >
                        {summary.killerWasGhost ? '👻 ' : '🔪 '}
                        {summary.killerName} CHOSE
                      </div>
                      <div
                        className="display-title"
                        style={{
                          fontSize: 'clamp(3rem, 6.2vh, 5.2rem)',
                          color: summary.killerWasGhost ? 'var(--violet)' : 'var(--crimson)',
                          WebkitTextStroke: '2px var(--ink)',
                          textShadow: '4px 4px 0 var(--ink)',
                          margin: '0.15rem 0 0.25rem',
                        }}
                      >
                        {summary.killerAnswer.canonicalAnswer ?? summary.killerAnswer.rawAnswer}
                      </div>
                      <div
                        style={{
                          color: 'var(--ink-muted)',
                          fontSize: '0.96rem',
                          fontWeight: 600,
                        }}
                      >
                        {summary.clip.prompt}
                      </div>
                      {summary.killerAnswer.canonicalAnswer &&
                        summary.killerAnswer.rawAnswer.toLowerCase() !==
                          summary.killerAnswer.canonicalAnswer.toLowerCase() && (
                          <div style={{ color: 'var(--ink-soft)', fontSize: '0.82rem', fontWeight: 600, marginTop: '0.2rem' }}>
                            Typed: &ldquo;{summary.killerAnswer.rawAnswer}&rdquo;
                          </div>
                        )}
                      {summary.killerAnswer.autoPicked && (
                        <div style={{ color: 'var(--ink-muted)', fontSize: '0.78rem', fontWeight: 700, marginTop: '0.22rem' }}>
                          (Killer timed out — auto-picked from clip pool)
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Outcome Callout Sticker */}
                {summary.killerRevealed && (
                  <div className="anim-pop">
                    {summary.outcome === 'SUDDEN_DEATH_WIPEOUT' && (
                      <span
                        className="sticker-badge sticker-gold"
                        style={{ fontSize: '0.94rem', padding: '0.45rem 1.15rem' }}
                      >
                        ⚡ TOTAL WIPEOUT BY GHOST KILLER — SUDDEN DEATH! EVERYONE SURVIVES!
                      </span>
                    )}
                    {summary.outcome === 'NO_MATCHES' && (
                      <span
                        className="sticker-badge sticker-emerald"
                        style={{ fontSize: '0.94rem', padding: '0.45rem 1.15rem' }}
                      >
                        🛡️ NOBODY MATCHED THE KILLER — EVERYONE SURVIVES!
                      </span>
                    )}
                    {summary.outcome === 'ELIMINATIONS' && (
                      <span
                        className="sticker-badge sticker-gold"
                        style={{ fontSize: '0.94rem', padding: '0.45rem 1.15rem' }}
                      >
                        💀 {summary.eliminatedIds.length} PLAYER
                        {summary.eliminatedIds.length === 1 ? '' : 'S'} ELIMINATED!
                      </span>
                    )}
                    {summary.outcome === 'WINNER' && (
                      <span
                        className="sticker-badge sticker-gold"
                        style={{ fontSize: '0.98rem', padding: '0.45rem 1.25rem' }}
                      >
                        🏆 ONLY ONE SURVIVOR REMAINS!
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Middle Stage: Centered Dynamic Survivor Answer Cards */}
              <div className="tv-stage-middle">
                <div className={`tv-cards-flex${isCompact ? ' tv-cards-flex-compact' : ''}`}>
                  {summary.survivorAnswers.map((ans) => {
                    const p = room.players.find((pl) => pl.id === ans.playerId);
                    const showVerdict = summary.killerRevealed;
                    const isOut = showVerdict && ans.eliminatedThisRound;
                    const isSafe = showVerdict && !ans.eliminatedThisRound;

                    return (
                      <div
                        key={ans.playerId}
                        className={`game-card-sm tv-card-slot reveal-card ${
                          isOut ? 'anim-shake' : isSafe ? 'anim-pop' : ''
                        }`}
                        style={{
                          background: isOut ? '#f1d5db' : isSafe ? '#ecfdf5' : 'var(--card-light)',
                          opacity: isOut ? 0.9 : 1,
                        }}
                      >
                        {/* Top Row: Avatar + Name (left) & SAFE/OUT Sticker (right) */}
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.45rem',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.45rem',
                              minWidth: 0,
                            }}
                          >
                            <span style={{ fontSize: isCompact ? '1.3rem' : '1.5rem', flexShrink: 0 }}>
                              {p?.avatar ?? '👤'}
                            </span>
                            <span
                              className="heading"
                              style={{
                                fontSize: isCompact ? '0.98rem' : '1.1rem',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {ans.playerName}
                            </span>
                          </div>

                          {showVerdict && (
                            <span
                              className={`sticker-badge ${
                                isOut
                                  ? 'sticker-crimson sticker-tilt-r'
                                  : 'sticker-emerald sticker-tilt-l'
                              }`}
                              style={{ fontSize: '0.72rem', padding: '0.24rem 0.65rem' }}
                            >
                              {isOut ? (
                                <>
                                  <Skull size={12} /> OUT
                                </>
                              ) : (
                                <>
                                  <ShieldCheck size={12} /> SAFE
                                </>
                              )}
                            </span>
                          )}
                        </div>

                        {/* Center Hero Answer — 10-Foot Readability */}
                        <div className="reveal-card-answer">
                          <span
                            className="display-title"
                            style={{
                              fontSize: isCompact
                                ? 'clamp(1.8rem, 3.2vh, 2.55rem)'
                                : 'clamp(2.3rem, 4.6vh, 3.55rem)',
                              color: ans.timedOut ? 'var(--ink-muted)' : 'var(--ink)',
                              textDecoration: isOut ? 'line-through' : 'none',
                              textDecorationThickness: '3px',
                              textDecorationColor: 'var(--crimson)',
                            }}
                          >
                            {ans.timedOut ? '(No Answer)' : ans.rawAnswer}
                          </span>
                        </div>

                        {/* Compact Meta Pills Below Answer */}
                        <div
                          style={{
                            display: 'flex',
                            gap: '0.35rem',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'center',
                            minHeight: 22,
                          }}
                        >
                          {ans.canonicalAnswer &&
                            ans.canonicalAnswer.toLowerCase() !== ans.rawAnswer.toLowerCase() && (
                              <span
                                className="sticker-badge sticker-cream"
                                style={{ fontSize: '0.66rem', padding: '0.16rem 0.48rem' }}
                              >
                                → {ans.canonicalAnswer}
                              </span>
                            )}
                          {!ans.isValidForClip && !ans.timedOut && (
                            <span
                              className="sticker-badge sticker-gold"
                              style={{ fontSize: '0.66rem', padding: '0.16rem 0.48rem' }}
                            >
                              Unlisted
                            </span>
                          )}
                          {showVerdict && ans.eliminationReason === 'MATCHED_KILLER' && (
                            <span
                              style={{
                                fontSize: '0.72rem',
                                color: 'var(--crimson-deep)',
                                fontWeight: 700,
                              }}
                            >
                              Matched ({ans.matchMethod})
                            </span>
                          )}
                          {showVerdict && ans.eliminationReason === 'TIMED_OUT' && (
                            <span
                              style={{
                                fontSize: '0.72rem',
                                color: 'var(--crimson-deep)',
                                fontWeight: 700,
                              }}
                            >
                              Timed out
                            </span>
                          )}
                          {showVerdict && ans.eliminationReason === 'INVALID_ANSWER' && (
                            <span
                              style={{
                                fontSize: '0.72rem',
                                color: 'var(--crimson-deep)',
                                fontWeight: 700,
                              }}
                            >
                              Invalid answer
                            </span>
                          )}
                          {ans.hostOverridden && (
                            <span
                              className="sticker-badge sticker-violet"
                              style={{ fontSize: '0.66rem', padding: '0.16rem 0.48rem' }}
                            >
                              Overridden
                            </span>
                          )}
                        </div>

                        {/* Low-Profile Corner Host Override Button */}
                        {showVerdict && (
                          <button
                            type="button"
                            className="reveal-override-btn"
                            title={
                              ans.eliminatedThisRound
                                ? 'Override → Mark Safe'
                                : 'Override → Eliminate'
                            }
                            onClick={() =>
                              socket.emit('tv:toggleOverride', {
                                code: room.code,
                                playerId: ans.playerId,
                              })
                            }
                          >
                            <RotateCcw size={10} /> Override
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Footer Bar */}
              <div className="tv-stage-footer">
                {summary.killerRevealed ? (
                  <button
                    type="button"
                    className="game-btn game-btn-gold game-btn-lg"
                    onClick={() => socket.emit('tv:nextRound', { code: room.code })}
                  >
                    {alivePlayers.length <= 1 ? (
                      <>
                        <Trophy size={22} /> CROWN WINNER!
                      </>
                    ) : (
                      <>NEXT ROUND ({alivePlayers.length} ALIVE) →</>
                    )}
                  </button>
                ) : (
                  <div style={{ height: 52 }} />
                )}
              </div>
            </div>
          );
        })()}

        {/* ================= PHASE: GAME_OVER ================= */}
        {room.phase === 'GAME_OVER' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1.5rem', textAlign: 'center' }}>
            {(() => {
              const winner = room.players.find((p) => p.id === room.winnerId);
              const sortedKillers = [...room.players].sort((a, b) => b.kills - a.kills);

              return (
                <>
                  <div
                    className="anim-float"
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 28,
                      background: 'var(--card-light)',
                      border: '4px solid var(--ink)',
                      boxShadow: '0 8px 0 var(--ink)',
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Trophy size={54} color="var(--gold-deep)" strokeWidth={2.4} />
                  </div>

                  <div>
                    <span className="sticker-badge sticker-crimson sticker-tilt-l" style={{ fontSize: '0.95rem', marginBottom: '0.65rem' }}>
                      🏆 LAST SURVIVOR STANDING
                    </span>
                    <div
                      className="game-logo-hero anim-slam"
                      style={{
                        fontSize: 'clamp(3.8rem, 9.5vw, 6.8rem)',
                        marginTop: '0.25rem',
                      }}
                    >
                      {winner ? `${winner.avatar} ${winner.name}` : 'MATCH COMPLETE'}
                    </div>
                    <div style={{ marginTop: '0.55rem' }}>
                      <span className="sticker-badge sticker-cream" style={{ fontSize: '0.95rem' }}>
                        Survived {room.roundNumber} round{room.roundNumber === 1 ? '' : 's'} without matching the killer!
                      </span>
                    </div>
                  </div>

                  <div
                    className="game-card"
                    style={{
                      width: '100%',
                      maxWidth: 820,
                      padding: '1.45rem',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div className="display-title" style={{ fontSize: '1.9rem' }}>
                        MATCH STANDINGS &amp; MOST DEADLY KILLERS
                      </div>
                      <span className="sticker-badge sticker-ink">TOP KILLERS</span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.8rem' }}>
                      {sortedKillers.map((p, idx) => (
                        <div
                          key={p.id}
                          style={{
                            background: p.id === room.winnerId ? '#fef9c3' : 'var(--card-warm)',
                            border: '3px solid var(--ink)',
                            borderRadius: 16,
                            boxShadow: '0 4px 0 var(--ink)',
                            padding: '0.75rem 0.9rem',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '0.5rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                            <span
                              className="mono"
                              style={{
                                fontSize: '0.78rem',
                                fontWeight: 800,
                                color: 'var(--ink-muted)',
                              }}
                            >
                              #{idx + 1}
                            </span>
                            <span style={{ fontSize: '1.45rem' }}>{p.avatar}</span>
                            <div style={{ minWidth: 0 }}>
                              <div className="heading" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {p.name}
                              </div>
                              <div
                                style={{
                                  fontSize: '0.74rem',
                                  fontWeight: 700,
                                  color: p.alive ? 'var(--emerald-deep)' : 'var(--ink-muted)',
                                }}
                              >
                                {p.alive ? '🏆 WINNER' : `Out Round ${p.eliminatedRound ?? '?'}`}
                              </div>
                            </div>
                          </div>
                          <span className="sticker-badge sticker-crimson" style={{ fontSize: '0.76rem' }}>
                            🔪 {p.kills}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="game-btn game-btn-crimson game-btn-lg"
                      onClick={() => socket.emit('tv:startGame', { code: room.code })}
                    >
                      <RotateCcw size={20} /> PLAY AGAIN!
                    </button>
                    <button
                      type="button"
                      className="game-btn game-btn-cream game-btn-lg"
                      onClick={() => socket.emit('tv:returnToLobby', { code: room.code })}
                    >
                      Back to Lobby
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
