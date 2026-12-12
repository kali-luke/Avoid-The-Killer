import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Send, CheckCircle2, Skull, ShieldCheck, Trophy, Home, Eye } from 'lucide-react';
import type { PlayerPublic, RoomStatePublic } from '../../shared/types';
import { getSocket } from '../lib/socket';
import { sound } from '../lib/sound';

interface PhonePlayerPageProps {
  initialRoomCode?: string;
  onNavigate: (path: string) => void;
}

interface StoredSession {
  code: string;
  playerId: string;
  name: string;
}

const SESSION_KEY = 'atk_phone_session';

export function PhonePlayerPage({ initialRoomCode, onNavigate }: PhonePlayerPageProps) {
  const [roomCodeInput, setRoomCodeInput] = useState((initialRoomCode ?? '').toUpperCase());
  const [nameInput, setNameInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomStatePublic | null>(null);

  const [answerDraft, setAnswerDraft] = useState('');
  const [submittedText, setSubmittedText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastRoundRef = useRef<number>(0);

  // Auto-rejoin saved tab session if present
  useEffect(() => {
    const socket = getSocket();

    const handleState = (next: RoomStatePublic) => {
      setRoom(next);
    };

    socket.on('room:state', handleState);

    const tryAutoRejoin = () => {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      try {
        const saved = JSON.parse(raw) as StoredSession;
        if (initialRoomCode && initialRoomCode.toUpperCase() !== saved.code) return;
        socket.emit(
          'player:join',
          { code: saved.code, name: saved.name, playerId: saved.playerId },
          (res: { ok: boolean; player?: PlayerPublic; state?: RoomStatePublic }) => {
            if (res.ok && res.player && res.state) {
              setPlayerId(res.player.id);
              setRoom(res.state);
            } else {
              sessionStorage.removeItem(SESSION_KEY);
            }
          }
        );
      } catch {
        sessionStorage.removeItem(SESSION_KEY);
      }
    };

    tryAutoRejoin();
    socket.on('connect', tryAutoRejoin);

    return () => {
      socket.off('room:state', handleState);
      socket.off('connect', tryAutoRejoin);
    };
  }, [initialRoomCode]);

  // Clear local draft on new round or answer phase start
  useEffect(() => {
    if (!room) return;
    if (room.roundNumber !== lastRoundRef.current || room.phase === 'WHEEL') {
      lastRoundRef.current = room.roundNumber;
      setAnswerDraft('');
      setSubmittedText(null);
    }
    if (room.phase === 'ANSWER') {
      setTimeout(() => inputRef.current?.focus(), 120);
    }
  }, [room?.roundNumber, room?.phase]);

  // Live countdown ticker
  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 150);
    return () => clearInterval(t);
  }, []);

  const me = useMemo(
    () => (room && playerId ? room.players.find((p) => p.id === playerId) ?? null : null),
    [room, playerId]
  );

  // If removed/kicked by host in lobby, reset cleanly
  useEffect(() => {
    if (room && playerId && !me) {
      sessionStorage.removeItem(SESSION_KEY);
      setPlayerId(null);
      setRoom(null);
      setError('You were removed from the lobby.');
    }
  }, [room, playerId, me]);

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const code = roomCodeInput.trim().toUpperCase();
    const name = nameInput.trim();
    if (code.length < 4) {
      setError('Enter the 4-letter room code shown on the TV.');
      return;
    }
    if (!name) {
      setError('Enter your name.');
      return;
    }

    setJoining(true);
    setError(null);
    const socket = getSocket();
    socket.emit(
      'player:join',
      { code, name },
      (res: { ok: boolean; player?: PlayerPublic; state?: RoomStatePublic; error?: string }) => {
        setJoining(false);
        if (res.ok && res.player && res.state) {
          setPlayerId(res.player.id);
          setRoom(res.state);
          const session: StoredSession = {
            code: res.state.code,
            playerId: res.player.id,
            name: res.player.name,
          };
          sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
        } else {
          setError(res.error ?? 'Could not join room.');
        }
      }
    );
  };

  const handleLeave = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setPlayerId(null);
    setRoom(null);
    onNavigate('/');
  };

  const handleSubmitAnswer = (e: FormEvent) => {
    e.preventDefault();
    if (!room || !playerId) return;
    const cleaned = answerDraft.trim();
    if (!cleaned) return;
    const socket = getSocket();
    socket.emit(
      'player:submitAnswer',
      { code: room.code, playerId, answer: cleaned },
      (res: { ok: boolean; error?: string }) => {
        if (res.ok) {
          setSubmittedText(cleaned);
          sound.lockIn();
        } else if (res.error) {
          setError(res.error);
        }
      }
    );
  };

  // ================= JOIN FORM =================
  if (!room || !me) {
    return (
      <div className="stage-wrap stage-cobalt">
        <div className="phone-shell" style={{ justifyContent: 'center' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <h1
              className="game-logo-hero anim-pop"
              style={{
                fontSize: 'clamp(4.1rem, 15.5vw, 5.4rem)',
                lineHeight: 0.88,
                margin: '0 0 0.85rem',
              }}
            >
              AVOID THE KILLER
            </h1>
            <span
              className="sticker-badge sticker-gold sticker-tilt-l"
              style={{ fontSize: '0.84rem', padding: '0.38rem 0.95rem' }}
            >
              📱 PHONE CONTROLLER
            </span>
          </div>

          <form
            onSubmit={handleJoin}
            className="game-card anim-pop"
            style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}
          >
            <div>
              <label
                className="heading"
                style={{
                  display: 'block',
                  fontSize: '0.84rem',
                  letterSpacing: '0.08em',
                  color: 'var(--ink)',
                  marginBottom: '0.45rem',
                }}
              >
                ROOM CODE
              </label>
              <input
                type="text"
                className="game-input mono"
                value={roomCodeInput}
                onChange={(e) =>
                  setRoomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))
                }
                placeholder="ABCD"
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                style={{
                  fontSize: '1.9rem',
                  textAlign: 'center',
                  letterSpacing: '0.28em',
                  fontWeight: 800,
                  background: '#fefce8',
                }}
              />
            </div>

            <div>
              <label
                className="heading"
                style={{
                  display: 'block',
                  fontSize: '0.84rem',
                  letterSpacing: '0.08em',
                  color: 'var(--ink)',
                  marginBottom: '0.45rem',
                }}
              >
                YOUR NAME
              </label>
              <input
                type="text"
                className="game-input"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value.slice(0, 16))}
                placeholder="e.g. Luke"
                maxLength={16}
                autoComplete="off"
                style={{ fontSize: '1.2rem' }}
              />
            </div>

            {error && (
              <div
                className="sticker-badge sticker-crimson"
                style={{ whiteSpace: 'normal', textAlign: 'center', justifyContent: 'center', padding: '0.5rem 0.75rem' }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="game-btn game-btn-crimson game-btn-lg"
              disabled={joining}
              style={{ width: '100%' }}
            >
              {joining ? 'Joining…' : 'JOIN GAME →'}
            </button>

            <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={() => onNavigate('/')}>
              <Home size={15} /> Back to Home
            </button>
          </form>
        </div>
      </div>
    );
  }

  const isKiller = room.currentKillerId === me.id;
  const isGhostKiller = isKiller && !me.alive;
  const canAnswerThisRound = me.alive || isKiller;
  const wheelFinished = room.wheel
    ? nowMs >= room.wheel.spinStartedAt + room.wheel.spinDurationMs
    : false;

  const secondsLeft = room.phaseEndsAt
    ? Math.max(0, Math.ceil((room.phaseEndsAt - nowMs) / 1000))
    : null;
  const answerProgressPct =
    room.phase === 'ANSWER' && room.phaseEndsAt
      ? Math.max(
          0,
          Math.min(100, ((room.phaseEndsAt - nowMs) / (room.settings.answerSeconds * 1000)) * 100)
        )
      : 0;

  const myRevealResult = room.roundSummary?.survivorAnswers.find((a) => a.playerId === me.id) ?? null;

  // Dynamic full-screen stage colour matching player's role & outcome
  const phoneStageClass = (() => {
    if (room.phase === 'LOBBY') return 'stage-cobalt';
    if (room.phase === 'GAME_OVER') {
      return room.winnerId === me.id ? 'stage-gold' : 'stage-cobalt';
    }
    if (room.phase === 'REVEAL' && room.roundSummary?.killerRevealed) {
      if (isKiller) return isGhostKiller ? 'stage-violet' : 'stage-crimson';
      if (myRevealResult) {
        return myRevealResult.eliminatedThisRound ? 'stage-crimson' : 'stage-emerald';
      }
      return 'stage-cobalt';
    }
    if (room.phase === 'WHEEL' && !wheelFinished) return 'stage-cobalt';
    if (isGhostKiller) return 'stage-violet';
    if (isKiller) return 'stage-crimson';
    if (!me.alive) return 'stage-violet';
    return 'stage-cyan';
  })();

  return (
    <div className={`stage-wrap ${phoneStageClass}`}>
      <div className="phone-shell">
        {/* Compact Tactile Player Header */}
        <div
          className="game-card-sm"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.6rem 0.85rem',
            marginBottom: '1rem',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'var(--card-warm)',
                border: '2.5px solid var(--ink)',
                display: 'grid',
                placeItems: 'center',
                fontSize: '1.45rem',
                flexShrink: 0,
              }}
            >
              {me.avatar}
            </div>
            <div style={{ minWidth: 0 }}>
              <div
                className="heading"
                style={{
                  fontSize: '1.05rem',
                  lineHeight: 1.1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {me.name}
              </div>
              <div className="mono" style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--ink-muted)' }}>
                ROOM {room.code}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexShrink: 0 }}>
            <span className={`sticker-badge ${me.alive ? 'sticker-emerald' : 'sticker-violet'}`} style={{ fontSize: '0.72rem' }}>
              {me.alive ? 'ALIVE' : '💀 GHOST'}
            </span>
            {room.phase === 'LOBBY' && (
              <button
                type="button"
                className="game-btn game-btn-cream game-btn-sm"
                onClick={handleLeave}
                style={{ padding: '0.32rem 0.6rem', fontSize: '0.74rem' }}
              >
                Leave
              </button>
            )}
          </div>
        </div>

        {/* ================= PHONE: LOBBY ================= */}
        {room.phase === 'LOBBY' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', gap: '1.2rem' }}>
            <div className="game-card anim-pop" style={{ padding: '2.2rem 1.4rem' }}>
              <div
                className="anim-float"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 26,
                  background: 'var(--gold)',
                  border: '3px solid var(--ink)',
                  boxShadow: '0 6px 0 var(--ink)',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '3.4rem',
                  margin: '0 auto 1rem',
                }}
              >
                {me.avatar}
              </div>
              <div className="display-title" style={{ fontSize: '3rem', color: 'var(--ink)' }}>
                YOU&apos;RE IN!
              </div>
              <p style={{ color: 'var(--ink-soft)', margin: '0.5rem 0 0', lineHeight: 1.5, fontWeight: 600 }}>
                Look up at the TV screen. Waiting for the host to start the match…
              </p>
              <div style={{ marginTop: '1.35rem' }}>
                <span className="sticker-badge sticker-cyan" style={{ fontSize: '0.88rem' }}>
                  👥 {room.players.length} PLAYERS IN LOBBY
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ================= PHONE: WHEEL ================= */}
        {room.phase === 'WHEEL' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', gap: '1rem' }}>
            {!wheelFinished ? (
              <div className="game-card" style={{ padding: '2.3rem 1.4rem' }}>
                <div style={{ fontSize: '3.6rem', marginBottom: '0.6rem' }}>🎡</div>
                <div className="display-title" style={{ fontSize: '3rem', color: 'var(--ink)' }}>
                  EYES ON THE TV!
                </div>
                <p style={{ color: 'var(--ink-soft)', margin: '0.5rem 0 0', fontWeight: 600 }}>
                  The Killer Wheel is spinning for Round {room.roundNumber}…
                </p>
              </div>
            ) : isKiller ? (
              <div className="game-card anim-slam" style={{ padding: '2.2rem 1.4rem', background: 'var(--card-light)' }}>
                <div style={{ marginBottom: '0.6rem' }}>
                  <span className={`sticker-badge ${isGhostKiller ? 'sticker-violet' : 'sticker-crimson'} sticker-tilt-l`} style={{ fontSize: '0.9rem' }}>
                    {isGhostKiller ? '👻 GHOST KILLER ROLE' : '🔪 KILLER ROLE'}
                  </span>
                </div>
                <div style={{ fontSize: '3.8rem', marginBottom: '0.2rem' }}>{isGhostKiller ? '👻' : '🔪'}</div>
                <div
                  className="display-title"
                  style={{
                    fontSize: '3.1rem',
                    color: isGhostKiller ? 'var(--violet-deep)' : 'var(--crimson)',
                  }}
                >
                  {isGhostKiller ? 'YOU ARE THE GHOST KILLER!' : 'YOU ARE THE KILLER!'}
                </div>
                <p style={{ color: 'var(--ink-soft)', margin: '0.65rem 0 0', lineHeight: 1.5, fontWeight: 600 }}>
                  You&apos;re safe this round. Pick an obvious answer to trap the other players!
                </p>
              </div>
            ) : (
              <div className="game-card anim-pop" style={{ padding: '2.2rem 1.4rem' }}>
                <div style={{ marginBottom: '0.6rem' }}>
                  <span className={`sticker-badge ${me.alive ? 'sticker-cyan' : 'sticker-violet'}`}>
                    {me.alive ? '🛡️ SURVIVOR' : '💀 SPECTATOR'}
                  </span>
                </div>
                <div style={{ fontSize: '3.6rem', marginBottom: '0.25rem' }}>{me.alive ? '🛡️' : '👻'}</div>
                <div className="display-title" style={{ fontSize: '2.8rem', color: 'var(--ink)' }}>
                  {me.alive ? 'AVOID THE KILLER!' : 'SPECTATING THIS ROUND'}
                </div>
                <p style={{ color: 'var(--ink-soft)', margin: '0.6rem 0 0', lineHeight: 1.5, fontWeight: 600 }}>
                  {me.alive
                    ? 'Watch the TV clip closely and choose something the Killer won’t pick.'
                    : 'You were eliminated, but stay alert — you can still spin as Killer next round!'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= PHONE: PROMPT / CLIP ================= */}
        {(room.phase === 'PROMPT' || room.phase === 'CLIP') && room.currentClip && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '1.1rem' }}>
            <div style={{ textAlign: 'center' }}>
              <span
                className={`sticker-badge ${
                  isKiller ? (isGhostKiller ? 'sticker-gold' : 'sticker-gold') : me.alive ? 'sticker-gold' : 'sticker-cream'
                }`}
                style={{ fontSize: '0.84rem', padding: '0.45rem 0.95rem', whiteSpace: 'normal', textAlign: 'center' }}
              >
                {isKiller
                  ? isGhostKiller
                    ? '👻 GHOST KILLER — PREDICT THE OBVIOUS ANSWER'
                    : '🔪 KILLER — TRAP THE SURVIVORS'
                  : me.alive
                    ? '🛡️ SURVIVOR — PICK SOMETHING UNIQUE'
                    : '💀 ELIMINATED — WATCHING AS SPECTATOR'}
              </span>
            </div>

            <div className="game-card anim-pop" style={{ padding: '1.9rem 1.4rem', textAlign: 'center' }}>
              <div style={{ marginBottom: '0.85rem' }}>
                <span className="sticker-badge sticker-ink">
                  <Eye size={14} /> {room.phase === 'CLIP' ? 'WATCH THE CLIP ON TV' : 'UPCOMING PROMPT'}
                </span>
              </div>
              <div className="heading" style={{ fontSize: '1.75rem', lineHeight: 1.18, color: 'var(--ink)' }}>
                &ldquo;{room.currentClip.prompt}&rdquo;
              </div>
              {room.currentClip.hint && (
                <div style={{ marginTop: '1rem' }}>
                  <span className="sticker-badge sticker-gold" style={{ whiteSpace: 'normal', textAlign: 'center' }}>
                    💡 {room.currentClip.hint}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= PHONE: ANSWER ================= */}
        {room.phase === 'ANSWER' && room.currentClip && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* Role & Chunky Timer Bar */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem' }}>
                <span
                  className={`sticker-badge ${
                    isKiller ? (isGhostKiller ? 'sticker-gold' : 'sticker-gold') : 'sticker-cream'
                  }`}
                >
                  {isKiller ? (isGhostKiller ? '👻 GHOST KILLER' : '🔪 YOU ARE KILLER') : '🛡️ SURVIVOR'}
                </span>
                <span
                  className={`sticker-badge mono ${(secondsLeft ?? 99) <= 5 ? 'sticker-crimson anim-urgent' : 'sticker-gold'}`}
                  style={{ fontSize: '1.15rem', padding: '0.35rem 0.9rem' }}
                >
                  {secondsLeft ?? 0}s
                </span>
              </div>
              <div
                style={{
                  height: 16,
                  borderRadius: 999,
                  background: 'var(--card-light)',
                  border: '3px solid var(--ink)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${answerProgressPct}%`,
                    height: '100%',
                    background: isKiller ? 'var(--gold)' : 'var(--emerald)',
                    transition: 'width 150ms linear',
                  }}
                />
              </div>
            </div>

            {/* Prompt Reminder */}
            <div className="game-card-sm" style={{ padding: '1rem 1.15rem' }}>
              <span className="sticker-badge sticker-ink" style={{ fontSize: '0.68rem', marginBottom: '0.35rem' }}>
                PROMPT
              </span>
              <div className="heading" style={{ fontSize: '1.3rem', color: 'var(--ink)', lineHeight: 1.2 }}>
                {room.currentClip.prompt}
              </div>
            </div>

            {!canAnswerThisRound ? (
              <div
                className="game-card"
                style={{
                  padding: '2rem 1.4rem',
                  textAlign: 'center',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <div style={{ fontSize: '3rem', marginBottom: '0.5rem' }}>💀</div>
                <div className="display-title" style={{ fontSize: '2.2rem' }}>
                  SITTING THIS ROUND OUT
                </div>
                <p style={{ color: 'var(--ink-soft)', fontSize: '0.94rem', fontWeight: 600 }}>
                  Survivors are locking in their answers. Watch the TV for the reveal!
                </p>
              </div>
            ) : me.hasSubmitted || submittedText ? (
              <div
                className="game-card anim-pop"
                style={{
                  padding: '2rem 1.4rem',
                  textAlign: 'center',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 22,
                    background: isKiller ? 'var(--crimson)' : 'var(--emerald)',
                    border: '3px solid var(--ink)',
                    boxShadow: '0 5px 0 var(--ink)',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <CheckCircle2 size={42} strokeWidth={2.5} />
                </div>
                <div className="display-title" style={{ fontSize: '2.6rem', color: 'var(--ink)' }}>
                  ANSWER LOCKED IN!
                </div>
                {submittedText && (
                  <div
                    className="heading"
                    style={{
                      fontSize: '1.55rem',
                      padding: '0.55rem 1.2rem',
                      borderRadius: 14,
                      background: 'var(--gold)',
                      border: '3px solid var(--ink)',
                      boxShadow: '0 4px 0 var(--ink)',
                      color: 'var(--ink)',
                    }}
                  >
                    &ldquo;{submittedText}&rdquo;
                  </div>
                )}
                <div style={{ color: 'var(--ink-muted)', fontSize: '0.92rem', fontWeight: 600 }}>
                  Waiting for the rest of the room…
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmitAnswer}
                className="game-card"
                style={{ padding: '1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
              >
                <div style={{ fontSize: '0.94rem', fontWeight: 700, color: isKiller ? 'var(--crimson-deep)' : 'var(--ink-soft)' }}>
                  {isKiller
                    ? '🎯 Type 1 answer you think someone else will pick:'
                    : '🛡️ Type 1 answer you saw — DON’T match the killer:'}
                </div>

                <input
                  ref={inputRef}
                  type="text"
                  className={`game-input ${isKiller ? 'game-input-killer' : ''}`}
                  value={answerDraft}
                  onChange={(e) => setAnswerDraft(e.target.value.slice(0, 60))}
                  placeholder="Type your answer…"
                  autoComplete="off"
                  autoCorrect="on"
                  style={{ fontSize: '1.45rem', fontWeight: 700, padding: '1rem 1.1rem' }}
                />

                <button
                  type="submit"
                  className={`game-btn game-btn-lg ${isKiller ? 'game-btn-crimson' : 'game-btn-emerald'}`}
                  disabled={!answerDraft.trim()}
                  style={{ width: '100%' }}
                >
                  <Send size={20} /> LOCK IN ANSWER!
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================= PHONE: REVEAL ================= */}
        {room.phase === 'REVEAL' && room.roundSummary && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', gap: '1rem' }}>
            {!room.roundSummary.killerRevealed ? (
              <div className="game-card" style={{ padding: '2.3rem 1.4rem' }}>
                <div style={{ fontSize: '3.4rem', marginBottom: '0.5rem' }}>🥁</div>
                <div className="display-title" style={{ fontSize: '2.8rem', color: 'var(--ink)' }}>
                  LOOK AT THE TV!
                </div>
                <p style={{ color: 'var(--ink-soft)', fontWeight: 600 }}>
                  Revealing the Killer&apos;s answer…
                </p>
              </div>
            ) : isKiller ? (
              <div className="game-card anim-slam" style={{ padding: '2.1rem 1.4rem' }}>
                <div style={{ fontSize: '3.6rem', marginBottom: '0.35rem' }}>🔪</div>
                <div className="display-title" style={{ fontSize: '2.9rem', color: 'var(--crimson)' }}>
                  {room.roundSummary.eliminatedIds.length > 0
                    ? `YOU CAUGHT ${room.roundSummary.eliminatedIds.length}!`
                    : room.roundSummary.outcome === 'SUDDEN_DEATH_WIPEOUT'
                      ? 'TOTAL WIPEOUT — SUDDEN DEATH!'
                      : 'NOBODY MATCHED YOU!'}
                </div>
                <div style={{ marginTop: '0.85rem' }}>
                  <span className="sticker-badge sticker-gold" style={{ fontSize: '0.95rem' }}>
                    Your pick:{' '}
                    {room.roundSummary.killerAnswer.canonicalAnswer ??
                      room.roundSummary.killerAnswer.rawAnswer}
                  </span>
                </div>
              </div>
            ) : myRevealResult ? (
              <div
                className={`game-card ${myRevealResult.eliminatedThisRound ? 'anim-shake' : 'anim-slam'}`}
                style={{ padding: '2.2rem 1.4rem' }}
              >
                <div
                  style={{
                    width: 82,
                    height: 82,
                    borderRadius: 24,
                    background: myRevealResult.eliminatedThisRound ? 'var(--crimson)' : 'var(--emerald)',
                    border: '3px solid var(--ink)',
                    boxShadow: '0 6px 0 var(--ink)',
                    color: '#fff',
                    display: 'grid',
                    placeItems: 'center',
                    margin: '0 auto 0.9rem',
                  }}
                >
                  {myRevealResult.eliminatedThisRound ? (
                    <Skull size={46} strokeWidth={2.5} />
                  ) : (
                    <ShieldCheck size={46} strokeWidth={2.5} />
                  )}
                </div>
                <div
                  className="display-title"
                  style={{
                    fontSize: '3.2rem',
                    color: myRevealResult.eliminatedThisRound ? 'var(--crimson)' : 'var(--emerald-deep)',
                  }}
                >
                  {myRevealResult.eliminatedThisRound ? 'ELIMINATED!' : 'YOU SURVIVED!'}
                </div>
                <p style={{ color: 'var(--ink-soft)', margin: '0.6rem 0 0', lineHeight: 1.5, fontWeight: 600 }}>
                  {myRevealResult.eliminatedThisRound
                    ? myRevealResult.eliminationReason === 'TIMED_OUT'
                      ? 'You ran out of time! Stay ready — you can still be spun as a Ghost Killer.'
                      : 'You matched the Killer! Stay ready — you can still be spun as a Ghost Killer.'
                    : 'You dodged the Killer this round!'}
                </p>
              </div>
            ) : (
              <div className="game-card" style={{ padding: '2rem 1.4rem' }}>
                <div className="display-title" style={{ fontSize: '2.5rem' }}>
                  ROUND {room.roundNumber} COMPLETE
                </div>
                <p style={{ color: 'var(--ink-soft)', fontWeight: 600 }}>
                  Waiting for the host to start the next round…
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= PHONE: GAME_OVER ================= */}
        {room.phase === 'GAME_OVER' && (
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', gap: '1.1rem' }}>
            <div className="game-card anim-slam" style={{ padding: '2.2rem 1.4rem' }}>
              <div
                className="anim-float"
                style={{
                  width: 84,
                  height: 84,
                  borderRadius: 24,
                  background: room.winnerId === me.id ? 'var(--gold)' : 'var(--card-warm)',
                  border: '3px solid var(--ink)',
                  boxShadow: '0 6px 0 var(--ink)',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto 0.9rem',
                }}
              >
                {room.winnerId === me.id ? (
                  <Trophy size={48} color="var(--ink)" strokeWidth={2.4} />
                ) : (
                  <span style={{ fontSize: '2.9rem' }}>{me.avatar}</span>
                )}
              </div>
              <div
                className="display-title"
                style={{
                  fontSize: '3.2rem',
                  color: room.winnerId === me.id ? 'var(--crimson)' : 'var(--ink)',
                }}
              >
                {room.winnerId === me.id ? 'YOU WON!' : 'GAME OVER'}
              </div>
              <p style={{ color: 'var(--ink-soft)', margin: '0.45rem 0 1.1rem', fontWeight: 700 }}>
                {room.winnerId === me.id
                  ? '🏆 Last survivor standing!'
                  : `Winner: ${room.players.find((p) => p.id === room.winnerId)?.name ?? 'Unknown'}`}
              </p>
              <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span className="sticker-badge sticker-crimson">🔪 {me.kills} KILLS</span>
                <span className="sticker-badge sticker-ink">KILLER {me.timesKiller}×</span>
              </div>
            </div>
            <div>
              <span className="sticker-badge sticker-cream">
                Host can start a new match from the TV screen
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
