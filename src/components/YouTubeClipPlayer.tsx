import { forwardRef, type ReactNode, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, SkipForward, AlertTriangle } from 'lucide-react';

interface YouTubePlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (clip: { videoId: string; startSeconds: number; endSeconds: number }) => void;
  getCurrentTime: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onAutoplayBlocked?: () => void;
        onReady?: (e: { target: YouTubePlayerInstance }) => void;
        onStateChange?: (e: { data: number; target: YouTubePlayerInstance }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YouTubePlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export function extractYouTubeVideoId(input: string): string {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.hostname.includes('youtu.be')) {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(parts[1])) return parts[1];
      }
    }
  } catch {
    const shortsMatch = trimmed.match(/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shortsMatch) return shortsMatch[1];
  }
  return trimmed;
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prevCallback = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube API failed to initialize'));
      }
    };

    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(script);
    }

    // Fallback polling in case script already loaded
    const poll = setInterval(() => {
      if (window.YT?.Player) {
        clearInterval(poll);
        resolve(window.YT);
      }
    }, 120);
    setTimeout(() => clearInterval(poll), 10000);
  });

  return ytApiPromise;
}

export interface YouTubeClipPlayerHandle {
  replay: () => void;
}

interface YouTubeClipPlayerProps {
  youtubeId: string;
  startSeconds: number;
  endSeconds: number;
  autoPlay?: boolean;
  onEnded?: () => void;
  showHostControls?: boolean;
  onSkip?: () => void;
  footerLeft?: ReactNode;
  hideFooterCard?: boolean;
}

export const YouTubeClipPlayer = forwardRef<YouTubeClipPlayerHandle, YouTubeClipPlayerProps>(function YouTubeClipPlayer(
  {
    youtubeId,
    startSeconds,
    endSeconds,
    autoPlay = true,
    onEnded,
    showHostControls = false,
    onSkip,
    footerLeft,
    hideFooterCard = false,
  },
  ref
) {
  const videoId = useMemo(() => extractYouTubeVideoId(youtubeId), [youtubeId]);
  const mountRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayerInstance | null>(null);
  const endedFiredRef = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  const duration = Math.max(1, endSeconds - startSeconds);
  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'needsClick' | 'ended' | 'error'>(
    'loading'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    endedFiredRef.current = false;
    setElapsed(0);
    setStatus('loading');
    setErrorMsg(null);

    let progressInterval: number | null = null;
    let autoplayCheckTimeout: number | null = null;

    const clearAutoplayCheck = () => {
      if (autoplayCheckTimeout !== null) {
        clearTimeout(autoplayCheckTimeout);
        autoplayCheckTimeout = null;
      }
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;

        if (playerRef.current) {
          try {
            playerRef.current.destroy();
          } catch {
            // ignore
          }
          playerRef.current = null;
        }

        if (!mountRef.current) return;
        const target = document.createElement('div');
        mountRef.current.replaceChildren(target);
        const player = new YT.Player(target, {
          videoId,
          playerVars: {
            autoplay: autoPlay ? 1 : 0,
            controls: 0,
            disablekb: 1,
            iv_load_policy: 3,
            start: startSeconds,
            end: endSeconds,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            fs: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              const iframe = mountRef.current?.querySelector('iframe');
              if (iframe) iframe.tabIndex = -1;
              if (autoPlay) {
                e.target.playVideo();
                autoplayCheckTimeout = window.setTimeout(() => {
                  if (cancelled) return;
                  try {
                    const st = e.target.getPlayerState();
                    if (st !== YT.PlayerState.PLAYING && st !== YT.PlayerState.BUFFERING) {
                      setStatus('needsClick');
                    }
                  } catch {
                    setStatus('needsClick');
                  }
                }, 2600);
              } else {
                setStatus('ready');
              }
            },
            onAutoplayBlocked: () => {
              clearAutoplayCheck();
              if (!cancelled) setStatus('needsClick');
            },
            onStateChange: (e) => {
              if (cancelled) return;
              if (e.data === YT.PlayerState.PLAYING) {
                clearAutoplayCheck();
                setStatus('playing');
              } else if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.BUFFERING) {
                setStatus((current) => (current === 'playing' ? 'loading' : current));
              } else if (e.data === YT.PlayerState.ENDED) {
                clearAutoplayCheck();
                setElapsed(duration);
                setStatus('ended');
                if (!endedFiredRef.current) {
                  endedFiredRef.current = true;
                  onEndedRef.current?.();
                }
              }
            },
            onError: (e) => {
              clearAutoplayCheck();
              if (cancelled) return;
              const code = e.data;
              const reason =
                code === 101 || code === 150
                  ? 'The YouTube uploader disabled embedding for this video.'
                  : code === 100
                    ? 'This YouTube video was removed or is private.'
                    : `YouTube playback error (code ${code}).`;
              setErrorMsg(reason);
              setStatus('error');
            },
          },
        });

        playerRef.current = player;

        progressInterval = window.setInterval(() => {
          if (cancelled || !playerRef.current) return;
          try {
            const st = playerRef.current.getPlayerState();
            if (st === YT.PlayerState.PLAYING) {
              const current = playerRef.current.getCurrentTime();
              const rel = Math.max(0, current - startSeconds);
              setElapsed(Math.min(duration, rel));

              if (current >= endSeconds - 0.15 && !endedFiredRef.current) {
                endedFiredRef.current = true;
                playerRef.current.pauseVideo();
                setElapsed(duration);
                setStatus('ended');
                onEndedRef.current?.();
              }
            }
          } catch {
            // Player might not be ready yet
          }
        }, 120);
      })
      .catch((err) => {
        clearAutoplayCheck();
        if (!cancelled) {
          setErrorMsg((err as Error).message || 'Could not load YouTube player.');
          setStatus('error');
        }
      });

    return () => {
      cancelled = true;
      clearAutoplayCheck();
      if (progressInterval) clearInterval(progressInterval);
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [videoId, startSeconds, endSeconds, autoPlay, duration]);

  const handleReplay = () => {
    if (!playerRef.current) return;
    endedFiredRef.current = false;
    setElapsed(0);
    setStatus('loading');
    playerRef.current.loadVideoById({ videoId, startSeconds, endSeconds });
  };

  useImperativeHandle(ref, () => ({
    replay: handleReplay,
  }));

  const pct = Math.min(100, Math.max(0, (elapsed / duration) * 100));

  return (
    <div className="yt-landscape-wrap">
      <div className="yt-stage">
        <div className="yt-landscape-bezel">
          <div ref={mountRef} className={`yt-picture${status === 'playing' ? ' is-playing' : ''}`} />
          <div className="yt-shield" aria-hidden="true" />

          {(status === 'needsClick' || status === 'ready') && (
            <div
              onClick={handleReplay}
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(17, 17, 24, 0.78)',
                backdropFilter: 'blur(4px)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.85rem',
                padding: '1rem',
                textAlign: 'center',
                cursor: 'pointer',
                zIndex: 20,
              }}
            >
              <button type="button" className="game-btn game-btn-crimson game-btn-sm anim-pop">
                <Play size={22} fill="currentColor" /> {status === 'ready' ? 'PREVIEW CLIP' : 'PLAY CLIP'}
              </button>
              <span className="sticker-badge sticker-gold" style={{ whiteSpace: 'normal', textAlign: 'center' }}>
                Tap to start playback with audio
              </span>
            </div>
          )}

          {status === 'error' && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(17, 17, 24, 0.94)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.85rem',
                padding: '1.1rem',
                textAlign: 'center',
                zIndex: 20,
              }}
            >
              <div className="game-card" style={{ padding: '1.25rem 1.35rem', maxWidth: 420 }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '0.45rem' }}>
                  <AlertTriangle size={34} color="var(--crimson)" />
                </div>
                <div className="heading" style={{ fontSize: '1.15rem', marginBottom: '0.35rem' }}>
                  Unable to Embed Clip
                </div>
                <p style={{ color: 'var(--ink-soft)', margin: '0 0 0.85rem', fontSize: '0.88rem' }}>
                  {errorMsg}
                </p>
                <div style={{ display: 'flex', gap: '0.55rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                  <a
                    href={`https://www.youtube.com/watch?v=${videoId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="game-btn game-btn-cream game-btn-sm"
                  >
                    Open on YouTube ↗
                  </a>
                  {onSkip && (
                    <button type="button" className="game-btn game-btn-crimson game-btn-sm" onClick={onSkip}>
                      <SkipForward size={15} /> Start Answers
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Smooth Visual Progress Bar (No Timer Pill) */}
      {hideFooterCard ? (
        <div className="yt-progress-track">
          <div className="yt-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div
          className="game-card-sm"
          style={{
            padding: '0.68rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            flexWrap: 'wrap',
            width: '100%',
          }}
        >
          {footerLeft}

          <div className="yt-progress-track" style={{ flex: 1, minWidth: 140 }}>
            <div className="yt-progress-fill" style={{ width: `${pct}%` }} />
          </div>

          {showHostControls && (
            <div style={{ display: 'flex', gap: '0.55rem' }}>
              <button type="button" className="game-btn game-btn-cream game-btn-sm" onClick={handleReplay}>
                <RotateCcw size={15} /> REPLAY
              </button>
              {onSkip && (
                <button type="button" className="game-btn game-btn-cyan game-btn-sm" onClick={onSkip}>
                  <SkipForward size={15} /> START ANSWERS →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
